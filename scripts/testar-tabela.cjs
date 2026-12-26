// Tabelas editadas direto nas células. Iniciado por testar.mjs.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const at = (name) => join(process.env.MYNOTION_COFRE, name)
const read = (name = 'Tabela.md') => readFileSync(at(name), 'utf8')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${detail}`}`)
}

async function main() {
  const t = await start()
  const { run, open, key, waitFor } = t
  const q = JSON.stringify
  const soon = (test) => until(async () => test(), '', 4000).then(() => true, () => false)
  let text = read()
  const original = text
  /** A nota ficou como antes, só com esta troca. */
  const changed = async (name, from, to) => {
    if (!text.includes(from)) throw new Error(`${name}: o teste esperava ${from}`)
    text = text.replace(from, () => to)
    check(name, await soon(() => read() === text), q(read()))
    text = read()
  }
  const write = async (value) => {
    await t.page.insertText(value)
    await sleep(50)
  }
  const keys = async (name, count = 1, modifiers = []) => {
    for (let n = 0; n < count; n++) {
      key(name, modifiers)
      await sleep(70)
    }
  }
  const mouse = (type, point, more = {}) => t.page.sendInputEvent({ type, ...point, button: 'left', clickCount: 1, ...more })
  const cell = (row, column) => `document.querySelectorAll('.lp-row')[${row}]?.querySelectorAll(':scope > .lp-cell')[${column}]`
  const center = (code, dx = 0) => run(`(() => { const e = ${code}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2) + ${dx}, y: Math.round(r.y + r.height / 2) } })()`)
  const click = async (code, more = {}) => {
    const point = await center(code)
    mouse('mouseMove', point)
    mouse('mouseDown', point, more)
    mouse('mouseUp', point, more)
    await sleep(90)
  }
  /** Clica no fim de uma célula. */
  const enter = async (row, column) => {
    await click(cell(row, column))
    await waitFor(`${cell(row, column)}?.contains(document.activeElement)`, `célula ${row},${column}`)
    await keys('End', 1, ['control'])
  }
  const where = () => run(`(() => { const c = document.activeElement?.closest('.lp-cell'); if (!c) return document.activeElement?.className.includes('cm-content') ? 'texto' : 'fora'; const r = c.closest('.lp-row'); return [...document.querySelectorAll('.lp-row')].indexOf(r) + ',' + [...r.querySelectorAll(':scope > .lp-cell')].indexOf(c) })()`)
  const isAt = async (name, wanted) => check(name, await soon(async () => (await where()) === wanted), await where())
  const shown = () => run(`[...document.querySelectorAll('.lp-row')].map((r) => [...r.querySelectorAll('.lp-cell-text')].map((c) => c.textContent).join('|')).join('\\n')`)
  const menu = async (row, column, label) => {
    await click(cell(row, column), { button: 'right' })
    await waitFor(`document.querySelector('.menu')`, 'menu da tabela')
    await click(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === ${q(label)})`)
  }

  await t.ready()
  await open('Tabela')
  await waitFor(`document.querySelectorAll('.lp-row').length === 3`, 'tabela')
  check('a tabela aparece formatada', (await shown()) === 'Nome|Ano|Nota\nAna|1990|forte e x|y\nRui|1985|site', q(await shown()))
  await enter(1, 0)
  check('clicar não mostra o código', !(await run(`document.querySelector('.cm-content').textContent`)).includes('---') && (await shown()) === 'Nome|Ano|Nota\nAna|1990|forte e x|y\nRui|1985|site', q(await shown()))
  await sleep(900)
  check('nem muda o arquivo', read() === original, q(read()))
  await write(' Maria')
  await changed('escrever numa célula muda só ela', '| Ana ', '| Ana Maria ')
  await keys('Backspace', 2)
  await changed('apagar também', 'Ana Maria', 'Ana Mar')
  await keys('Tab')
  await isAt('Tab vai para a próxima', '1,1')
  await write('5')
  await changed('e escreve no fim dela', '1990', '19905')
  await keys('Down')
  await isAt('a seta para baixo desce', '2,1')
  await keys('Up', 2)
  await isAt('e para cima sobe até o cabeçalho', '0,1')
  await keys('Return')
  await isAt('Enter vai para a de baixo', '1,1')
  await keys('Home')
  await keys('Left')
  await isAt('a seta para a esquerda passa de célula', '1,0')
  await keys('Tab', 1, ['shift'])
  await isAt('Shift+Tab volta', '0,2')

  // Formatação e barras dentro da célula
  await enter(1, 2)
  await write(' a|b')
  await changed('uma barra é escrita com escape', 'x\\|y', 'x\\|y a\\|b')
  await keys('Backspace', 4)
  text = text.replace('x\\|y a\\|b', 'x\\|y')
  await soon(() => read() === text)
  await keys('a', 1, ['control'])
  await keys('i', 1, ['control'])
  await soon(() => read() !== text)
  check('Ctrl+I formata a célula, com a barra', /\| \*+forte\*+ .*\* \|/.test(read()) && read().includes('x\\|y'), q(read()))
  check('sem mostrar os asteriscos', !(await shown()).includes('*'), await shown())
  await keys('z', 1, ['control'])
  check('desfazer dentro da célula', await soon(() => read() === text), q(read()))
  await keys('End', 1, ['control'])
  await keys('Return', 1, ['shift'])
  await write('z')
  await changed('Shift+Enter quebra a linha na célula', 'x\\|y', 'x\\|y<br>z')
  await keys('Backspace', 2)
  await changed('e apagar junta de novo', 'x\\|y<br>z', 'x\\|y')
  check('os links continuam links', await run(`document.querySelector('.lp-row [data-target="https://exemplo.com"]')?.textContent === 'site'`))

  // Linhas e colunas
  await enter(2, 2)
  await keys('Tab')
  await isAt('Tab na última cria uma linha', '3,0')
  await write('Novo')
  await changed('com o que se escreve', 'exemplo.com) |\n', 'exemplo.com) |\n| Novo |  |  |\n')
  // O menu é o mesmo do resto do app, então vale o teclado.
  await enter(1, 1)
  await click(cell(1, 1), { button: 'right' })
  await waitFor(`document.querySelector('.menu')`, 'menu da tabela')
  const marked = () => run(`document.activeElement.textContent`)
  check('o menu abre na primeira opção', (await marked()) === 'Inserir linha acima', await marked())
  await keys('Down')
  check('as setas andam no menu', await soon(async () => (await marked()) === 'Inserir linha abaixo'), await marked())
  await keys('Escape')
  check('Esc fecha o menu', await soon(() => run(`!document.querySelector('.menu')`)))
  await isAt('e o cursor volta para a célula', '1,1')
  await menu(1, 1, 'Inserir coluna à direita')
  await isAt('a coluna nova fica pronta para escrever', '1,2')
  await write('N')
  check('inserir coluna', await soon(() => read().includes('| Nome | Ano |  | Nota |') && read().includes('| Ana Mar | 19905 | N | **forte**')), q(read()))
  await menu(1, 2, 'Mover coluna para a esquerda')
  check('mover coluna', await soon(() => read().includes('| Ana Mar | N | 19905 |') && read().includes('| Nome |  | Ano |')), q(read()))
  await menu(1, 1, 'Apagar coluna')
  check('apagar coluna', await soon(() => read().includes('| Nome | Ano | Nota |') && read().includes('| Ana Mar | 19905 | **forte**')), q(read()))
  text = read()
  await menu(3, 0, 'Mover linha para cima')
  check('mover linha', await soon(() => /Novo.*\n\| Rui/.test(read())), q(read()))
  await menu(2, 0, 'Apagar linha')
  check('apagar linha', await soon(() => !read().includes('Novo') && read().includes('Rui')), q(read()))
  await click(`document.querySelector('.lp-add-row')`)
  await isAt('o + de baixo cria uma linha', '3,0')
  await menu(3, 0, 'Apagar linha')
  text = read()

  // Entrar e sair
  await enter(2, 1)
  await keys('Escape')
  await isAt('Esc volta ao texto', 'texto')
  await write('perto')
  check('escrever logo abaixo não entra na tabela', await soon(() => /exemplo\.com\) \|\n\nperto/.test(read())), q(read()))
  await keys('Home')
  await keys('Backspace')
  await sleep(700)
  check('e apagar não junta o texto a ela', /exemplo\.com\) \|\n\nperto/.test(read()), q(read()))
  await keys('Up', 2)
  await isAt('a seta para cima entra na última linha', '2,0')
  await enter(0, 0)
  await keys('Up')
  await isAt('e sai pelo alto', 'texto')
  await write('acima')
  check('escrever logo acima não desfaz a tabela', (await soon(() => /acima\n\n\| Nome/.test(read()))) && (await run(`document.querySelectorAll('.lp-row').length`)) === 3, q(read()))

  // Escrever a tabela à mão
  await open('Manual')
  await run(`document.querySelector('.cm-content').focus()`)
  for (const line of ['| a | b |', '| --- | --- |', '| 1 | 2 |']) {
    for (const letter of line) await write(letter)
    await keys('Return')
  }
  await keys('Return')
  await write('fim')
  check('digitar o Markdown de uma tabela funciona', await soon(() => /^\| a \| b \|\n\| --- \| --- \|\n\| 1 \| 2 \|\n\n+fim$/.test(read('Manual.md'))), q(read('Manual.md')))
  check('e ela vira tabela ao sair', (await soon(async () => (await shown()) === 'a|b\n1|2')), await shown())
  await menu(0, 0, 'Apagar tabela')
  check('apagar a tabela', await soon(() => !read('Manual.md').includes('|') && read('Manual.md').endsWith('fim')), q(read('Manual.md')))
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(error.stack)
  process.exit(1)
})
