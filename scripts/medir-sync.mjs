// Mede a sincronização do cofre de teste com um CouchDB local. Uso: npm run medir:sync
import { appendFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startCouch } from './couchdb.mjs'

const tmp = resolve(dirname(fileURLToPath(import.meta.url)), '../.tmp')
const { Couch, SyncEngine } = createRequire(import.meta.url)('../out/main/engine.js')
const source = join(tmp, 'cofre-teste')
if (!existsSync(source)) throw new Error('Rode antes: npm run gerar-cofre')
const base = join(tmp, `medir-sync-${process.pid}`)
const couch = await startCouch()
const time = async (what, task) => {
  const from = performance.now()
  const result = await task()
  console.log(`${what}: ${((performance.now() - from) / 1000).toFixed(2)} s`, result ? `(${result.sent} enviados, ${result.received} recebidos)` : '')
}
const engines = []
try {
  const vault = await couch.createVault()
  const device = (name, root) => {
    mkdirSync(root, { recursive: true })
    const engine = new SyncEngine(root, join(base, `${name}.db`), new Couch(`${couch.url}/${vault}`, couch.app.user, couch.app.password))
    engines.push(engine)
    return engine
  }
  // O cofre de teste só é lido no primeiro envio. As edições são feitas na outra pasta.
  const pc = device('pc', source)
  const other = join(base, 'outro')
  const cel = device('outro', other)
  await time('Primeiro envio', () => pc.syncOnce())
  await time('Primeira cópia em outro aparelho', () => cel.syncOnce())
  await time('Conferir sem mudanças', () => cel.syncOnce())
  const names = (await couch.request('GET', `/${vault}/_all_docs?include_docs=true&limit=101`)).rows.map((r) => r.doc?.path).filter((p) => p?.endsWith('.md')).slice(0, 100)
  appendFileSync(join(other, names[0]), '\nmais uma linha\n')
  await time('Enviar uma nota editada', () => cel.syncOnce())
  for (const name of names) appendFileSync(join(other, name), '\noutra linha\n')
  await time(`Enviar ${names.length} notas editadas`, () => cel.syncOnce())
  const info = await couch.request('GET', `/${vault}`)
  const mb = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`
  console.log(`Banco no servidor: ${mb(info.sizes.file)} em disco, ${mb(info.sizes.external)} de conteúdo, ${info.doc_count} documentos`)
  console.log(`Estado no aparelho: ${mb(statSync(join(base, 'outro.db')).size)}. Memória do processo: ${mb(process.memoryUsage().rss)}`)
} finally {
  await Promise.all(engines.map((engine) => engine.stop()))
  couch.stop()
  rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(0)
