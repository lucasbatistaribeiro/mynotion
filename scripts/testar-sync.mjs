// Testes da sincronização entre "aparelhos" (pastas), com um CouchDB de verdade. Uso: npm run test:sync
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { startCouch } from './couchdb.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const { Couch, SyncEngine, mergeCanvas, mergeText, invalidPath } = createRequire(import.meta.url)('../out/main/engine.js')
const base = resolve(here, '../.tmp', `sync-${process.pid}`)
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 2000)}`}`)
}

// Fica entre o aparelho e o servidor, para simular a rede.
async function network(target) {
  const net = { online: true, dropReplies: 0, pattern: null }
  const server = createServer((req, res) => {
    if (!net.online) return req.socket.destroy()
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const up = httpRequest(target + req.url, { method: req.method, headers: req.headers }, (reply) => {
        // O servidor já gravou, mas a resposta não volta.
        if (net.dropReplies > 0 && net.pattern.test(`${req.method} ${req.url}`)) {
          net.dropReplies--
          return res.destroy()
        }
        res.writeHead(reply.statusCode, reply.headers)
        reply.pipe(res)
      })
      up.on('error', () => res.destroy())
      res.on('close', () => up.destroy())
      up.end(Buffer.concat(chunks))
    })
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  net.url = `http://127.0.0.1:${server.address().port}`
  net.close = () => (server.closeAllConnections(), server.close())
  return net
}

const couch = await startCouch()
const nets = []
const engines = new Set()

