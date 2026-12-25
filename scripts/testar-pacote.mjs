// Confere o programa empacotado, sem as facilidades de teste. Uso: node scripts/testar-pacote.mjs [caminho do mynotion.exe]
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const exe = resolve(process.argv[2] ?? join(here, '../dist/win-unpacked/mynotion.exe'))
const base = resolve(here, '../.tmp', `pacote-${process.pid}`)
const [vault, data] = [join(base, 'cofre'), join(base, 'dados')]
mkdirSync(vault, { recursive: true })
mkdirSync(data)
writeFileSync(join(vault, 'Primeira.md'), '# Olá\numa jabuticaba e [[Segunda]] ![[ponto.png]]\n')
writeFileSync(join(vault, 'Segunda.md'), 'segunda\n')
writeFileSync(join(vault, 'ponto.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
writeFileSync(join(data, 'cofres.json'), JSON.stringify([vault]))
writeFileSync(join(data, 'janela-oculta'), '')
// Sem isto, um pacote antigo baixaria a versão publicada e a instalaria neste computador.
writeFileSync(join(data, 'preferencias.json'), '{"autoUpdate": false}')

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function until(test, what, timeout = 20_000) {
  for (const end = Date.now() + timeout; ; await sleep(50)) {
    const value = await Promise.resolve().then(test).catch(() => null)
    if (value) return value
    if (Date.now() > end) throw new Error(`Tempo esgotado: ${what}`)
  }
}
let failures = 0
const check = (name, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `  ${detail}`}`)
}

const launch = (...more) => spawn(exe, [`--user-data-dir=${data}`, ...more], { stdio: 'ignore' })
const child = launch('--remote-debugging-port=0')
const closed = new Promise((done) => child.on('exit', done))
try {
  const port = await until(() => readFileSync(join(data, 'DevToolsActivePort'), 'utf8').split('\n')[0], 'o programa abrir')
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'), 'janela')
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((done, fail) => Object.assign(socket, { onopen: done, onerror: fail }))
  let last = 0
  const waiting = new Map()
  const errors = []
  socket.onmessage = ({ data: raw }) => {
    const message = JSON.parse(raw)
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text)
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') errors.push(message.params.entry.text)
    waiting.get(message.id)?.(message)
  }
  const send = (method, params = {}) => new Promise((done) => (waiting.set(++last, done), socket.send(JSON.stringify({ id: last, method, params }))))
  const run = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description)
    return result.result.value
  }
  await send('Runtime.enable')
  await send('Log.enable')

  check('abre o cofre e lê as notas', await until(() => run(`/3 arquivos, \\d lidos/.test(document.querySelector('.index-status')?.textContent)`), 'índice').catch(() => false))
  check('busca com o SQLite', (await run(`window.mynotion.search('jabuticaba').then((r) => r.hits.map((h) => h.path).join())`)) === 'Primeira.md')
  await run(`[...document.querySelectorAll('.row')].find((r) => r.textContent === 'Primeira').click()`)
  check('mostra a nota com a imagem do cofre', await until(() => run(`document.querySelector('.lp-image')?.naturalWidth === 1`), 'imagem').catch(() => false))
  await run(`window.mynotion.readFile('Segunda.md').then((f) => window.mynotion.writeFile('Segunda.md', 'mudou\\n', f.hash))`)
  check('grava no arquivo', readFileSync(join(vault, 'Segunda.md'), 'utf8') === 'mudou\n')
  check('traz as licenças', /better-sqlite3 \d/.test(await run(`window.mynotion.licenses()`)) && existsSync(join(dirname(exe), 'LICENSES.chromium.html')))
  check('mostra a versão', (await run(`window.mynotion.version()`)) === JSON.parse(readFileSync(join(here, '../package.json'), 'utf8')).version)
  const second = launch()
  const code = await Promise.race([new Promise((done) => second.on('exit', done)), sleep(10_000).then(() => 'aberto')])
  if (code === 'aberto') second.kill()
  check('abrir de novo usa a mesma janela', code !== 'aberto' && child.exitCode === null)
  check('sem erros no console', !errors.length, errors.join(' | '))
  await run(`setTimeout(() => window.close(), 50)`)
  check('fecha por completo', (await Promise.race([closed, sleep(10_000).then(() => 'aberto')])) === 0)
} catch (error) {
  failures++
  console.log(`FALHA ${error.stack}`)
} finally {
  if (child.exitCode === null) child.kill()
}
if (!failures) rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
else console.log(`Arquivos do teste em ${base}`)
process.exit(failures ? 1 : 0)
