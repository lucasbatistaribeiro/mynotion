/**
 * Sincroniza a pasta do cofre com um banco do CouchDB.
 *
 * A pasta é a fonte da verdade. Cada rodada compara a pasta com a última versão sincronizada, recebe o que mudou
 * no servidor e envia o que mudou aqui. O servidor recusa um envio feito sobre uma versão antiga, e então as duas
 * versões são juntadas neste aparelho.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { ATTACHMENT, type Couch, type FileKind, type RemoteFile, SyncError } from '../../src/sync/couch'
import { mergeCanvas, mergeText } from '../../src/sync/merge'
import { invalidPath, isBase, isBoard, isNote } from '../../src/vault/names'
import { isTemp, readIfExists, renameWithRetry, replaceFile, resolveInVault, sha } from '../files'
import { moveToTrash } from '../vault-files'
import { keyOf, type Row, SyncState } from './state'

export interface SyncReport {
  sent: number
  received: number
  /** Cópias criadas porque as duas versões mudaram o mesmo trecho. */
  copies: string[]
  /** Arquivos que ficaram de fora, com o motivo. */
  problems: { path: string; reason: string }[]
}

export type SyncStatus =
  | { state: 'syncing' | 'offline' }
  | { state: 'synced'; report: SyncReport }
  | { state: 'error'; message: string }

interface Found {
  path: string
  size: number
  mtime: number
  /** Muda também ao renomear, e nenhum programa consegue mantê-la igual. */
  ctime: number
}

interface Local extends Found {
  data: Buffer
  hash: string
}

interface Outgoing {
  doc: RemoteFile
  local: Local | null
  /** Estado a guardar antes de enviar. */
  row?: Row
}

const PAGE = 200
const PARALLEL = 16
const INLINE_LIMIT = 1024 * 1024
const BATCH_BYTES = 4 * 1024 * 1024
export const MAX_SIZE = 20 * 1024 * 1024

const kindOf = (path: string): FileKind => (isNote(path) || isBase(path) ? 'text' : isBoard(path) ? 'canvas' : 'binary')
const isUtf8 = (data: Buffer) => Buffer.from(data.toString('utf8'), 'utf8').equals(data)
/** Espera todas terminarem, mesmo se uma falhar, para nada continuar gravando depois do erro. */
async function inParallel<T>(items: T[], task: (item: T) => Promise<void>) {
  const queue = [...items]
  const workers = Array.from({ length: PARALLEL }, async () => {
    for (let item; (item = queue.shift()) !== undefined; ) await task(item)
  })
  const failed = (await Promise.allSettled(workers)).find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
}

/** O arquivo mudou enquanto era sincronizado. Basta refazer. */
class Changed extends Error {}

export class SyncEngine {
  private readonly state: SyncState
  private report: SyncReport = { sent: 0, received: 0, copies: [], problems: [] }
  private running: Promise<unknown> = Promise.resolve()
  private stopped = false
  private wake: (() => void) | null = null
  private poked = false

  constructor(
    private readonly root: string,
    stateFile: string,
    private readonly couch: Couch,
    private readonly onStatus: (status: SyncStatus) => void = () => {}
  ) {
    this.state = new SyncState(stateFile)
  }

  /** Uma rodada completa. Só roda uma por vez. */
  syncOnce(options: { allowMassDelete?: boolean } = {}): Promise<SyncReport> {
    const run = this.running.then(() => this.round(options.allowMassDelete ?? false))
    this.running = run.catch(() => {})
    return run
  }

