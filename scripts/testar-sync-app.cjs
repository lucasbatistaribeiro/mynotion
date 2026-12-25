// O app de verdade como um aparelho e o motor de sincronização como o outro. Iniciado por testar-sync.mjs.
const { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')
const { Couch, SyncEngine } = require('../out/main/engine.js')

const other = JSON.parse(process.env.OUTRO)
const server = JSON.parse(process.env.MYNOTION_SYNC)
const read = (root, name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : null)
const vault = process.env.MYNOTION_COFRE
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} app: ${name}${ok ? '' : ` ${detail}`}`)
}
const passes = (test, what) => until(test, what).then(() => true, () => false)

async function main() {
  mkdirSync(other.root, { recursive: true })
  const engine = new SyncEngine(other.root, other.state, new Couch(server.url, server.user, server.password))
  const write = (text) => {
    writeFileSync(join(other.root, 'Nota.md'), text)
    engine.poke()
  }
  void engine.start()
  const t = await start()
  await t.ready()
  await t.waitFor(`document.querySelector('.sync-status')?.textContent === 'Sincronizado'`, 'estado')
  check('a nota do app chega ao outro aparelho', await passes(() => read(other.root, 'Nota.md') === 'começo\n\nmeio\n\nfim\n', 'chegar'))
  await t.open('Nota')
  write('começo\n\nmeio do celular\n\nfim\n')
  check('a mudança de fora aparece na nota aberta', await passes(() => t.run(`document.querySelector('.cm-content').textContent.includes('meio do celular')`), 'tela'))
  await sleep(300)
  t.key('Home', ['control'])
  await t.type('X')
  check('o que se digita no app chega ao outro', await passes(() => read(other.root, 'Nota.md') === 'Xcomeço\n\nmeio do celular\n\nfim\n', 'digitar'), read(other.root, 'Nota.md'))
  await t.type('Y')
  write('Xcomeço\n\nmeio do celular\n\nfim mudado\n')
  const asked = await passes(() => t.run(`document.body.textContent.includes('mudou fora do app')`), 'aviso')
  check('digitar enquanto chega uma mudança não passa por cima dela', asked && read(vault, 'Nota.md').includes('fim mudado'), read(vault, 'Nota.md'))
  check('o texto digitado continua na tela', await t.run(`document.querySelector('.cm-content').textContent.includes('XYcomeço')`))
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  check('nenhuma cópia de conflito', !readdirSync(vault).some((f) => f.includes('conflito')))
  await engine.stop()
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
