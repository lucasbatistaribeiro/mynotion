// Abrir imagens numa aba. Iniciado por testar.mjs.
const { existsSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { testCanvas, vault, read, q, check, soon, sleep } = require('./canvas-driver.cjs')

testCanvas(async ({ t, run, key, waitFor, tap, doubleTap, boxOf, drag, frame, page }) => {
  const row = (title) => waitFor(`(() => { const r = [...document.querySelectorAll('.row')].find((r) => r.title === ${q(title)}); r?.click(); return !!r })()`, title)
  const image = () => run(`(() => { const i = document.querySelector('.image-box img'); if (!i?.naturalWidth || i.style.visibility) return null; const r = i.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()`)
  const ready = async (what) => {
    await waitFor(`document.querySelector('.image-box img')?.style.width`, what)
    await frame()
  }
  const percent = () => run(`document.querySelector('.image-bar .zoom').textContent`)
  const percentIs = (wanted) => soon(async () => (await percent()) === wanted)
  const middle = async () => {
    const { x, y, width, height } = await boxOf(`document.querySelector('.image-box')`)
    return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) }
  }
  const tabs = () => run(`document.querySelectorAll('[role=tab]').length`)
  const notice = () => run(`document.querySelector('.notice')?.textContent ?? ''`)

  await row('Larga.svg')
  await ready('imagem na tela')
  check('um clique abre a imagem, sem aviso', (await run(`document.querySelector('header .title').textContent`)) === 'Larga.svg' && !(await notice()), await notice())
  const box = await boxOf(`document.querySelector('.image-box')`)
  const whole = await image()
  check('ela aparece inteira', whole.width <= box.width && whole.height <= box.height && Math.abs(whole.width / whole.height - 2) < 0.02, JSON.stringify({ whole, box }))
  check('e no meio', Math.abs(whole.x + whole.width / 2 - (box.x + box.width / 2)) < 2 && Math.abs(whole.y + whole.height / 2 - (box.y + box.height / 2)) < 2, JSON.stringify({ whole, box }))

  // Zoom
  const fitted = await percent()
  await t.press('Voltar a 100%')
  check('100% mostra o tamanho real', (await percentIs('100%')) && Math.round((await image()).width) === 2400, JSON.stringify(await image()))
  await t.press('Ver inteira')
  check('e dá para ver inteira de novo', await percentIs(fitted), await percent())
  const spot = { x: Math.round(whole.x + whole.width * 0.25), y: Math.round(whole.y + whole.height * 0.25) }
  const across = async () => {
    const { x, width } = await image()
    return (spot.x - x) / width
  }
  await doubleTap(spot)
  check('o duplo clique aproxima no ponto clicado', (await percentIs('100%')) && Math.abs((await across()) - 0.25) < 0.01, String(await across()))
  page.sendInputEvent({ type: 'mouseWheel', ...spot, deltaX: 0, deltaY: 100, modifiers: ['control'], canScroll: true })
  check('Ctrl e rolar mudam o zoom em volta do mouse', (await soon(async () => (await percent()) !== '100%')) && Math.abs((await across()) - 0.25) < 0.01, `${await percent()} ${await across()}`)
  await t.press('Voltar a 100%')
  await percentIs('100%')
  const before = await image()
  const from = await middle()
  await drag(from, { x: from.x - 120, y: from.y - 60 })
  const after = await image()
  check('arrastar move a imagem', Math.abs(before.x - after.x - 120) < 3 && Math.abs(before.y - after.y - 60) < 3, JSON.stringify({ before, after }))
  key('0')
  check('0 volta a mostrar inteira', await percentIs(fitted), await percent())
  key('+')
  check('+ aproxima', await soon(async () => parseInt(await percent()) > parseInt(fitted)), await percent())

  // Outras imagens
  await row('Ponto.png')
  await waitFor(`document.querySelector('.image-box img')?.src.includes('Ponto.png') && document.querySelector('.image-box img').style.width`, 'Ponto.png')
  check('uma imagem pequena não é esticada', (await percentIs('100%')) && (await image()).width === 1, JSON.stringify(await image()))
  await row('Estragada.png')
  check('uma imagem com defeito é avisada', await soon(() => run(`document.querySelector('.empty')?.textContent.includes('Não deu para mostrar Estragada.png')`)))

  // Mudança de fora
  await row('Larga.svg')
  await ready('de volta')
  writeFileSync(join(vault, 'Larga.svg'), read('Larga.svg').replace('width="2400"', 'width="1200"'))
  check('se o arquivo muda, a imagem nova aparece', await soon(async () => { const i = await image(); return i && Math.abs(i.width / i.height - 1) < 0.02 }), JSON.stringify(await image()))

  // Renomear
  key('F2')
  await waitFor(`document.activeElement?.closest('.name-input')`, 'campo do nome')
  check('ao renomear, a extensão fica fora da seleção', await run(`document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd) === 'Larga'`))
  await t.fill('Foto larga.svg')
  check('a imagem continua na tela com o nome novo', (await soon(() => existsSync(join(vault, 'Foto larga.svg')))) && (await soon(() => run(`document.querySelector('.image-box img')?.src.includes('Foto%20larga.svg') && document.querySelector('.image-box img').naturalWidth === 1200`))))

  // Outros caminhos até ela
  await row('Nota.md')
  await waitFor(`document.querySelector('[data-target="Ponto.png"]')`, 'link')
  await run(`document.querySelector('[data-target="Ponto.png"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  check('um link abre a imagem', await soon(() => run(`document.querySelector('.image-box img')?.src.includes('Ponto.png')`)))
  await row('Quadro.canvas')
  await waitFor(`document.querySelector('.card-image')`, 'imagem no canvas')
  await sleep(300)
  const count = await tabs()
  const card = await boxOf(`document.querySelector('.card-image')`)
  await doubleTap({ x: Math.round(card.x + card.width / 2), y: Math.round(card.y + card.height / 2) })
  check('o duplo clique no canvas abre em outra aba', (await soon(async () => (await tabs()) === count + 1)) && (await soon(() => run(`!!document.querySelector('.image-box img')`))), String(await tabs()))
  key('o', ['control'])
  await waitFor(`document.querySelector('.picker')`, 'busca pelo nome')
  await t.fill('foto larga', false)
  await waitFor(`document.querySelector('.picker [aria-selected=true]')?.textContent.startsWith('Foto larga.svg')`, 'resultado')
  key('Return')
  check('a busca pelo nome também', await soon(() => run(`document.querySelector('.image-box img')?.src.includes('Foto%20larga.svg')`)))
  check('ver não muda nada no cofre', read('Estragada.png') === 'não é imagem' && read('Quadro.canvas') === read('Quadro copia.txt'))
})
