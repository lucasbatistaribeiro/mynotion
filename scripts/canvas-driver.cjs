/** O que os testes de canvas têm em comum: mouse, cartões e leitura do arquivo. */
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTION_COFRE
const read = (name) => readFileSync(join(vault, name), 'utf8')
const board = (name) => JSON.parse(read(name))
const q = JSON.stringify
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : ` ${typeof detail === 'string' ? detail : q(detail)}`}`)
}
const soon = (test) => until(test, 'conferir', 5_000).catch(() => false)

let shown = () => ''
async function main(test) {
  const t = await start()
  // Se o teste parar no meio, mostra o que estava na tela.
  shown = () => t.run(`document.activeElement.className + ' | ' + document.querySelector('.notice')?.textContent + ' | ' + document.querySelector('.content').innerText`)
  const { run, key, type, waitFor, click, page } = t
  const frame = () => run('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  const mouse = (kind, { x, y }, { button = 'left', count = 1, modifiers = [] } = {}) =>
    page.sendInputEvent({ type: kind, x: Math.round(x), y: Math.round(y), button, clickCount: count, modifiers })
  const down = (at, options) => mouse('mouseDown', at, options)
  const up = (at, options) => mouse('mouseUp', at, options)
  const tap = async (at, options) => {
    mouse('mouseMove', at)
    await frame()
    down(at, options)
    up(at, options)
    await frame()
  }
  const doubleTap = async (at) => {
    await tap(at)
    down(at, { count: 2 })
    up(at, { count: 2 })
    await frame()
  }
  const drag = async (from, to) => {
    mouse('mouseMove', from)
    await frame()
    down(from)
    for (let i = 1; i <= 8; i++) {
      mouse('mouseMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }, { modifiers: ['leftButtonDown'] })
      await frame()
    }
    up(to)
    await frame()
  }
  const boxOf = async (code) => {
    const box = await run(`(() => { const r = (${code})?.getBoundingClientRect(); return r && { x: r.x, y: r.y, width: r.width, height: r.height } })()`)
    if (!box) throw new Error(`Não está na tela: ${code}`)
    return box
  }
  const node = (id) => `document.querySelector('.react-flow__node[data-id="${id}"]')`
  /** Um ponto do cartão, de 0 a 1 em cada direção. */
  const at = async (id, fx = 0.5, fy = 0.5) => {
    const { x, y, width, height } = await boxOf(node(id))
    return { x: x + width * fx, y: y + height * fy }
  }
  const handle = async (id, side) => {
    const { x, y, width, height } = await boxOf(`${node(id)}.querySelector('.react-flow__handle[data-handleid="${side}"]')`)
    return { x: x + width / 2, y: y + height / 2 }
  }
  const canvas = async (name) => {
    await waitFor(
      `(() => { const row = [...document.querySelectorAll('.row')].find((r) => r.title === ${q(`${name}.canvas`)}); row?.click(); return !!row })()`,
      name
    )
    await waitFor(`document.querySelector('header .title')?.textContent === ${q(name)} && document.querySelector('.react-flow__viewport')`, `abrir ${name}`)
    await sleep(500)
  }
  const menu = async (point, label) => {
    await tap(point, { button: 'right' })
    await waitFor(`document.querySelector('.menu')`, 'menu')
    if (label) await run(`[...document.querySelectorAll('.menu button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === ${q(label)}).click()`)
    await frame()
  }
  const undo = () => key('z', ['control'])
  const file = (name, test) => soon(() => test(board(name)))
  const find = (data, id) => data.nodes.find((n) => n.id === id)
  const editing = (yes = true) => waitFor(`${yes ? '' : '!'}document.querySelector('.card-editor .cm-content')`, yes ? 'editor no cartão' : 'editor fechado')
  const view = () => run(`document.querySelector('.react-flow__viewport').style.transform`)
  await t.ready()
  // Isto vale só para as páginas: os cartões continuam com a capa.
  await t.hideCovers()
  await test({ t, run, key, type, waitFor, click, page, frame, mouse, down, up, tap, doubleTap, drag, boxOf, node, at, handle, canvas, menu, undo, file, find, editing, view })
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  t.app.on('will-quit', () => t.app.exit(failed ? 1 : 0))
  t.win.close()
}

/** Abre o app no cofre do teste, roda os passos e confere se nada deu erro. */
const testCanvas = (test) => main(test).catch(async (error) => {
  console.log(error.stack, `\n${await shown()}`)
  process.exit(1)
})

module.exports = { testCanvas, vault, read, board, q, check, soon, sleep }
