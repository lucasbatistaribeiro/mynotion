/** Conversa com um banco do CouchDB por HTTP. Usa só fetch, para servir também no Android. */
export type FileKind = 'text' | 'canvas' | 'binary'

export interface RemoteFile {
  _id: string
  _rev?: string
  _deleted?: boolean
  path: string
  kind: FileKind
  hash: string
  size: number
  /** Quando o arquivo mudou no aparelho de origem. Decide qual versão é a mais recente num conflito. */
  mtime: number
  /** Texto de até 1 MB. O resto vai como anexo. */
  content?: string
  _attachments?: Record<string, { content_type: string; data?: string; stub?: boolean }>
}

export type SyncErrorKind = 'offline' | 'auth' | 'server' | 'mass-delete' | 'vault'

export class SyncError extends Error {
  constructor(
    readonly kind: SyncErrorKind,
    message: string
  ) {
    super(message)
  }
}

export const ATTACHMENT = 'conteudo'
const TIMEOUT = 60_000

interface ChangesPage {
  results: { id: string; doc: RemoteFile }[]
  last_seq: string
  pending: number
}

type BulkResult = { id: string; rev?: string; error?: string; reason?: string }

export class Couch {
  private readonly authorization: string

  constructor(
    private readonly url: string,
    user: string,
    password: string
  ) {
    const { protocol, hostname } = new URL(url)
    if (protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(hostname)) {
      throw new SyncError('server', 'O servidor precisa usar HTTPS')
    }
    const bytes = new TextEncoder().encode(`${user}:${password}`)
    this.authorization = `Basic ${btoa(String.fromCharCode(...bytes))}`
  }

  private async send<T>(
    method: string,
    path: string,
    options: { body?: unknown; signal?: AbortSignal; read?: 'json' | 'bytes'; accept?: number[] } = {}
  ): Promise<{ status: number; body: T }> {
    const { body, signal, read = 'json', accept = [] } = options
    const timeout = AbortSignal.timeout(TIMEOUT)
    let response: Response
    let result: unknown
    try {
      response = await fetch(this.url + path, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { authorization: this.authorization, 'content-type': 'application/json' },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      })
      // Um servidor intermediário pode responder um erro que não é JSON.
      if (response.ok && read === 'bytes') result = await response.arrayBuffer()
      else {
        const text = await response.text()
        try {
          result = JSON.parse(text)
        } catch {
          if (response.ok) throw new Error('resposta incompleta')
        }
      }
    } catch (error) {
      if (signal?.aborted) throw error
      throw new SyncError('offline', `Sem conexão com o servidor (${error instanceof Error ? error.message : error})`)
    }
    if (response.ok || accept.includes(response.status)) return { status: response.status, body: result as T }
    if (response.status === 401 || response.status === 403) throw new SyncError('auth', 'O servidor recusou o usuário ou a senha')
    const reason = (result as { reason?: string } | undefined)?.reason ?? ''
    throw new SyncError(response.status >= 500 ? 'offline' : 'server', `O servidor respondeu ${response.status} ${reason}`.trim())
  }

  /** Identifica o banco. Se ele for recriado, o que o aparelho sabia deixa de valer. */
  async instance(): Promise<string> {
    const read = () => this.send<{ instance?: string }>('GET', '/vault', { accept: [404] })
    let found = await read()
    if (found.status === 404) {
      const body = { schemaVersion: 1, instance: crypto.randomUUID() }
      await this.send('PUT', '/vault', { body, accept: [409] })
      found = await read()
    }
    if (!found.body.instance) throw new SyncError('server', 'Este banco não é de um cofre')
    return found.body.instance
  }

  async changes(since: string, limit: number): Promise<ChangesPage> {
    return (await this.send<ChangesPage>('GET', `/_changes?include_docs=true&limit=${limit}&since=${encodeURIComponent(since)}`)).body
  }

  /** Espera a próxima mudança por até 50 segundos. */
  async waitForChange(since: string, signal: AbortSignal): Promise<void> {
    await this.send('GET', `/_changes?feed=longpoll&limit=1&timeout=50000&since=${encodeURIComponent(since)}`, { signal })
  }

  /** A versão atual, mesmo se foi apagada. */
  async latest(id: string): Promise<RemoteFile | null> {
    const { body } = await this.send<{
      rows: { error?: string; value?: { rev: string; deleted?: boolean }; doc?: RemoteFile | null }[]
    }>('POST', '/_all_docs?include_docs=true', { body: { keys: [id] } })
    const row = body.rows[0]
    if (!row || row.error || !row.value) return null
    if (row.value.deleted) return { _id: id, _rev: row.value.rev, _deleted: true } as RemoteFile
    return row.doc ?? null
  }

  async attachment(id: string): Promise<Uint8Array | null> {
    const { status, body } = await this.send<ArrayBuffer>('GET', `/${id}/${ATTACHMENT}`, { read: 'bytes', accept: [404] })
    return status === 404 ? null : new Uint8Array(body)
  }

  async bulk(docs: RemoteFile[]): Promise<BulkResult[]> {
    return (await this.send<BulkResult[]>('POST', '/_bulk_docs', { body: { docs } })).body
  }

  async put(doc: RemoteFile): Promise<BulkResult> {
    const { status, body } = await this.send<BulkResult>('PUT', `/${doc._id}`, { body: doc, accept: [409, 413] })
    if (status === 409) return { id: doc._id, error: 'conflict' }
    if (status === 413) return { id: doc._id, error: 'too_large', reason: 'grande demais para o servidor' }
    return body
  }
}