  /** Mantém o cofre sincronizado até stop(). */
  async start() {
    let delay = 1000
    while (!this.stopped) {
      this.poked = false
      let next: (signal: AbortSignal) => Promise<unknown>
      try {
        this.onStatus({ state: 'syncing' })
        const report = await this.syncOnce()
        this.onStatus({ state: 'synced', report })
        delay = 1000
        next = (signal) => this.couch.waitForChange(this.state.get('seq') ?? '0', signal)
      } catch (error) {
        const offline = error instanceof SyncError && error.kind === 'offline'
        this.onStatus(offline ? { state: 'offline' } : { state: 'error', message: error instanceof Error ? error.message : String(error) })
        const pause = delay
        delay = Math.min(delay * 2, 30_000)
        next = (signal) =>
          new Promise<void>((done) => {
            const timer = setTimeout(done, pause)
            signal.addEventListener('abort', () => (clearTimeout(timer), done()))
          })
      }
      if (this.stopped) break
      if (this.poked) continue
      const controller = new AbortController()
      this.wake = () => controller.abort()
      await next(controller.signal).catch(() => {})
      this.wake = null
    }
  }

  /** Avisa que algo mudou na pasta ou que a internet voltou. */
  poke() {
    this.poked = true
    this.wake?.()
  }

  async stop() {
    this.stopped = true
    this.wake?.()
    await this.running
    this.state.close()
  }

  private async round(allowMassDelete: boolean): Promise<SyncReport> {
    this.report = { sent: 0, received: 0, copies: [], problems: [] }
    if (!(await stat(this.root).catch(() => null))?.isDirectory()) throw new SyncError('vault', 'A pasta do cofre não foi encontrada')
    const instance = await this.couch.instance()
    // Banco novo ou recriado: o que se sabia não vale. Os arquivos são comparados de novo, sem apagar nada.
    if (this.state.get('instance') !== instance) this.state.reset(instance)

    for (let attempt = 0; attempt < 8; attempt++) {
      await this.scan() // antes de receber, para reconhecer o que foi renomeado aqui
      await this.pull()
      const { gone, dirty } = await this.scan()
      const known = this.state.all().filter((row) => row.rev).length
      if (!allowMassDelete && gone.length > 20 && gone.length > known / 2) {
        throw new SyncError('mass-delete', `${gone.length} arquivos sumiram da pasta. Nada foi apagado no servidor`)
      }
      if (await this.push(gone, dirty)) return this.report
    }
    throw new SyncError('server', 'Alguns arquivos continuam mudando. A sincronização tenta de novo em seguida')
  }

  // Pasta

  private async walk(folder = '', found: Found[] = []): Promise<Found[]> {
    // Um erro ao ler uma pasta interrompe tudo. Senão, os arquivos dela pareceriam apagados.
    const entries = await readdir(join(this.root, folder), { withFileTypes: true })
    await Promise.all(
      entries.map(async (entry) => {
        if (isTemp(entry.name)) return this.removeOldTemp(join(this.root, folder, entry.name))
        if (entry.name.startsWith('.')) return
        const path = folder ? `${folder}/${entry.name}` : entry.name
        if (entry.isDirectory()) return void (await this.walk(path, found))
        if (!entry.isFile()) return
        const info = await stat(join(this.root, path)).catch((error) => {
          if (error.code === 'ENOENT') return null
          throw error
        })
        if (info) found.push({ path, size: info.size, mtime: info.mtimeMs, ctime: info.ctimeMs })
      })
    )
    return found
  }

  /** Um temporário recente pode ser de uma gravação em andamento. */
  private async removeOldTemp(file: string) {
    const info = await stat(file).catch(() => null)
    if (info && Date.now() - info.mtimeMs > 60_000) await rm(file, { force: true }).catch(() => {})
  }

  private async read(path: string): Promise<Local | null> {
    const file = await resolveInVault(this.root, path)
    // A data é lida antes: se o arquivo mudar no meio, a próxima conferência percebe.
    const info = await stat(file).catch(() => null)
    const data = info?.isFile() ? await readIfExists(file) : null
    return info && data && { path, size: info.size, mtime: info.mtimeMs, ctime: info.ctimeMs, data, hash: sha(data) }
  }