class Device {
  constructor(name, vault, url, couchVault) {
    this.name = name
    this.root = join(base, vault, name)
    this.state = join(base, vault, `${name}.db`)
    this.url = `${url}/${couchVault}`
    mkdirSync(this.root, { recursive: true })
    this.connect()
  }
  connect() {
    this.engine = new SyncEngine(this.root, this.state, new Couch(this.url, couch.app.user, couch.app.password))
    engines.add(this)
  }
  sync(options) {
    return this.engine.syncOnce(options)
  }
  path(name) {
    return join(this.root, name)
  }
  write(name, data, age = 0) {
    mkdirSync(dirname(this.path(name)), { recursive: true })
    writeFileSync(this.path(name), data)
    if (age) utimesSync(this.path(name), new Date(), new Date(Date.now() - age))
  }
  read(name) {
    return existsSync(this.path(name)) ? readFileSync(this.path(name), 'utf8') : null
  }
  rename(from, to) {
    mkdirSync(dirname(this.path(to)), { recursive: true })
    renameSync(this.path(from), this.path(to))
  }
  remove(name) {
    unlinkSync(this.path(name))
  }
  files() {
    const all = {}
    for (const entry of readdirSync(this.root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue
      const full = join(entry.parentPath, entry.name)
      const name = full.slice(this.root.length + 1).replaceAll('\\', '/')
      if (!name.startsWith('.')) all[name] = readFileSync(full, 'latin1')
    }
    return all
  }
  names() {
    return Object.keys(this.files()).sort()
  }
}

let count = 0
/** Um cofre novo com aparelhos ligados cada um por sua própria rede. */
async function vault(names = ['pc', 'celular']) {
  const couchVault = await couch.createVault()
  const folder = `cofre-${++count}`
  const devices = []
  for (const name of names) {
    const net = await network(couch.url)
    nets.push(net)
    const device = new Device(name, folder, net.url, couchVault)
    device.net = net
    device.vault = couchVault
    devices.push(device)
  }
  return devices
}
const equal = (a, b) => {
  const [x, y] = [a.files(), b.files()]
  const names = new Set([...Object.keys(x), ...Object.keys(y)])
  return [...names].filter((name) => x[name] !== y[name])
}
/** Sincroniza até ninguém ter mais nada a enviar ou receber. */
async function settle(devices) {
  for (let turn = 0; turn < 12; turn++) {
    let work = 0
    for (const device of devices) {
      const { sent, received } = await device.sync()
      work += sent + received
    }
    if (!work) return true
  }
  return false
}
const sameEverywhere = async (name, devices, detail) => {
  const quiet = await settle(devices)
  const different = devices.slice(1).flatMap((d) => equal(devices[0], d))
  check(name, quiet && !different.length && (detail?.() ?? true), { quiet, different, files: devices.map((d) => d.names()) })
}
const fails = (promise) => promise.then(() => null, (error) => error.kind ?? String(error))

const tests = {
  async 'ida e volta'() {
    const [pc, cel] = await vault()
    const bom = '\uFEFF# Título\r\n\r\nação  \r\nsó LF\n'
    pc.write('Nota.md', bom)
    pc.write('Pasta/Sub/Outra.md', 'texto')
    pc.write('Vazia.md', '')
    pc.write('Quadro.canvas', '{"nodes":[],"edges":[]}')
    pc.write('Imagem.png', randomBytes(200_000))
    pc.write('Latin1.md', Buffer.from([0x6e, 0xe3, 0x6f]))
    pc.write('Zeros.md', 'a\0b')
    pc.write('Grande.md', 'linha de texto\n'.repeat(700_000))
    pc.write('.obsidian/app.json', '{}')
    await pc.sync()
    await cel.sync()
    check('os arquivos chegam iguais, byte a byte', !equal(pc, cel).length && cel.names().length === 8, equal(pc, cel))
    check('pastas com ponto não sincronizam', !existsSync(cel.path('.obsidian')))
    cel.write('Nota.md', `${bom}do celular\n`)
    await cel.sync()
    await pc.sync()
    check('a edição volta para o primeiro aparelho', pc.read('Nota.md') === `${bom}do celular\n`)
    const quiet = [await pc.sync(), await cel.sync(), await pc.sync()]
    check('sem mudanças, nada é reenviado', quiet.every((r) => r.sent + r.received === 0), quiet)
    pc.rename('Pasta/Sub/Outra.md', 'Movida/Nome novo.md')
    pc.rename('Nota.md', 'nota.md')
    pc.remove('Vazia.md')
    const report = await pc.sync()
    await cel.sync()
    check('renomear, mover e apagar chegam ao outro', !equal(pc, cel).length && report.sent === 3, { report, files: cel.names() })
    const { rows } = await couch.request('GET', `/${pc.vault}/_all_docs`)
    check('renomear não cria outro documento', rows.filter((r) => r.id.startsWith('file_')).length === 7, rows.length)
    const trash = readdirSync(cel.path('.mynotion/trash'), { recursive: true })
    check('o que foi apagado no outro vai para a lixeira', trash.some((f) => f.endsWith('Vazia.md')), trash)
    check('não sobra arquivo temporário', ![pc, cel].some((d) => readdirSync(d.root, { recursive: true }).some((f) => f.endsWith('.tmp'))))
  },

  async 'limites'() {
    const [pc, cel] = await vault()
    pc.write('Vinte.bin', randomBytes(20 * 1024 * 1024))
    pc.write('Demais.bin', Buffer.alloc(20 * 1024 * 1024 + 1))
    const report = await pc.sync()
    await cel.sync()
    check('um arquivo de 20 MB sincroniza', cel.names().join() === 'Vinte.bin' && statSync(cel.path('Vinte.bin')).size === 20 * 1024 * 1024 && equal(pc, cel).join() === 'Demais.bin', cel.names())
    check('acima de 20 MB fica no aparelho, com aviso', report.problems.some((p) => p.path === 'Demais.bin'), report)
    const hostile = ['../fora.md', '/fora.md', 'C:/fora.md', 'a/../../fora.md', '.obsidian/x.md', 'nota.md:oculto', 'con.md', 'fim .', 'a\\b.md']
    check('caminhos perigosos são reconhecidos', hostile.every(invalidPath) && !invalidPath('Pasta/Ação (1).md'))
    const docs = hostile.map((path, i) => ({ _id: `file_ruim${i}`, path, kind: 'text', content: 'x', hash: '11f6ad8ec52a2984abaafd7c3b516503785c2072', size: 1, mtime: 1 }))
    await couch.request('POST', `/${pc.vault}/_bulk_docs`, { docs })
    const received = await cel.sync()
    check('o servidor não consegue gravar fora do cofre', received.problems.length === hostile.length && cel.names().length === 1 && !existsSync(join(cel.root, '../fora.md')), received)
  },

  async 'sem internet'() {
    const [pc, cel] = await vault()
    pc.write('A.md', 'a\n')
    pc.write('Apagar.md', 'x\n')
    pc.write('Mover.md', 'm\n')
    await pc.sync()
    await cel.sync()
    pc.net.online = false
    pc.write('A.md', 'a\nsem internet\n')
    pc.write('Nova.md', 'criada sem internet\n')
    pc.remove('Apagar.md')
    pc.rename('Mover.md', 'Movida.md')
    check('sem internet, o erro é reconhecido', (await fails(pc.sync())) === 'offline')
    check('sem internet, a pasta não muda', pc.names().join() === 'A.md,Movida.md,Nova.md' && pc.read('A.md') === 'a\nsem internet\n')
    // O app fecha e abre de novo.
    await pc.engine.stop()
    pc.connect()
    cel.write('Do celular.md', 'c\n')
    await cel.sync()
    pc.net.online = true
    await sameEverywhere('ao voltar, tudo é enviado e recebido', [pc, cel], () => cel.names().join() === 'A.md,Do celular.md,Movida.md,Nova.md' && cel.read('A.md') === 'a\nsem internet\n')
  },

  async 'resposta perdida'() {
    const [pc, cel] = await vault()
    const lose = async (text) => {
      Object.assign(pc.net, { dropReplies: 1, pattern: /_bulk_docs|PUT .*file_/ })
      const error = await fails(pc.sync())
      check(`${text}: o envio falha no aparelho`, error === 'offline' && pc.net.dropReplies === 0, error)
    }
    pc.write('Nota.md', 'um\n')
    pc.write('Foto.png', randomBytes(5000))
    await lose('criar')
    await sameEverywhere('criar: nada se repete', [pc, cel], () => cel.names().join() === 'Foto.png,Nota.md')
    pc.write('Nota.md', 'um dois\n')
    await lose('editar')
    pc.write('Nota.md', 'um dois três\n')
    await sameEverywhere('editar de novo no mesmo trecho não cria conflito', [pc, cel], () => cel.names().length === 2 && cel.read('Nota.md') === 'um dois três\n')
    pc.remove('Nota.md')
    await lose('apagar')
    await sameEverywhere('apagar: continua apagado', [pc, cel], () => cel.names().join() === 'Foto.png')
  },

  async 'conflitos'() {
    const [pc, cel] = await vault()
    const canvas = (nodes, edges = []) => JSON.stringify({ nodes, edges })
    const node = (id, extra) => ({ id, type: 'text', text: id, x: 0, y: 0, width: 1, height: 1, ...extra })
    const start = {
      'Junta.md': 'um\ndois\ntrês\nquatro\ncinco\n',
      'Choque.md': 'original\n',
      'Q.canvas': canvas([node('a'), node('b'), node('c')], [{ id: 'e', fromNode: 'a', toNode: 'c' }]),
      'Q2.canvas': canvas([node('a')]),
      'Editada.md': 'e\n',
      'Editada2.md': 'e2\n',
      'Dois nomes.md': 'nomes\n',
      'Move e edita.md': 'primeira\n',
      'Foto.png': 'foto'
    }
    for (const [name, text] of Object.entries(start)) pc.write(name, text)
    await pc.sync()
    await cel.sync()

    pc.write('Junta.md', 'UM\ndois\ntrês\nquatro\ncinco\n')
    cel.write('Junta.md', 'um\ndois\ntrês\nquatro\nCINCO\n')
    pc.write('Choque.md', 'do pc\n', 60_000)
    cel.write('Choque.md', 'do celular\n')
    pc.write('Q.canvas', canvas([node('a', { x: 50 }), node('b'), node('novo pc')]))
    cel.write('Q.canvas', canvas([node('a', { text: 'texto novo' }), node('b'), node('c'), node('novo cel')], [{ id: 'e', fromNode: 'a', toNode: 'c' }]))
    pc.write('Q2.canvas', canvas([node('a', { text: 'cartão do pc' })]))
    cel.write('Q2.canvas', canvas([node('a', { text: 'cartão do celular' })]), 60_000)
    pc.remove('Editada.md')
    cel.write('Editada.md', 'e editada\n')
    cel.remove('Editada2.md')
    pc.write('Editada2.md', 'e2 editada\n')
    pc.rename('Dois nomes.md', 'Nome do pc.md')
    cel.rename('Dois nomes.md', 'Nome do celular.md')
    pc.rename('Move e edita.md', 'Pasta/Movida.md')
    cel.write('Move e edita.md', 'primeira\nsegunda\n')
    pc.write('Foto.png', 'foto pc', 60_000)
    cel.write('Foto.png', 'foto celular')
    pc.write('Mesmo nome.md', 'nova no pc\n')
    cel.write('Mesmo nome.md', 'nova no celular\n')
    pc.write('Igual.md', 'igual\n')
    cel.write('Igual.md', 'igual\n')

    const [, second] = [await pc.sync(), await cel.sync()]
    await sameEverywhere('os aparelhos terminam iguais', [pc, cel])
    const names = pc.names()
    const all = names.map((name) => pc.read(name))
    const copies = names.filter((name) => name.includes('(conflito'))
    check('trechos diferentes são juntados', pc.read('Junta.md') === 'UM\ndois\ntrês\nquatro\nCINCO\n', pc.read('Junta.md'))
    check('mesmo trecho: fica a mais recente e a outra vira cópia', pc.read('Choque.md') === 'do celular\n' && copies.some((n) => n.startsWith('Choque') && pc.read(n) === 'do pc\n'), names)
    const q = JSON.parse(pc.read('Q.canvas'))
    const a = q.nodes.find((n) => n.id === 'a')
    check('canvas é juntado por cartão e campo', a.x === 50 && a.text === 'texto novo' && q.nodes.map((n) => n.id).sort().join() === 'a,b,novo cel,novo pc' && !q.edges.length && !copies.some((n) => n.startsWith('Q (')), q)
    check('canvas: o texto que perdeu fica numa cópia', all.filter((t) => t.includes('cartão do pc')).length === 1 && all.filter((t) => t.includes('cartão do celular')).length === 1 && pc.read('Q2.canvas').includes('cartão do pc'), names)
    check('apagado num lado e editado no outro: volta', pc.read('Editada.md') === 'e editada\n' && pc.read('Editada2.md') === 'e2 editada\n', names)
    check('renomeado nos dois lados: fica um só', all.filter((t) => t === 'nomes\n').length === 1, names)
    check('movido num lado e editado no outro: vale tudo', pc.read('Pasta/Movida.md') === 'primeira\nsegunda\n' && !names.includes('Move e edita.md'), names)
    check('imagem: a outra versão vira cópia', pc.read('Foto.png') === 'foto celular' && all.includes('foto pc'), names)
    check('dois arquivos novos com o mesmo nome são mantidos', all.includes('nova no pc\n') && all.includes('nova no celular\n') && names.includes('Mesmo nome.md'), names)
    check('dois arquivos novos e iguais viram um', all.filter((t) => t === 'igual\n').length === 1, names)
    check('as cópias aparecem no relatório', second.copies.length === 3 && copies.length === 4, { report: second.copies, copies })
  },

  async 'conflito numa cópia de conflito'() {
    const [pc, cel] = await vault()
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const name = `Nota (conflito ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}).md`
    pc.write(name, 'original\n')
    await pc.sync()
    await cel.sync()
    pc.write(name, 'do pc\n')
    cel.write(name, 'do celular\n')
    utimesSync(cel.path(name), now, now)
    utimesSync(pc.path(name), now, new Date(now.getTime() + 5))
    await pc.sync()
    await sameEverywhere('conflito numa cópia de conflito não perde texto', [cel, pc], () => ['do pc\n', 'do celular\n'].every((t) => cel.names().some((n) => cel.read(n) === t)))
  },

  async 'troca de nomes'() {
    const [pc, cel] = await vault()
    pc.write('A.md', 'conteúdo a\n')
    pc.write('B.md', 'b\n')
    pc.write('C.md', 'conteúdo c maior\n')
    await pc.sync()
    await cel.sync()
    // Cada passo é enviado, mas o outro aparelho só vê o resultado.
    pc.rename('A.md', 'tmp.md')
    await pc.sync()
    pc.rename('B.md', 'A.md')
    await pc.sync()
    pc.rename('tmp.md', 'B.md')
    await pc.sync()
    await sameEverywhere('trocar os nomes de duas notas não cria cópias', [cel, pc], () => cel.names().join() === 'A.md,B.md,C.md' && cel.read('A.md') === 'b\n')
  },

  async 'arquivos parecidos'() {
    const [pc, cel] = await vault()
    // Mesmo tamanho e mesma data, como em arquivos gravados no mesmo instante.
    const date = new Date(Date.now() - 60_000)
    for (const name of ['A.md', 'B.md']) {
      pc.write(name, `texto ${name[0]}\n`)
      utimesSync(pc.path(name), date, date)
    }
    await settle([pc, cel])
    pc.rename('A.md', 'C.md')
    pc.rename('B.md', 'A.md')
    await sameEverywhere('trocar nomes entre arquivos com o mesmo tamanho e a mesma data', [pc, cel], () => {
      const files = cel.files()
      return files['A.md'] === 'texto B\n' && files['C.md'] === 'texto A\n' && !files['B.md']
    })
  },

  async 'cópias com o mesmo nome'() {
    const [pc, cel] = await vault()
    const date = new Date(2026, 0, 2, 3, 4)
    for (let n = 0; n < 8; n++) {
      pc.write(`Nota ${n}.md`, 'do pc\n')
      pc.write(`Nota ${n} (conflito 2026-01-02 0304).md`, `cópia ${n}\n`)
      cel.write(`Nota ${n}.md`, `do celular ${n}\n`)
      utimesSync(cel.path(`Nota ${n}.md`), date, date)
    }
    // Se um arquivo muda de nome durante a gravação de outro, os dois podem escolher o mesmo lugar.
    let writing = 0
    let crossed = 0
    const { replace, moveFile } = Object.getPrototypeOf(cel.engine)
    cel.engine.replace = async function (...args) {
      writing++
      await replace.apply(this, args).finally(() => writing--)
    }
    cel.engine.moveFile = async function (...args) {
      if (writing) crossed++
      await moveFile.apply(this, args)
    }
    await sameEverywhere('uma cópia de conflito não é gravada por cima de outra que está chegando', [pc, cel], () => {
      const texts = Object.values(cel.files())
      return !crossed && texts.length === 24 && new Set(texts).size === 17
    })
  },

  async 'apagado durante o envio'() {
    const [pc, cel] = await vault()
    pc.write('Nota.md', 'um\n')
    await settle([pc, cel])
    pc.write('Nota.md', 'um\neditado aqui\n')
    cel.remove('Nota.md')
    // O outro aparelho apaga depois de este receber as mudanças e antes de enviar as dele.
    const push = pc.engine.push.bind(pc.engine)
    pc.engine.push = async (...args) => {
      pc.engine.push = push
      await cel.sync()
      return push(...args)
    }
    await sameEverywhere('apagar em um durante o envio do outro não perde a edição', [pc, cel], () => cel.read('Nota.md') === 'um\neditado aqui\n')
  },

  async 'proteções'() {
    const [pc, cel] = await vault()
    for (let i = 0; i < 30; i++) pc.write(`${i}.md`, `nota ${i}\n`)
    await pc.sync()
    await cel.sync()
    for (let i = 0; i < 30; i++) pc.remove(`${i}.md`)
    check('sumiço de quase tudo não apaga o servidor', (await fails(pc.sync())) === 'mass-delete')
    await cel.sync()
    check('o outro aparelho continua com tudo', cel.names().length === 30)
    await pc.sync({ allowMassDelete: true })
    await cel.sync()
    check('com confirmação, apaga e guarda na lixeira', cel.names().length === 0 && readdirSync(cel.path('.mynotion/trash')).filter((f) => !f.endsWith('.json')).length === 30)

    pc.write('Fica.md', 'fica\n')
    await pc.sync()
    await cel.sync()
    renameSync(cel.root, `${cel.root}-fora`)
    check('pasta do cofre ausente não apaga nada', (await fails(cel.sync())) === 'vault')
    renameSync(`${cel.root}-fora`, cel.root)

    await couch.request('DELETE', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}/_security`, { admins: { names: [], roles: [] }, members: { names: [couch.app.user], roles: [] } })
    await sameEverywhere('se o banco for recriado, os aparelhos enviam tudo de novo', [pc, cel], () => pc.names().join() === 'Fica.md')

    const wrong = new SyncEngine(pc.root, `${pc.state}-2`, new Couch(pc.url, couch.app.user, 'errada'))
    check('senha errada é reconhecida', (await fails(wrong.syncOnce())) === 'auth')
    await wrong.stop()
    let refused = false
    try {
      new Couch('http://exemplo.com/vault_x', 'a', 'b')
    } catch {
      refused = true
    }
    check('servidor sem HTTPS é recusado', refused)
  },

  async 'tempo real'() {
    const [pc, cel] = await vault()
    const state = {}
    for (const device of [pc, cel]) {
      await device.engine.stop()
      device.engine = new SyncEngine(device.root, device.state, new Couch(device.url, couch.app.user, couch.app.password), (s) => (state[device.name] = s.state))
      void device.engine.start()
    }
    const until = async (test, limit = 8000) => {
      const from = performance.now()
      while (!test()) {
        if (performance.now() - from > limit) return Infinity
        await new Promise((done) => setTimeout(done, 5))
      }
      return performance.now() - from
    }
    await until(() => state.pc === 'synced' && state.celular === 'synced')
    const times = []
    for (let i = 0; i < 20; i++) {
      pc.write('Viva.md', `versão ${i}\n`)
      pc.engine.poke()
      times.push(await until(() => cel.read('Viva.md') === `versão ${i}\n`))
    }
    times.sort((a, b) => a - b)
    check('uma mudança chega sozinha ao outro aparelho', times.at(-1) < 5000, times)
    console.log(`      do aviso até o outro aparelho, no mesmo PC: mediana ${Math.round(times[10])} ms, pior ${Math.round(times.at(-1))} ms`)
    cel.net.online = false
    pc.write('Viva.md', 'durante a queda\n')
    pc.engine.poke()
    cel.engine.poke()
    await until(() => state.celular === 'offline')
    check('a queda aparece no estado', state.celular === 'offline', state)
    cel.net.online = true
    const back = await until(() => cel.read('Viva.md') === 'durante a queda\n', 20_000)
    check('volta sozinho depois da queda', back < 20_000, String(back))
  },

  async 'queda do app'() {
    const [pc, cel] = await vault()
    const total = 150
    for (let i = 0; i < total; i++) pc.write(`${i % 5}/Nota ${i}.md`, `nota ${i}\n`)
    // Um processo de verdade, encerrado à força em momentos diferentes.
    let killed = 0
    const crash = async (device) => {
      await device.engine.stop()
      for (const ms of [140, 160, 180, 200, 220, 240, 270, 300]) {
        const code = "const { SyncEngine, Couch } = require(process.argv[1]); new SyncEngine(process.argv[2], process.argv[3], new Couch(process.argv[4], process.argv[5], process.argv[6])).syncOnce().then(() => process.exit(0), () => process.exit(1))"
        const child = spawn(process.execPath, ['-e', code, join(here, '../out/main/engine.js'), device.root, device.state, device.url, couch.app.user, couch.app.password], { stdio: 'ignore' })
        const timer = setTimeout(() => child.kill('SIGKILL'), ms)
        const result = await new Promise((done) => child.on('exit', done))
        clearTimeout(timer)
        if (result === null || child.killed) killed++
      }
      device.connect()
    }
    await crash(pc)
    await pc.sync()
    await crash(cel)
    for (let i = 0; i < total; i += 3) pc.write(`${i % 5}/Nota ${i}.md`, `nota ${i}\neditada\n`)
    for (let i = 1; i < total; i += 3) pc.rename(`${i % 5}/Nota ${i}.md`, `Movidas/Nota ${i}.md`)
    await crash(pc)
    await pc.sync()
    await crash(cel)
    const temps = () => [pc, cel].flatMap((d) => readdirSync(d.root, { recursive: true }).filter((f) => f.endsWith('.tmp')).map((f) => d.path(f)))
    const left = temps()
    // Como se um minuto tivesse passado.
    for (const file of left) utimesSync(file, new Date(), new Date(Date.now() - 61_000))
    await sameEverywhere('encerrar o processo no meio não perde nem repete nada', [pc, cel], () => killed > 0 && cel.names().length === total && !cel.names().some((n) => n.includes('conflito')))
    check('os temporários que sobraram são limpos', temps().length === 0, temps())
    console.log(`      ${left.length} temporários, ${killed} de 32 execuções encerradas no meio`)
  },

  async 'app'() {
    const [pc, cel] = await vault()
    await pc.engine.stop()
    engines.delete(pc)
    pc.write('Nota.md', 'começo\n\nmeio\n\nfim\n')
    const child = spawn(electron, [join(here, 'testar-sync-app.cjs')], {
      stdio: 'inherit',
      timeout: 60_000,
      env: {
        ...process.env,
        MYNOTION_COFRE: pc.root,
        MYNOTION_DADOS: join(base, 'dados'),
        MYNOTION_SYNC: JSON.stringify({ url: pc.url, user: couch.app.user, password: couch.app.password }),
        OUTRO: JSON.stringify({ root: cel.root, state: `${cel.state}-app` })
      }
    })
    const code = await new Promise((done) => child.on('exit', done))
    check('app: todos os passos', code === 0, `código ${code}`)
  },

  async 'junção'() {
    check('texto: mudanças no começo e no fim', mergeText('X\nb\nc\n', 'a\nb\nc\n', 'a\nb\nY\n') === 'X\nb\nY\n')
    check('texto: mudança igual nos dois', mergeText('a\nN\nc', 'a\nb\nc', 'a\nN\nc') === 'a\nN\nc')
    check('texto: mesmo trecho não é juntado', mergeText('a\n1\nc', 'a\nb\nc', 'a\n2\nc') === null)
    check('canvas ilegível não é juntado', mergeCanvas('{', '{}', '{}') === null)
    const big = Array.from({ length: 60_000 }, (_, i) => (i % 3 ? `Linha ${i} com um pouco de texto para ocupar espaço numa nota grande de verdade` : '')).join('\n')
    const from = performance.now()
    const merged = mergeText(`início\n${big}`, big, `${big}\nfim`)
    const ms = Math.round(performance.now() - from)
    check('uma nota de 3 MB é juntada', merged === `início\n${big}\nfim`)
    console.log(`      em ${ms} ms`)
  }
}

/** Três aparelhos fazem coisas aleatórias, com quedas de rede. No fim, todos iguais e nenhum texto perdido. */
async function random(seed) {
  let value = seed
  const next = (max) => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return Math.floor((value / 2 ** 32) * max)
  }
  const devices = await vault(['a', 'b', 'c'])
  const written = new Set()
  // Só pode sumir o que foi apagado de propósito, com o texto à vista naquele aparelho.
  const removed = new Set()
  const tokens = (text) => text.match(/#\d+#/g) ?? []
  const log = []
  let token = 0
  // Os arquivos depois de cada passo, para mostrar por onde passou um texto perdido.
  const history = []
  const trace = (what) => history.push({ what, files: devices.map((d) => d.files()) })
  for (let step = 0; step < 120; step++) {
    const device = devices[next(3)]
    const names = device.names()
    const name = names[next(names.length)]
    const folder = ['', 'P/', 'Q/'][next(3)]
    const action = next(10)
    trace(log.at(-1) ?? 'início')
    log.push(`${step} ${device.name} ${action} ${name}`)
    if (action < 2 || !name) {
      const mark = `#${++token}#`
      const path = `${folder}Nota ${next(6)}.md`
      if (names.includes(path)) continue
      device.write(path, `${mark}\n\nmeio\n\nfim\n`)
      written.add(mark)
    } else if (action < 5) {
      const mark = `#${++token}#`
      const lines = device.read(name).split('\n')
      lines.splice(next(lines.length + 1), 0, mark)
      device.write(name, lines.join('\n'))
      written.add(mark)
    } else if (action === 5) {
      const path = `${folder}Nota ${next(6)}.md`
      if (!names.includes(path)) device.rename(name, path)
    } else if (action === 6 && next(2)) {
      for (const mark of tokens(device.read(name))) removed.add(mark)
      device.remove(name)
    } else {
      const fault = next(6)
      if (fault === 0) device.net.online = false
      if (fault === 1) Object.assign(device.net, { dropReplies: 1, pattern: /_bulk_docs|_changes|_all_docs/ })
      await device.sync({ allowMassDelete: true }).catch((error) => {
        if (error.kind !== 'offline') throw error
      })
      Object.assign(device.net, { online: true, dropReplies: 0 })
    }
  }
  const quiet = await settle(devices)
  trace('fim')
  const different = [equal(devices[0], devices[1]), equal(devices[0], devices[2])].flat()
  const kept = new Set(Object.values(devices[0].files()).flatMap(tokens))
  const lost = [...written].filter((mark) => !kept.has(mark) && !removed.has(mark))
  const ok = quiet && !different.length && !lost.length
  if (!ok) console.log(`semente ${seed}`, { quiet, different, lost, names: devices.map((d) => d.names()) }, log.join('\n'))
  for (const mark of lost) {
    let before = ''
    for (const { what, files } of history) {
      const where = files.map((all, i) => `${devices[i].name}: ${Object.keys(all).filter((name) => all[name].includes(mark))}`).join(' | ')
      if (where !== before) console.log(`${mark} ${what} → ${where}`)
      before = where
    }
  }
  return { ok, written: written.size }
}

