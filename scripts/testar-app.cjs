const { readFileSync, readdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTION_COFRE
const read = (name) => readFileSync(join(vault, name), 'utf8')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : ` ${detail}`}`)
}

async function main() {
  const t = await start()
  const { run, open, type, key, waitFor, click } = t
  const saved = () => waitFor(`document.querySelector('.save-status')?.textContent === 'Salvo'`, 'salvar')
  const attempt = (path) => run(`window.mynotion.readFile(${JSON.stringify(path)}).then(() => 'leu', () => 'recusou')`)
  const search = (query) => run(`window.mynotion.search(${JSON.stringify(query)}).then((r) => r.hits.map((h) => h.path).join())`)
  await t.ready()

  // Abrir não altera
  const before = { crlf: read('CRLF.md'), lf: read('LF.md'), canvas: read('Quadro.canvas') }
  await open('LF')
  await sleep(1000)
  await open('CRLF')
  await sleep(1000)
  check('abrir uma nota não altera o arquivo', read('LF.md') === before.lf && read('CRLF.md') === before.crlf)

  // Editar só muda o trecho editado
  key('Home', ['control'])
  await type('X')
  await waitFor(`document.querySelector('.save-status').textContent === 'Salvando…'`, 'edição pendente')
  await saved()
  check('BOM e quebras de linha misturadas são mantidos', read('CRLF.md') === before.crlf.replace('# T', '# XT'), JSON.stringify(read('CRLF.md')))
  await open('LF')
  key('End', ['control'])
  await type('fim')
  await waitFor(`document.querySelector('.save-status').textContent === 'Salvando…'`, 'edição pendente')
  await saved()
  check('o resto do Markdown não é reformatado', read('LF.md') === `${before.lf}\nfim`, JSON.stringify(read('LF.md')))
  check('não sobra arquivo temporário', !readdirSync(vault).some((f) => f.endsWith('.tmp')))

  // Conflito com mudança de fora
  await open('Conflito')
  key('Home', ['control'])
  await type('meu ')
  writeFileSync(join(vault, 'Conflito.md'), 'de fora\n')
  await waitFor(`document.body.textContent.includes('mudou fora do app')`, 'aviso de conflito')
  await sleep(1200)
  check('conflito não apaga a versão de fora', read('Conflito.md') === 'de fora\n', read('Conflito.md'))
  await click('Manter a minha versão')
  await until(() => read('Conflito.md') === 'meu original\n', 'manter a minha').catch(() => {})
  check('manter a minha versão grava o texto do editor', read('Conflito.md') === 'meu original\n', read('Conflito.md'))
  await saved()
  writeFileSync(join(vault, 'Conflito.md'), 'nova de fora\n')
  const reloaded = await waitFor(`document.querySelector('.cm-content').textContent.includes('nova de fora')`, 'recarregar').catch(() => false)
  check('sem edição pendente, a tela atualiza', reloaded)

  // Índice
  check('busca ignora acentos e maiúsculas', (await search('MEMORIA organiz')) === 'Organização.md', await search('MEMORIA organiz'))
  writeFileSync(join(vault, 'Pasta/Criada fora.md'), 'zebra listrada')
  const found = await until(async () => (await search('zebra')) === 'Pasta/Criada fora.md', 'arquivo novo').catch(() => false)
  check('arquivo criado fora do app entra na busca', found)
  check('links inversos', (await run(`window.mynotion.backlinks('CRLF.md').then((p) => p.join())`)) === 'Organização.md')
  check('sintaxe de busca digitada não quebra', (await search('"a* OR (')) !== null)

  // Segurança
  const refused = []
  for (const path of ['../segredo.md', join(vault, '../segredo.md'), '.obsidian/app.json', 'Pasta/../../segredo.md', '']) refused.push(await attempt(path))
  check('caminhos fora do cofre são recusados', refused.every((r) => r === 'recusou'), refused.join())
  check('a interface não tem acesso ao Node', await run(`typeof require === 'undefined' && typeof process === 'undefined'`))
  await click('Latin1')
  const encoding = await waitFor(`document.querySelector('[role=alert]')?.textContent.includes('UTF-8')`, 'aviso UTF-8').catch(() => false)
  check('arquivo que não é UTF-8 não é aberto', encoding)

  // Canvas
  await open('Quadro')
  await waitFor(`document.querySelectorAll('.card').length === 2`, 'cartões')
  await waitFor(`document.querySelectorAll('.card-body').length === 2 && [...document.querySelectorAll('.card')].some((c) => c.textContent.includes('texto'))`, 'nota no cartão')
  await sleep(300)
  check('HTML de uma nota não executa código', (await run(`window.invadido === undefined && !document.querySelector('.card [onerror], .card script')`)))
  check('abrir um canvas não altera o arquivo', read('Quadro.canvas') === before.canvas)
  // O quadro se ajusta à tela ao abrir. Antes disso, os movimentos do mouse chegam juntos e não viram arraste.
  await waitFor(`!document.querySelector('.react-flow__viewport').style.transform.startsWith('translate(0px, 0px)')`, 'canvas ajustado')
  const frame = () => run('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  await frame()
  const point = JSON.parse(
    await run(`JSON.stringify((() => { const r = [...document.querySelectorAll('.card')].find((c) => c.textContent.includes('Olá')).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })())`)
  )
  const mouse = (type, x, y) => t.page.sendInputEvent({ type, x, y, button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] })
  mouse('mouseDown', point.x, point.y)
  for (let i = 1; i <= 10; i++) {
    mouse('mouseMove', point.x + i * 5, point.y + i * 3)
    await frame()
  }
  mouse('mouseUp', point.x + 50, point.y + 30)
  await until(() => read('Quadro.canvas') !== before.canvas, 'gravar canvas').catch(() => {})
  const data = JSON.parse(read('Quadro.canvas'))
  const [a, b] = data.nodes
  check('mover um cartão grava a posição', a.x > 0 && a.y > 0 && b.x === 400, JSON.stringify(a))
  check('campos desconhecidos do canvas são mantidos', data.versaoFutura === 7 && a.campoNovo?.x === 1 && data.edges[0].outroCampo === true)

  // Fechar logo depois de digitar
  await open('Fechar')
  key('Home', ['control'])
  await type('A')
  await waitFor(`document.querySelector('.cm-content').textContent.includes('Aantes')`, 'digitar')
  const pending = read('Fechar.md') === 'antes\n'
  // A política de segurança avisa ao barrar o código plantado em Perigo.md. Isso é o esperado.
  const errors = t.errors.filter((e) => !e.startsWith('Executing inline event handler violates'))
  check('sem erros no console', errors.length === 0, errors.join(' | '))
  t.app.on('will-quit', () => {
    check('fechar logo depois de digitar não perde texto', pending && read('Fechar.md') === 'Aantes\n', `${pending} ${read('Fechar.md')}`)
    console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
    t.app.exit(failed ? 1 : 0)
  })
  t.win.close()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