  /** Compara a pasta com a última sincronização. */
  private async scan(): Promise<{ gone: Row[]; dirty: string[] }> {
    const found = new Map<string, Found>()
    for (const file of await this.walk()) {
      if (found.has(keyOf(file.path))) this.problem(file.path, 'outro arquivo tem o mesmo nome, com maiúsculas ou acentos diferentes')
      else found.set(keyOf(file.path), file)
    }
    const rows = this.state.all()
    const gone: Row[] = []
    const dirty: string[] = []
    for (const row of rows) {
      const file = found.get(keyOf(row.path))
      if (!file) {
        gone.push(row)
        continue
      }
      found.delete(keyOf(row.path))
      if (file.path !== row.path) this.state.move(row.id, file.path)
      let edited = file.size !== row.size || file.ctime !== row.ctime
      if (edited && row.hash) {
        const local = await this.read(file.path)
        if (local?.hash === row.hash) {
          this.state.touch(row.id, local.size, local.ctime)
          edited = false
        }
      }
      if (edited || !row.rev || file.path !== row.remotePath) dirty.push(row.id)
    }

    // Um arquivo que sumiu e outro igual que apareceu: foi renomeado ou movido.
    const bySize = Map.groupBy(found.values(), (file) => file.size)
    const missing: Row[] = []
    for (const row of gone) {
      let renamed = false
      for (const file of row.hash ? (bySize.get(row.size) ?? []) : []) {
        if (!found.has(keyOf(file.path)) || invalidPath(file.path)) continue
        if ((await this.read(file.path))?.hash !== row.hash) continue
        this.state.move(row.id, file.path)
        found.delete(keyOf(file.path))
        dirty.push(row.id)
        renamed = true
        break
      }
      if (!renamed) missing.push(row)
    }

    this.created = [...found.values()]
    return { gone: missing, dirty }
  }

  private created: Found[] = []

  private problem(path: string, reason: string) {
    if (!this.report.problems.some((p) => p.path === path && p.reason === reason)) this.report.problems.push({ path, reason })
  }

  // Receber

  private async pull() {
    for (;;) {
      const page = await this.couch.changes(this.state.get('seq') ?? '0', PAGE)
      const docs = page.results.filter(({ id, doc }) => id.startsWith('file_') && doc).map(({ doc }) => doc)
      // Arquivos novos em caminhos livres não dependem uns dos outros. É o caso da primeira cópia do cofre.
      const keys = new Map<string, number>()
      const keyFor = (doc: RemoteFile) => (typeof doc.path === 'string' ? keyOf(doc.path) : '')
      for (const doc of docs) keys.set(keyFor(doc), (keys.get(keyFor(doc)) ?? 0) + 1)
      // O lugar precisa estar livre também no disco. Tirar um arquivo dali escolhe outro nome, que pode ser o de um que está chegando.
      const free: RemoteFile[] = []
      await inParallel(docs, async (doc) => {
        if (doc._deleted || keys.get(keyFor(doc)) !== 1 || invalidPath(doc.path)) return
        if (this.state.byId(doc._id) || this.state.byPath(doc.path)) return
        const local = await this.read(doc.path)
        if (!local || local.hash === doc.hash) free.push(doc)
      })
      const others = docs.filter((doc) => !free.includes(doc))
      await inParallel(free, (doc) => this.applySafely(doc))
      for (const doc of others) await this.applySafely(doc)
      // Só avança depois de gravar tudo. Se o app cair no meio, a página é recebida de novo.
      this.state.set('seq', page.last_seq)
      if (!page.pending) return
    }
  }