try {
  const only = process.argv[2]
  const wanted = Object.entries(tests).filter(([name]) => !only || name === only)
  if (!wanted.length && only !== 'aleatório') throw new Error(`Teste desconhecido: ${only}`)
  // Cada teste tem seu próprio cofre, então podem andar juntos. Os que dependem de tempo rodam depois.
  const alone = ['tempo real', 'queda do app', 'app']
  const run = async ([name, test]) => test().catch((error) => check(name, false, error.stack))
  await Promise.all(wanted.filter(([name]) => !alone.includes(name)).map(run))
  for (const entry of wanted.filter(([name]) => alone.includes(name))) await run(entry)
  if (!only || only === 'aleatório') {
    const first = Number(process.argv[3] ?? 1)
    const total = Number(process.argv[4] ?? 24)
    const results = []
    const seeds = Array.from({ length: total }, (_, i) => first + i)
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let seed; (seed = seeds.shift()) !== undefined; ) results.push(await random(seed).catch((e) => (console.log(`semente ${seed}`, e.stack), { ok: false, written: 0 })))
      })
    )
    const texts = results.reduce((sum, r) => sum + r.written, 0)
    check(`${total} sequências aleatórias em 3 aparelhos: iguais no fim, nenhum de ${texts} textos perdido`, results.every((r) => r.ok), `${results.filter((r) => !r.ok).length} com problema`)
  }
} finally {
  await Promise.all([...engines].map((device) => device.engine.stop().catch(() => {})))
  for (const net of nets) net.close()
  couch.stop()
}
console.log(failed ? `${failed} falha(s). Arquivos em ${base}` : 'Tudo certo')
if (!failed) rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
process.exit(failed ? 1 : 0)
