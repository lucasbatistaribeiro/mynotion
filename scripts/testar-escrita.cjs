// Escrever sem ver o Markdown: marcas escondidas, barra de formatar e links. Iniciado por testar.mjs.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const file = join(process.env.MYNOTION_COFRE, 'Texto.md')
const read = () => readFileSync(file, 'utf8')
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
  const fileIs = async (name, wanted) => check(name, await soon(() => read() === wanted), q(read()))
  const write = async (text) => {
    await t.page.insertText(text)
    await sleep(40)
  }
  const keys = async (name, count = 1, modifiers = []) => {
    for (let n = 0; n < count; n++) {
      key(name, modifiers)
      await sleep(25)
    }
  }
  const lines = () => run(`[...document.querySelectorAll('.cm-line')].map((l) => l.textContent)`)
  const linesAre = async (name, wanted) => check(name, await soon(async () => q(await lines()) === q(wanted)), q(await lines()))
  /** Põe o cursor antes da letra n de um texto que aparece na página, com um clique, ou escolhe o trecho arrastando. */
  const place = (text, n) =>
    run(`(() => { const w = document.createTreeWalker(document.querySelector('.cm-content'), 4); for (let e; (e = w.nextNode()); ) { const i = e.data.indexOf(${q(text)}); if (i < 0) continue; const r = document.createRange(); const at = i + ${n}; const last = at >= e.length; r.setStart(e, last ? at - 1 : at); r.setEnd(e, last ? at : at + 1); const b = r.getBoundingClientRect(); return { x: Math.round(last ? b.right : b.left), y: Math.round(b.y + b.height / 2) } } return null })()`)
  const mouse = (type, at, more = {}) => t.page.sendInputEvent({ type, ...at, button: 'left', clickCount: 1, ...more })
  const clickAt = async (text, n) => {
    const at = await place(text, n)
    if (!at) throw new Error(`Não achei ${text}`)
    mouse('mouseDown', at)
    mouse('mouseUp', at)
    await sleep(80)
  }
  const select = async (text, from = 0, to = text.length) => {
    const [a, b] = [await place(text, from), await place(text, to)]
    mouse('mouseDown', a)
    mouse('mouseMove', { x: Math.round((a.x + b.x) / 2), y: b.y }, { modifiers: ['leftButtonDown'] })
    mouse('mouseMove', b, { modifiers: ['leftButtonDown'] })
    mouse('mouseUp', b)
    await sleep(120)
  }
  /** Troca a nota inteira. */
  const reset = async (text) => {
    await run(`document.querySelector('.cm-content').focus()`)
    await keys('a', 1, ['control'])
    await keys('Delete')
    // Os primeiros tiram a marca da linha que sobrou.
    await keys('Backspace', 3)
    // Uma colagem de fora: nenhum formato já está escolhido.
    await run(`(() => { const d = new DataTransfer(); d.setData('text/plain', ${q(text)}); document.querySelector('.cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) })()`)
    if (!(await soon(() => read() === text))) throw new Error(`Não consegui escrever a nota: ${q(read())}`)
  }
  const press = async (selector) => {
    // O que flutua sobre o texto nasce fora da tela.
    await waitFor(`document.querySelector(${q(selector)})?.getBoundingClientRect().y > 0`, selector)
    const at = await run(`(() => { const r = document.querySelector(${q(selector)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
    mouse('mouseMove', at)
    mouse('mouseDown', at)
    mouse('mouseUp', at)
    await sleep(80)
  }

  await t.ready()
  await open('Texto')
  const original = read()
  await linesAre('nenhuma marca aparece', ['Título', 'O Charles Eames foi um designer. Veja o site dele e a memória.', '•\u00a0item'.replace('\u00a0', ' '), ' tarefa', 'citação', ''])
  for (const [text, n] of [['Charles', 3], ['designer', 2], ['Título', 2], ['item', 1], ['tarefa', 2], ['citação', 3]]) await clickAt(text, n)
  await linesAre('nem depois de clicar em cada linha', ['Título', 'O Charles Eames foi um designer. Veja o site dele e a memória.', '• item', ' tarefa', 'citação', ''])
  await sleep(900)
  check('clicar não muda o arquivo', read() === original, q(read()))

  // Escrever em volta e dentro de um negrito
  await reset('um **dois** fim')
  await clickAt('dois', 2)
  await write('X')
  await fileIs('escrever dentro do negrito', 'um **doXis** fim')
  await keys('Backspace', 3)
  await fileIs('apagar dentro dele', 'um **is** fim')
  await keys('Delete', 2)
  await fileIs('apagar tudo tira as marcas junto', 'um  fim')
  await reset('a **bc** d')
  await clickAt('a ', 0)
  await keys('Right', 5)
  await write('X')
  await fileIs('cada seta anda uma letra que se vê', 'a **bc** Xd')
  await keys('Backspace', 3)
  await fileIs('apagar depois do negrito tira a última letra dele', 'a **b**d')
  await reset('um dois fim')
  await clickAt('um dois fim', 5)
  await keys('b', 1, ['control'])
  check('Ctrl+B põe a palavra em negrito', await soon(() => read() === 'um **dois** fim'), q(read()))
  await keys('b', 1, ['control'])
  await fileIs('e de novo tira', 'um dois fim')
  await reset('fim')
  await keys('End')
  await write(' ')
  await keys('b', 1, ['control'])
  for (const letter of 'ab cd') await write(letter)
  await fileIs('Ctrl+B sem seleção vale para o que vem', 'fim **ab cd**')
  await keys('Return')
  await write('x')
  check('Enter no fim do negrito deixa as marcas em ordem', await soon(() => read() === 'fim **ab cd**\nx'), q(read()))
  await reset('')
  for (const letter of 'a **b** c') await write(letter)
  await fileIs('digitar o Markdown continua funcionando', 'a **b** c')
  await linesAre('e as marcas somem ao fechar', ['a b c'])

  // Barra do texto escolhido
  await reset('um dois tres fim')
  await select('um dois tres fim', 3, 12)
  check('escolher um texto mostra a barra', await soon(() => run(`!!document.querySelector('.format-bar')`)))
  await press('.format-bar [aria-label="Negrito"]')
  await fileIs('Negrito pela barra', 'um **dois tres** fim')
  check('o botão fica marcado', await soon(() => run(`document.querySelector('.format-bar [aria-label="Negrito"]')?.getAttribute('aria-pressed') === 'true'`)))
  await press('.format-bar [aria-label="Itálico"]')
  await fileIs('com itálico junto', 'um ***dois tres*** fim')
  await press('.format-bar [aria-label="Negrito"]')
  await press('.format-bar [aria-label="Itálico"]')
  await fileIs('e os dois saem', 'um dois tres fim')

  // Links
  await press('.format-bar [aria-label="Link"]')
  await waitFor(`document.activeElement?.closest('.link-form')`, 'janela do link')
  await write('exemplo.com/uma-pagina')
  await keys('Return')
  await fileIs('criar um link pela barra', 'um [dois tres](https://exemplo.com/uma-pagina) fim')
  await linesAre('só o texto do link aparece', ['um dois tres fim'])
  const at = await place('dois tres', 3)
  mouse('mouseMove', { x: at.x + 40, y: at.y + 90 })
  mouse('mouseMove', at)
  check('com o mouse em cima, o endereço aparece', await soon(async () => (await t.text('.link-bar span')) === 'https://exemplo.com/uma-pagina'))
  await press('.link-bar button:nth-of-type(2)')
  await waitFor(`document.activeElement?.closest('.link-form')`, 'editar o link')
  await run(`document.querySelector('.link-form input').select(); document.querySelector('.link-form input').focus()`)
  await write('quatro')
  await keys('Return')
  await fileIs('mudar o texto do link', 'um [quatro](https://exemplo.com/uma-pagina) fim')
  await keys('Home')
  await keys('Right', 9)
  await keys('Backspace')
  await fileIs('apagar dentro do link mantém o endereço', 'um [quatr](https://exemplo.com/uma-pagina) fim')
  await keys('k', 1, ['control'])
  await waitFor(`document.activeElement?.closest('.link-form')`, 'Ctrl+K')
  await run(`document.querySelector('.link-form button').click()`)
  await fileIs('remover o link deixa o texto', 'um quatr fim')
  await reset('ver [[Texto]] fim')
  await keys('End')
  await keys('Backspace', 5)
  await fileIs('um link de página é apagado inteiro', 'ver ')

  // Linhas com marca
  await reset('texto\n\n## Um título\n- item\n- [ ] tarefa')
  await clickAt('Um título', 0)
  await keys('Backspace')
  await fileIs('apagar no começo do título o torna texto', 'texto\n\nUm título\n- item\n- [ ] tarefa')
  await clickAt('tarefa', 0)
  await keys('Home')
  await write('A')
  await fileIs('Home fica depois da caixa', 'texto\n\nUm título\n- item\n- [ ] Atarefa')
  await keys('Home')
  await keys('Backspace')
  await fileIs('apagar no começo da tarefa a torna texto', 'texto\n\nUm título\n- item\nAtarefa')
  await reset('- [ ] tarefa')
  await run(`document.querySelector('.lp-checkbox').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`)
  await fileIs('a caixa é marcada com um clique', '- [x] tarefa')
  await reset('um')
  await keys('End')
  await keys('Return', 2)
  for (const letter of '- [ ] ') await write(letter)
  await linesAre('digitar - [ ] vira uma caixa', ['um', '', ' '])

  await reset(original)
  await fileIs('a nota volta ao que era', original)
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(error.stack)
  process.exit(1)
})