  private async applySafely(doc: RemoteFile, visiting = new Set<string>()) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.apply(doc, visiting)
      } catch (error) {
        if (!(error instanceof Changed) || attempt >= 10) throw error
      }
    }
  }

  private async content(doc: RemoteFile): Promise<Buffer> {
    let data: Uint8Array | null
    if (doc.content !== undefined) data = Buffer.from(doc.content, 'utf8')
    else data = await this.couch.attachment(doc._id)
    const buffer = data && Buffer.from(data)
    if (!buffer || sha(buffer) !== doc.hash) {
      const latest = await this.couch.latest(doc._id)
      if (latest?._rev !== doc._rev) throw new Superseded(latest)
      throw new SyncError('server', `O conteúdo de ${doc.path} chegou diferente do que foi enviado`)
    }
    return buffer
  }

  private async apply(doc: RemoteFile, visiting: Set<string>): Promise<void> {
    try {
      await this.applyVersion(doc, visiting)
    } catch (error) {
      if (!(error instanceof Superseded)) throw error
      if (error.latest) await this.apply(error.latest, visiting)
    }
  }

  /** Traz para a pasta uma versão do servidor, juntando com o que mudou aqui. */
  private async applyVersion(doc: RemoteFile, visiting: Set<string>) {
    const row = this.state.byId(doc._id)
    if (row?.rev === doc._rev) return // foi este aparelho que enviou
    if (doc._deleted) return this.applyDelete(doc, row)
    if (invalidPath(doc.path)) return this.problem(String(doc.path), 'o nome não é aceito no Windows')
    if (!row) return this.applyNew(doc, visiting)

    // O envio anterior chegou ao servidor, mas a resposta se perdeu.
    if (row.sentHash && row.sentHash === doc.hash) {
      Object.assign(row, { hash: row.sentHash, base: row.sentBase, size: -1 })
    }
    const kind = kindOf(doc.path)
    const local = await this.read(row.path)
    const moved = doc.path !== row.remotePath
    let target = moved ? doc.path : row.path
    const next: Row = { ...row, rev: doc._rev!, remotePath: doc.path, sentHash: '', sentBase: null }

    if (!local) {
      if (doc.hash === row.hash) return this.state.save(next) // apagado aqui e só movido lá: continua apagado
      // Apagado aqui e editado lá: o arquivo volta.
      const data = await this.content(doc)
      target = await this.claim(target, doc, visiting)
      return this.write(target, data, null, { ...next, path: target }, kind)
    }

    if (doc.hash !== row.hash) {
      const data = local.hash === doc.hash ? local.data : await this.content(doc)
      let result = data
      if (local.hash !== row.hash && local.hash !== doc.hash) {
        result = await this.merge(doc, row, local, data)
      }
      // Grava com a revisão antiga. Se o app cair antes de mover, esta versão é recebida de novo.
      const half: Row = { ...row, hash: doc.hash, base: kind === 'binary' ? null : data, sentHash: '', sentBase: null }
      if (result !== local.data) await this.replace(local.path, result, local.hash)
      this.state.save({ ...half, size: -1 })
      Object.assign(next, half, { rev: next.rev, remotePath: next.remotePath, size: -1 })
      this.report.received++
    }

    if (target !== row.path) {
      if (keyOf(target) !== keyOf(row.path)) target = await this.claim(target, doc, visiting)
      // Liberar o caminho pode ter tirado este arquivo do lugar, quando dois trocam de nome.
      if (this.state.byId(row.id)?.path !== row.path) throw new Changed()
      await this.moveFile(row.path, target)
      next.path = target
      this.report.received++
    }
    this.state.save(next)
    await this.settle(next.id)
  }

  /** Guarda tamanho e data se o arquivo no disco já é a versão sincronizada, para não ler de novo depois. */
  private async settle(id: string) {
    const row = this.state.byId(id)
    const local = row && (await this.read(row.path))
    if (row && local?.hash === row.hash) this.state.touch(id, local.size, local.ctime)
  }

  private async applyNew(doc: RemoteFile, visiting: Set<string>) {
    const row: Row = {
      ...{ id: doc._id, path: doc.path, remotePath: doc.path, rev: doc._rev!, hash: doc.hash },
      ...{ base: null, size: -1, ctime: 0, sentHash: '', sentBase: null }
    }
    const kind = kindOf(doc.path)
    const occupant = this.state.byPath(doc.path)
    const local = await this.read(doc.path)
    // O mesmo arquivo já está aqui, sem nunca ter sido sincronizado.
    if (local?.hash === doc.hash && !occupant?.rev) {
      if (occupant) this.state.remove(occupant.id)
      const { size, ctime, data } = local
      return this.state.save({ ...row, size, ctime, base: kind === 'binary' ? null : data })
    }
    const data = await this.content(doc)
    row.path = await this.claim(doc.path, doc, visiting)
    await this.write(row.path, data, null, row, kind)
  }

  private async applyDelete(doc: RemoteFile, row: Row | undefined) {
    if (!row) return
    const local = await this.read(row.path)
    if (!local) return this.state.remove(row.id)
    // Um envio sem resposta só conta se foi essa versão que o outro aparelho apagou. Senão, ela nunca chegou lá.
    if (local.hash === row.hash || (row.sentHash && local.hash === row.sentHash && doc.hash === row.sentHash)) {
      await moveToTrash(this.root, row.path)
      this.state.remove(row.id)
      this.report.received++
      return
    }
    // Apagado lá e editado aqui: o arquivo volta no próximo envio. O CouchDB só aceita recriar sem citar a revisão.
    this.state.save({ ...row, rev: '', hash: '', base: null, size: -1, sentHash: '', sentBase: null })
  }

  private async merge(doc: RemoteFile, row: Row, local: Local, theirs: Buffer): Promise<Buffer> {
    const mineIsNewer = local.mtime >= doc.mtime
    const kind = kindOf(doc.path)
    const texts = kind !== 'binary' && row.base && isUtf8(local.data) && isUtf8(theirs)
    if (texts && kind === 'text') {
      const text = mergeText(local.data.toString('utf8'), row.base!.toString('utf8'), theirs.toString('utf8'))
      if (text !== null) return Buffer.from(text, 'utf8')
    }
    const [winner, loser] = mineIsNewer ? [local.data, theirs] : [theirs, local.data]
    if (texts && kind === 'canvas') {
      const merged = mergeCanvas(winner.toString('utf8'), row.base!.toString('utf8'), loser.toString('utf8'))
      if (merged) {
        if (merged.clash) await this.copy(row.path, loser, mineIsNewer ? doc.mtime : local.mtime)
        return Buffer.from(merged.text, 'utf8')
      }
    }
    await this.copy(row.path, loser, mineIsNewer ? doc.mtime : local.mtime)
    return winner
  }

  /** Salva a versão que perdeu ao lado do arquivo. */
  private async copy(path: string, data: Buffer, mtime: number) {
    for (;;) {
      const name = await this.freeName(path, mtime, sha(data))
      const existing = await this.read(name)
      // Já foi salva numa tentativa que parou no meio.
      if (!existing && !(await replaceFile(await resolveInVault(this.root, name), data, null))) continue
      if (!this.report.copies.includes(name)) this.report.copies.push(name)
      return
    }
  }

  /** "Nome (conflito AAAA-MM-DD HHmm).md", com um número se já existir com outro conteúdo. */
  private async freeName(path: string, mtime: number, reuse = ''): Promise<string> {
    const extension = extname(path)
    const date = new Date(mtime)
    const pad = (value: number) => String(value).padStart(2, '0')
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    const stem = path.slice(0, path.length - extension.length).replace(/ \(conflito \d{4}-\d\d-\d\d \d{4}( \d+)?\)$/, '')
    for (let n = 1; ; n++) {
      const name = `${stem} (conflito ${day} ${pad(date.getHours())}${pad(date.getMinutes())}${n > 1 ? ` ${n}` : ''})${extension}`
      // Num conflito dentro de uma cópia de conflito, o nome pode ser o do próprio arquivo.
      if (keyOf(name) === keyOf(path) || this.state.byPath(name)) continue
      const local = await this.read(name)
      if (!local || local.hash === reuse) return name
    }
  }

  /**
   * Libera o caminho para o arquivo que chega e devolve onde ele deve ficar.
   * Dois arquivos com o mesmo caminho são mantidos, e um deles muda de nome.
   */
  private async claim(path: string, doc: RemoteFile, visiting: Set<string>): Promise<string> {
    let occupant = this.state.byPath(path)
    if (occupant?.id === doc._id) occupant = undefined
    if (occupant?.rev && !visiting.has(occupant.id)) {
      // Talvez o ocupante também tenha saído daqui, numa mudança que ainda não chegou.
      visiting.add(occupant.id).add(doc._id)
      const latest = await this.couch.latest(occupant.id)
      if (latest && latest._rev !== occupant.rev) {
        await this.applySafely(latest, visiting)
        occupant = this.state.byPath(path)
      }
      // Os aparelhos precisam escolher o mesmo arquivo para mudar de nome.
      if (occupant && occupant.id < doc._id && occupant.path === occupant.remotePath) return this.freeName(path, doc.mtime)
    }
    const local = await this.read(path)
    if (local && local.path === path) {
      const name = await this.freeName(path, local.mtime)
      await this.moveFile(path, name)
      if (occupant) this.state.move(occupant.id, name)
    } else if (occupant) {
      // Apagado aqui e ainda não enviado: guarda o registro sem segurar o caminho.
      this.state.move(occupant.id, await this.freeName(path, doc.mtime))
    }
    return path
  }

  private async moveFile(from: string, to: string) {
    const [source, target] = [await resolveInVault(this.root, from), await resolveInVault(this.root, to)]
    if (keyOf(from) !== keyOf(to) && (await stat(target).catch(() => null))) throw new Changed()
    await mkdir(dirname(target), { recursive: true })
    await renameWithRetry(source, target)
  }

  private async replace(path: string, data: Buffer, expected: string | null) {
    if (!(await replaceFile(await resolveInVault(this.root, path), data, expected))) throw new Changed()
  }

  private async write(path: string, data: Buffer, expected: string | null, row: Row, kind: FileKind) {
    await this.replace(path, data, expected)
    const info = await stat(join(this.root, path))
    this.state.save({
      ...{ ...row, path, hash: sha(data), base: kind === 'binary' ? null : data },
      ...{ size: info.size, ctime: info.size === data.length ? info.ctimeMs : 0, sentHash: '', sentBase: null }
    })
    this.report.received++
  }

  // Enviar

  /** Devolve false se o servidor tinha versões mais novas e é preciso mais uma rodada. */
  private async push(gone: Row[], dirty: string[]): Promise<boolean> {
    let clean = true
    let moved = false
    let batch: Outgoing[] = []
    let bytes = 0
    const flush = async () => {
      if (!batch.length) return
      const sending = batch
      batch = []
      bytes = 0
      // Registra antes de enviar. Se a resposta se perder, dá para reconhecer o próprio envio.
      this.state.transaction(() => sending.forEach(({ row }) => row && this.state.save(row)))
      const results = await this.couch.bulk(sending.map(({ doc }) => doc))
      const conflicts: string[] = []
      this.state.transaction(() =>
        results.forEach((result, i) => {
          if (!this.sent(result, sending[i])) conflicts.push(result.id)
        })
      )
      for (const id of conflicts) await this.resolve(id)
      if (conflicts.length) moved = true
    }
    const add = async ({ doc, local, row }: Outgoing) => {
      if (local && doc.content === undefined) {
        // Arquivo grande ou binário: vai sozinho, com o conteúdo anexado.
        doc._attachments = { [ATTACHMENT]: { content_type: 'application/octet-stream', data: local.data.toString('base64') } }
        if (row) this.state.save(row)
        if (!this.sent(await this.couch.put(doc), { doc, local })) {
          await this.resolve(doc._id)
          moved = true
        }
        return
      }
      batch.push({ doc, local, row })
      bytes += local?.size ?? 0
      if (batch.length >= PAGE || bytes >= BATCH_BYTES) await flush()
    }

    for (const row of gone) {
      if (moved) break
      // Nunca chegou ao servidor.
      if (!row.rev) this.state.remove(row.id)
      else {
        const deleted = { _id: row.id, _rev: row.rev, _deleted: true, path: row.remotePath, kind: kindOf(row.path) }
        await add({ doc: { ...deleted, hash: row.hash, size: 0, mtime: Date.now() }, local: null })
      }
    }

    const files: { id?: string; file?: Found }[] = [...dirty.map((id) => ({ id })), ...this.created.map((file) => ({ file }))]
    // Resolver um conflito pode mover arquivos que já estavam preparados. Por isso o resto fica para outra rodada.
    for (let start = 0; start < files.length && !moved; start += PARALLEL) {
      const ready = await Promise.all(files.slice(start, start + PARALLEL).map((entry) => this.prepare(entry)))
      for (const outgoing of ready) {
        if (outgoing === 'busy') clean = false
        else if (outgoing) await add(outgoing)
        if (moved) break
      }
    }
    if (!moved) await flush()
    return clean && !moved
  }

  /** Lê um arquivo e monta o envio. */
  private async prepare(entry: { id?: string; file?: Found }): Promise<Outgoing | 'busy' | null> {
    let row = entry.id ? this.state.byId(entry.id) : undefined
    const path = row?.path ?? entry.file?.path
    if (!path) return null
    if (invalidPath(path)) {
      this.problem(path, 'o nome não é aceito no Windows')
      return null
    }
    const size = entry.file?.size ?? ((await stat(join(this.root, path)).catch(() => null))?.size ?? 0)
    if (size > MAX_SIZE) {
      this.problem(path, 'passa de 20 MB e ficou só neste aparelho')
      return null
    }
    let local: Local | null
    try {
      local = await this.read(path)
    } catch {
      this.problem(path, 'está em uso por outro programa')
      return 'busy'
    }
    if (!local) return null // saiu do lugar agora: a próxima conferência resolve
    const kind = kindOf(path)
    row ??= {
      ...{ id: `file_${randomUUID()}`, path, remotePath: path, rev: '', hash: '', base: null, size: -1, ctime: 0 },
      ...{ sentHash: '', sentBase: null }
    }
    const pending: Row = { ...row, sentHash: local.hash, sentBase: kind === 'binary' ? null : local.data }
    const doc: RemoteFile = { _id: row.id, path, kind, hash: local.hash, size: local.size, mtime: Math.round(local.mtime) }
    if (row.rev) doc._rev = row.rev
    if (local.size <= INLINE_LIMIT && isUtf8(local.data)) doc.content = local.data.toString('utf8')
    return { doc, local, row: pending }
  }

  private sent(result: { id: string; rev?: string; error?: string; reason?: string }, { doc, local }: Outgoing) {
    if (result.error === 'conflict') return false
    if (!result.rev) {
      this.problem(doc.path, result.reason ?? result.error ?? 'o servidor recusou')
      return true
    }
    this.report.sent++
    const row = this.state.byId(doc._id)
    if (!local || !row) this.state.remove(doc._id)
    else {
      this.state.save({
        ...{ ...row, remotePath: doc.path, rev: result.rev, hash: local.hash, size: local.size, ctime: local.ctime },
        ...{ base: doc.kind === 'binary' ? null : local.data, sentHash: '', sentBase: null }
      })
    }
    return true
  }

  private async resolve(id: string) {
    const latest = await this.couch.latest(id)
    if (latest) await this.applySafely(latest)
  }
}

/** Outro aparelho enviou uma versão mais nova enquanto esta era recebida. */
class Superseded extends Error {
  constructor(readonly latest: RemoteFile | null) {
    super()
  }
}
