const { existsSync, readFileSync, readdirSync, writeFileSync } = require('node:fs')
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
async function main() {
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
  await t.ready()

  // Criar e escrever
  await canvas('Novo')
  const pane = await boxOf(`document.querySelector('.react-flow__pane')`)
  const spot = { x: pane.x + pane.width * 0.3, y: pane.y + pane.height * 0.35 }
  await doubleTap(spot)
  await editing()
  await type('ideia ')
  check('grava enquanto se escreve', await file('Novo.canvas', (d) => d.nodes[0]?.text === 'ideia '), read('Novo.canvas'))
  await type('[[Outra')
  await waitFor(`document.querySelector('.cm-tooltip-autocomplete li')`, 'sugestões no cartão')
  await sleep(200)
  key('Return')
  await waitFor(`!document.querySelector('.cm-tooltip-autocomplete')`, 'aceitar sugestão')
  key('Escape')
  await editing(false)
  const firstText = 'ideia [[Outra nota]]'
  check('dois cliques criam um cartão, com sugestões de links', await file('Novo.canvas', (d) => d.nodes[0]?.text === firstText), read('Novo.canvas'))
  const [first] = board('Novo.canvas').nodes
  check('o texto aparece formatado', (await t.text('.card-body')).trim() === 'ideia Outra nota', await t.text('.card-body'))

  undo()
  check('desfazer tira o texto', await file('Novo.canvas', (d) => d.nodes[0]?.text === ''), read('Novo.canvas'))
  undo()
  check('desfazer de novo tira o cartão', await file('Novo.canvas', (d) => d.nodes.length === 0), read('Novo.canvas'))
  key('y', ['control'])
  key('y', ['control'])
  check('refazer traz os dois', await file('Novo.canvas', (d) => q(d.nodes) === q([first])), read('Novo.canvas'))

  // Setas
  await drag(await handle(first.id, 'right'), { x: pane.x + pane.width * 0.7, y: spot.y })
  await editing()
  await type('ligado')
  key('Escape')
  await editing(false)
  check(
    'soltar a seta no vazio cria um cartão ligado',
    await file('Novo.canvas', ({ nodes, edges }) => nodes[1]?.text === 'ligado' && edges[0]?.fromNode === first.id && edges[0].fromSide === 'right' && edges[0].toNode === nodes[1].id && edges[0].toSide === 'left'),
    read('Novo.canvas')
  )
  const second = board('Novo.canvas').nodes[1]
  await drag(await handle(second.id, 'bottom'), await at(first.id, 0.5, 0.8))
  check('soltar num cartão liga ao lado mais perto', await file('Novo.canvas', ({ edges }) => edges.length === 2 && edges[1].fromSide === 'bottom' && edges[1].toNode === first.id && edges[1].toSide === 'bottom'), read('Novo.canvas'))
  await drag(await handle(first.id, 'top'), await at(first.id))
  await sleep(200)
  check('um cartão não se liga a ele mesmo', board('Novo.canvas').edges.length === 2)
  undo()
  check('desfazer tira só a seta', await file('Novo.canvas', (d) => d.edges.length === 1 && d.nodes.length === 2))
  await run(`[...document.querySelectorAll('.row')].find((r) => r.title === 'Outra nota.md').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`)
  await waitFor(`document.querySelector('.editor .cm-content') && !document.querySelector('.board')`, 'outra nota')
  key('Tab', ['control', 'shift'])
  await waitFor(`document.querySelector('.board')`, 'voltar ao canvas')
  await sleep(300)
  await tap({ x: spot.x, y: pane.y + pane.height * 0.9 })
  undo()
  check('o histórico continua ao voltar para o canvas', await file('Novo.canvas', (d) => d.nodes[1]?.text === ''), read('Novo.canvas'))

  // Grupos, tamanho e campos mantidos
  await canvas('Mapa')
  const original = board('Mapa.canvas')
  const grip = await at('g', 0.5, 0.8)
  await drag(grip, { x: grip.x - 60, y: grip.y + 40 })
  check(
    'mover um grupo leva só o que está dentro',
    await file('Mapa.canvas', (d) => {
      const [g, inner, outer] = [find(d, 'g'), find(d, 'dentro'), find(d, 'fora')]
      return g.x < 0 && g.y > 0 && inner.x - g.x === 40 && inner.y - g.y === 40 && outer.x === 400 && outer.y === 40
    }),
    read('Mapa.canvas')
  )
  check('campos desconhecidos continuam', find(board('Mapa.canvas'), 'g').extra === 1 && find(board('Mapa.canvas'), 'fora').novo && board('Mapa.canvas').edges[0].guardado === 1)
  undo()
  check('desfazer devolve o grupo e o conteúdo', await file('Mapa.canvas', (d) => q(d) === q(original)), read('Mapa.canvas'))

  await tap(await at('fora'))
  const corner = await boxOf(`${node('fora')}.querySelector('.react-flow__resize-control.handle.bottom.right')`)
  await drag({ x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 }, { x: corner.x + 60, y: corner.y + 30 })
  check('mudar o tamanho', await file('Mapa.canvas', (d) => find(d, 'fora').width > 230 && find(d, 'fora').height > 110 && find(d, 'fora').x === 400), read('Mapa.canvas'))
  undo()
  await file('Mapa.canvas', (d) => q(d) === q(original))

  key('Right')
  key('Right')
  check('as setas do teclado movem', await file('Mapa.canvas', (d) => find(d, 'fora').x === 420), read('Mapa.canvas'))
  undo()
  check('passos seguidos são desfeitos juntos', await file('Mapa.canvas', (d) => q(d) === q(original)), read('Mapa.canvas'))

  const tip = await boxOf(`document.querySelector('.react-flow__edge[data-id="s"] .react-flow__edgeupdater-target')`)
  await drag({ x: tip.x + tip.width / 2, y: tip.y + 3 }, await handle('dentro', 'right'))
  check('arrastar a ponta religa a seta', await file('Mapa.canvas', ({ edges: [s, ...rest] }) => !rest.length && s.toNode === 'dentro' && s.toSide === 'right' && s.guardado === 1), read('Mapa.canvas'))
  undo()
  await file('Mapa.canvas', (d) => q(d) === q(original))

  // Mover o quadro
  const view = () => run(`document.querySelector('.react-flow__viewport').style.transform`)
  const empty = { x: pane.x + 40, y: pane.y + pane.height - 60 }
  const first0 = await view()
  page.sendInputEvent({ type: 'keyDown', keyCode: 'Space' })
  await frame()
  await drag(empty, { x: empty.x + 40, y: empty.y - 30 })
  page.sendInputEvent({ type: 'keyUp', keyCode: 'Space' })
  await frame()
  const spaced = await view()
  check('Espaço e arrastar movem o quadro', spaced !== first0, spaced)
  mouse('mouseMove', empty)
  down(empty, { button: 'middle' })
  for (let i = 1; i <= 5; i++) {
    mouse('mouseMove', { x: empty.x + i * 8, y: empty.y - i * 6 }, { button: 'middle', modifiers: ['middleButtonDown'] })
    await frame()
  }
  up({ x: empty.x + 40, y: empty.y - 30 }, { button: 'middle' })
  await frame()
  check('o botão do meio também', (await view()) !== spaced)
  key('1', ['shift'])
  await sleep(500)
  check('Shift+1 mostra tudo', (await view()) !== spaced && (await run(`document.querySelectorAll('.react-flow__node').length`)) === 4)
  check('mover o quadro não altera o arquivo', q(board('Mapa.canvas')) === q(original))

  // Menus
  await menu(await at('fora'), 'Verde')
  check('cor do cartão', await file('Mapa.canvas', (d) => find(d, 'fora').color === '4'))
  await menu(await at('fora'), 'Sem cor')
  check('tirar a cor tira o campo', await file('Mapa.canvas', (d) => q(d) === q(original)), read('Mapa.canvas'))
  const line = await boxOf(`document.querySelector('.react-flow__edge[data-id="s"] .react-flow__edge-path')`)
  const middle = { x: line.x + line.width / 2, y: line.y + line.height / 2 }
  await menu(middle, 'Ponta nos dois lados')
  check('direção da seta', await file('Mapa.canvas', (d) => d.edges[0].fromEnd === 'arrow' && !('toEnd' in d.edges[0])), read('Mapa.canvas'))
  await menu(middle, 'Escrever texto')
  await waitFor(`document.activeElement?.className.includes('label-input')`, 'campo da seta')
  await type('leva a')
  key('Return')
  check('texto da seta', (await file('Mapa.canvas', (d) => d.edges[0].label === 'leva a')) && (await t.text('.edge-label')) === 'leva a', read('Mapa.canvas'))

  await doubleTap(await boxOf(`document.querySelector('.group > span')`).then(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 })))
  await waitFor(`document.activeElement?.className.includes('label-input')`, 'nome do grupo')
  await type('Lar')
  await tap({ x: pane.x + 30, y: pane.y + pane.height - 60 })
  check('clicar fora grava o nome do grupo', await file('Mapa.canvas', (d) => find(d, 'g').label === 'Lar'), read('Mapa.canvas'))

  // Vários de uma vez
  await tap(await at('fora'))
  page.sendInputEvent({ type: 'keyDown', keyCode: 'Shift', modifiers: ['shift'] })
  await tap(await at('baixo'), { modifiers: ['shift'] })
  page.sendInputEvent({ type: 'keyUp', keyCode: 'Shift' })
  await waitFor(`document.querySelectorAll('.react-flow__node.selected').length === 2`, 'dois escolhidos')
  key('Right')
  await file('Mapa.canvas', (d) => find(d, 'baixo').x === 410)
  await tap({ x: pane.x + 30, y: pane.y + pane.height - 60 })
  await tap(await at('baixo'))
  key('Right')
  await file('Mapa.canvas', (d) => find(d, 'baixo').x === 420)
  const b = await at('baixo', 1, 1)
  const f = await at('fora', 0, 0)
  await drag({ x: b.x + 30, y: b.y + 30 }, { x: f.x + 20, y: f.y + 20 })
  check('arrastar no vazio escolhe os cartões', (await run(`[...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.dataset.id).sort().join()`)) === 'baixo,fora')
  await menu(await at('baixo', 0.4, 0.4), 'Alinhar à esquerda')
  check('alinhar', await file('Mapa.canvas', (d) => find(d, 'baixo').x === 410 && find(d, 'fora').x === 410), read('Mapa.canvas'))
  key('g', ['control'])
  await waitFor(`document.activeElement?.className.includes('label-input')`, 'nome do grupo novo')
  await type('Par')
  key('Return')
  check('agrupar', await file('Mapa.canvas', (d) => { const g = d.nodes.find((n) => n.label === 'Par'); return g?.x === 390 && g.y === 20 && g.width === 240 && g.height === 320 }), read('Mapa.canvas'))

  // Copiar, colar e remover
  const clip = (kind, fill = '') =>
    run(`(() => { ${kind === 'paste' ? '' : 'window.teste = new DataTransfer();'} const data = window.teste; ${fill}
      document.body.dispatchEvent(new ClipboardEvent(${q(kind)}, { clipboardData: data, bubbles: true, cancelable: true })) })()`)
  const count = board('Mapa.canvas').nodes.length
  await clip('copy')
  await run(`window.copiado = window.teste.getData('application/x-mynotion-canvas')`)
  await clip('paste')
  check(
    'copiar um grupo leva cartões e setas, com ids novos',
    await file('Mapa.canvas', (d) => d.nodes.length === count + 3 && d.edges.length === 2 && new Set([...d.nodes, ...d.edges].map((i) => i.id)).size === d.nodes.length + d.edges.length && d.edges[1].label === 'leva a'),
    read('Mapa.canvas')
  )
  key('Delete')
  check('Delete remove tudo o que está escolhido', await file('Mapa.canvas', (d) => d.nodes.length === count), read('Mapa.canvas'))
  await tap(await at('g', 0.5, 0.8))
  key('Delete')
  check('remover um grupo deixa os cartões', await file('Mapa.canvas', (d) => !find(d, 'g') && !!find(d, 'dentro')), read('Mapa.canvas'))
  await clip('paste', `window.teste = new DataTransfer(); window.teste.setData('text/plain', 'https://exemplo.com/a'); return document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: window.teste, bubbles: true, cancelable: true }));`)
  check('colar um endereço cria um cartão de link', await file('Mapa.canvas', (d) => d.nodes.at(-1).type === 'link' && d.nodes.at(-1).url === 'https://exemplo.com/a'), read('Mapa.canvas'))
  key('Delete')
  await file('Mapa.canvas', (d) => d.nodes.at(-1).type !== 'link')
  await tap(await at('fora', 0.2, 0.3))
  key('Delete')
  check('remover um cartão tira as setas dele', await file('Mapa.canvas', (d) => !find(d, 'fora') && !d.edges.some((e) => e.fromNode === 'fora')), read('Mapa.canvas'))

  // Propriedades e capa no cartão
  await canvas('Ficha')
  await waitFor(`document.querySelector('.card-props')`, 'propriedades no cartão')
  const rows = await run(`[...document.querySelectorAll('.card-props dl > div')].map((d) => d.querySelector('dt').textContent + '=' + (d.querySelector('input') ? d.querySelector('input').checked : [...d.querySelectorAll('dd span:not(:has(span))')].map((s) => s.textContent).join('+'))).join()`)
  check('o cartão mostra as propriedades', rows === 'nascimento=17/06/1907,viva=true,livro=Livro,vazia=Vazio,estilos=Um+Dois,tags=design', rows)
  check('a capa fica acima do nome', await soon(() => run(`(() => { const c = document.querySelector('.card-cover'), h = document.querySelector('.card-body h1'); return c?.naturalWidth === 1 && c.getBoundingClientRect().bottom <= h.getBoundingClientRect().top && h.textContent === 'Ficha' })()`)))
  check('o título igual ao nome não se repete', (await run(`document.querySelectorAll('.card-body h1').length`)) === 1 && (await t.text('.card-body')).includes('corpo'))
  check('o nome aparece acima do cartão', await run(`document.querySelector('.card-name').getBoundingClientRect().bottom <= document.querySelector('.card').getBoundingClientRect().top + 1`))
  writeFileSync(join(vault, 'Ficha.md'), '---\na: [\n---\ntexto simples\n')
  check('propriedades com erro não escondem o texto', await soon(() => run(`document.querySelector('.card-body').textContent.trim() === 'Fichatexto simples'`)), await t.text('.card-body'))

  // Cartões de nota
  await canvas('Notas')
  const before = read('Notas.canvas')
  await waitFor(`[...document.querySelectorAll('.card-body')].filter((b) => b.textContent.includes('conteúdo da nota')).length === 2`, 'conteúdo nos cartões')
  const tabCount = () => run(`document.querySelectorAll('.tab').length`)
  const tabsBefore = await tabCount()
  await doubleTap(await at('n', 0.3, 0.6))
  check('dois cliques abrem a nota em outra aba', await soon(async () => (await t.text('header .title')) === 'Nota' && (await tabCount()) === tabsBefore + 1 && (await run(`!document.querySelector('.board')`))))
  const backToBoard = async () => {
    key('Tab', ['control', 'shift'])
    await waitFor(`document.querySelector('.board') && document.querySelector('header .title')?.textContent === 'Notas'`, 'voltar ao canvas')
  }
  await backToBoard()
  await sleep(300)
  await doubleTap(await at('n2', 0.3, 0.6))
  check('de novo, vai para a aba que já está aberta', await soon(async () => (await t.text('header .title')) === 'Nota' && (await tabCount()) === tabsBefore + 1))
  await backToBoard()
  check('e o canvas continua na aba dele, sem editar', (await tabCount()) === tabsBefore + 1 && (await run(`!document.querySelector('.card-editor')`)))
  await sleep(300)
  await tap(await at('n', 0.3, 0.6))
  key('Return')
  check('Enter também', await soon(async () => (await t.text('header .title')) === 'Nota' && (await tabCount()) === tabsBefore + 1))
  await waitFor(`document.activeElement?.classList.contains('cm-content')`, 'foco na nota')
  key('End', ['control'])
  await type('fim')
  await backToBoard()
  check('os cartões mostram o que foi escrito na aba', await soon(() => run(`${node('n')}?.textContent.includes('fim') && ${node('n2')}?.textContent.includes('fim')`)))
  await sleep(300)
  await tap(await at('n', 0.3, 0.6), { button: 'right' })
  await waitFor(`document.querySelector('.menu')`, 'menu do cartão')
  check('o menu de uma nota não tem Editar', await run(`(() => { const all = [...document.querySelectorAll('.menu button')].map((b) => b.textContent); return all.includes('Abrir em outra aba') && !all.includes('Editar') })()`))
  key('Escape')
  await waitFor(`!document.querySelector('.menu')`, 'fechar menu')

  // Rolagem do cartão
  writeFileSync(join(vault, 'Pasta/Nota.md'), Array.from({ length: 60 }, (_, i) => `linha ${i}\n`).join('\n'))
  check('mudança de fora aparece no cartão', await soon(() => run(`${node('n')}.textContent.includes('linha 59')`)))
  await tap(await at('n', 0.3, 0.6))
  const bodyOf = `${node('n')}.querySelector('.card-body')`
  check('o cartão escolhido não mostra a barra de rolagem', await soon(() => run(`(() => { const b = ${bodyOf}; return !!b.closest('.nowheel') && b.scrollHeight > b.clientHeight && b.offsetWidth === b.clientWidth })()`)))
  const spotOf = await at('n', 0.3, 0.6)
  page.sendInputEvent({ type: 'mouseWheel', x: Math.round(spotOf.x), y: Math.round(spotOf.y), deltaX: 0, deltaY: -120, canScroll: true })
  check('mas rola com a roda do mouse', await soon(() => run(`${bodyOf}.scrollTop > 20`)))
  check('nada disso muda o canvas nem edita a nota', read('Notas.canvas') === before && (await run(`!document.querySelector('.card-editor')`)))
  key('Escape')

  // Configurações do canvas: editar páginas nos cartões
  const setOption = async (label, on) => {
    const editBox = `[...document.querySelectorAll('dialog .setting')].find((s) => s.textContent.includes('${label}'))?.querySelector('input')`
    await t.press('Configurações do canvas')
    await waitFor(editBox, 'configurações do canvas')
    const was = await run(`${editBox}.checked`)
    if (was !== on) await run(`${editBox}.click()`)
    await soon(() => run(`${editBox}.checked === ${on}`))
    await click('Fechar')
    await waitFor(`!document.querySelector('dialog')`, 'fechar configurações')
    return was
  }
  const setEditing = (on) => setOption('Editar páginas', on)
  const hasBar = () => run(`document.querySelector('footer').offsetHeight > 0`)
  await tap(await at('n', 0.3, 0.6))
  key('Right')
  await file('Notas.canvas', (d) => find(d, 'n').x !== 0)
  check('a edição começa desligada', (await setEditing(true)) === false)
  check('ligar fica guardado no canvas', await file('Notas.canvas', (d) => d.mynotion?.editNotes === true), read('Notas.canvas'))
  undo()
  check('desfazer não muda a configuração', await file('Notas.canvas', (d) => find(d, 'n').x === 0 && d.mynotion?.editNotes === true), read('Notas.canvas'))
  writeFileSync(join(vault, 'Pasta/Nota.md'), 'conteúdo da nota\n')
  await soon(() => run(`${bodyOf}.textContent.includes('conteúdo da nota')`))
  await tap(await at('n', 0.3, 0.6))
  key('Return')
  await editing()
  key('Home', ['control'])
  await type('NOVO ')
  check('ligada, Enter edita a nota no cartão', await soon(() => read('Pasta/Nota.md') === 'NOVO conteúdo da nota\n'), read('Pasta/Nota.md'))
  check('o outro cartão da mesma nota acompanha', await soon(() => run(`${node('n2')}.textContent.includes('NOVO conteúdo')`)))
  await tap(await at('n2', 0.5, 0.6))
  await editing(false)
  check('ao sair, o cartão mostra o texto novo', await soon(() => run(`${bodyOf}?.textContent.includes('NOVO conteúdo')`)))
  await menu(await at('n', 0.3, 0.6), 'Editar')
  await editing()
  writeFileSync(join(vault, 'Pasta/Nota.md'), 'de fora\n')
  check('sem edição pendente, o editor do cartão atualiza', await soon(async () => (await t.text('.card-editor .cm-content')).includes('de fora')))
  await type('x')
  writeFileSync(join(vault, 'Pasta/Nota.md'), 'outra de fora\n')
  check('conflito avisa e não grava por cima', (await soon(async () => (await t.text('.notice')).includes('mudou fora do app'))) && read('Pasta/Nota.md') === 'outra de fora\n', await t.text('.notice'))
  key('Escape')
  await editing(false)
  await doubleTap(await at('n', 0.3, 0.6))
  await click('Manter a minha versão')
  check('na aba, dá para ficar com o texto do cartão', await soon(() => /x/.test(read('Pasta/Nota.md')) && !read('Pasta/Nota.md').includes('outra')), read('Pasta/Nota.md'))
  check('mesmo ligada, dois cliques abrem a página', (await t.text('header .title')) === 'Nota')
  await canvas('Ficha')
  check('cada canvas tem a sua configuração', (await setEditing(false)) === false && !read('Ficha.canvas').includes('mynotion'), read('Ficha.canvas'))
  await canvas('Notas')
  check('ela continua ligada ao voltar', (await setEditing(false)) === true)
  check('desligar tira o campo do arquivo', await file('Notas.canvas', (d) => !('mynotion' in d)), read('Notas.canvas'))
  check('a barra de baixo começa desligada', !(await hasBar()) && (await setOption('Barra de status', true)) === false)
  check('ligar mostra a barra e fica guardado', (await soon(hasBar)) && (await file('Notas.canvas', (d) => d.mynotion?.statusBar === true && !('editNotes' in d.mynotion))), read('Notas.canvas'))
  await canvas('Ficha')
  check('a barra de um canvas não aparece no outro', await soon(async () => !(await hasBar())))
  await canvas('Notas')
  check('ela volta com o canvas dela', await soon(hasBar))
  await setOption('Barra de status', false)
  check('desligar esconde a barra e limpa o arquivo', (await soon(async () => !(await hasBar()))) && (await file('Notas.canvas', (d) => !('mynotion' in d))), read('Notas.canvas'))
  await tap(await at('n', 0.3, 0.6))
  key('Return')
  check('e Enter volta a abrir a página', await soon(async () => (await t.text('header .title')) === 'Nota'))
  check('numa página de texto, a barra sempre aparece', await soon(hasBar))
  await canvas('Notas')

  // Arquivo que não existe
  check('cartão sem arquivo avisa', (await run(`${node('sumiu')}.textContent`)).includes('Arquivo não encontrado'))
  await click('Escolher outro arquivo')
  await t.fill('Outra nota')
  check('e aceita outro', (await file('Notas.canvas', (d) => find(d, 'sumiu').file === 'Outra nota.md')) && (await soon(() => run(`${node('sumiu')}.textContent.includes('outra')`))), read('Notas.canvas'))
  await tap(await at('sumiu', 0.5, 0.6))
  key('Delete')
  check('remover do canvas não apaga o arquivo', (await file('Notas.canvas', (d) => !find(d, 'sumiu'))) && existsSync(join(vault, 'Outra nota.md')))

  // Arrastar da árvore e do computador
  const drop = (fill) =>
    run(`(() => { const data = new DataTransfer(); ${fill}; const target = document.querySelector('.react-flow__pane'); const r = target.getBoundingClientRect()
      target.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: r.x + 200, clientY: r.bottom - 120 })) })()`)
  await drop(`data.setData('application/x-mynotion-caminho', 'Outra nota.md')`)
  check('soltar uma nota da árvore cria um cartão', await file('Notas.canvas', (d) => d.nodes.at(-1).file === 'Outra nota.md'), read('Notas.canvas'))
  await drop(`data.items.add(new File([Uint8Array.from(atob(${q(readFileSync(join(vault, 'Ponto.png')).toString('base64'))}), (c) => c.charCodeAt(0))], 'figura.png', { type: 'image/png' }))`)
  check('soltar uma imagem guarda nos anexos', (await file('Notas.canvas', (d) => d.nodes.at(-1).file === 'Anexos/figura.png')) && existsSync(join(vault, 'Anexos/figura.png')), read('Notas.canvas'))
  await soon(() => run(`!!document.querySelector('.card-image')?.naturalWidth`))
  check('a imagem aparece', await run(`document.querySelector('.card-image')?.naturalWidth === 1`))
  await t.press('Página')
  await t.fill('Nota')
  check('escolher uma nota pela barra', await file('Notas.canvas', (d) => d.nodes.at(-1).file === 'Pasta/Nota.md' && d.nodes.length === 5), read('Notas.canvas'))

  // Texto que vira nota
  await canvas('Novo')
  const had = board('Novo.canvas').nodes.length
  await run(`(() => { const data = new DataTransfer(); data.setData('application/x-mynotion-canvas', window.copiado); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })) })()`)
  check('colar em outro canvas', await file('Novo.canvas', (d) => d.nodes.length === had + 3 && d.nodes.at(-1).text === 'texto baixo'), read('Novo.canvas'))
  undo()
  await file('Novo.canvas', (d) => d.nodes.length === had)
  key('1', ['shift'])
  await sleep(400)
  await menu(await at(first.id, 0.5, 0.7), 'Transformar em nota')
  const made = await file('Novo.canvas', (d) => find(d, first.id).type === 'file' && !('text' in find(d, first.id)))
  const path = find(board('Novo.canvas'), first.id).file
  check('transformar em nota', made && path === 'ideia Outra nota.md' && read(path) === firstText, `${path} ${readdirSync(vault)}`)

  // Mudança de fora no canvas
  writeFileSync(join(vault, 'Novo.canvas'), JSON.stringify({ nodes: [{ id: 'z', type: 'text', text: 'veio de fora', x: 0, y: 0, width: 200, height: 100 }], edges: [] }))
  check('mudança de fora aparece', await soon(() => run(`!!${node('z')}`)))
  check('e não pode ser desfeita por engano', await run(`document.querySelector('button[aria-label=Desfazer]').disabled`))

  // A barra de ferramentas
  const tool = () => run(`document.querySelector('.board').dataset.tool ?? null`)
  const isTool = (name) => soon(async () => ((await tool()) ?? undefined) === name)
  const nodesOf = () => board('Novo.canvas').nodes
  const wide = await boxOf(`document.querySelector('.react-flow__pane')`)
  const spotAt = (fx, fy) => ({ x: wide.x + wide.width * fx, y: wide.y + wide.height * fy })
  const pickMore = async (button, label) => {
    await t.press(button)
    await waitFor(`document.querySelector('.menu')`, 'menu da ferramenta')
    const above = await run(`document.querySelector('.menu').getBoundingClientRect().bottom <= document.querySelector('.tools').getBoundingClientRect().top`)
    await run(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent.startsWith(${q(label)})).click()`)
    await frame()
    return above
  }
  await waitFor(node('z'), 'cartão de fora')
  key('0', ['shift'])
  await tap(spotAt(0.05, 0.1))
  key('t')
  await isTool('text')
  await tap(spotAt(0.15, 0.2))
  await editing()
  key('Escape')
  await editing(false)
  check('um texto livre vazio some, sem deixar passo no histórico', (await file('Novo.canvas', (d) => d.nodes.length === 1)) && (await soon(() => run(`document.querySelector('button[aria-label=Desfazer]').disabled`))), read('Novo.canvas'))
  key('t')
  check('T escolhe a ferramenta de texto', await isTool('text'))
  await tap(spotAt(0.15, 0.2))
  await editing()
  await type('pela barra')
  check('um clique cria o texto, e solta a ferramenta', (await file('Novo.canvas', (d) => d.nodes.length === 2 && d.nodes[1].text === 'pela barra' && d.nodes[1].width < 120 && d.nodes[1].mynotion.look === 'free')) && (await isTool(undefined)), read('Novo.canvas'))
  key('Escape')
  await editing(false)
  const textId = nodesOf()[1].id
  // O tamanho final é acertado e gravado logo depois de sair do texto.
  await sleep(1500)
  const { height: low, width: narrow } = nodesOf()[1]
  // Em pontos do quadro, a caixa tem a largura das letras mais a margem.
  const slack = () => run(`(() => { const n = ${node(textId)}; const r = document.createRange(); r.selectNodeContents(n.querySelector('.card-body')); return n.offsetWidth - r.getBoundingClientRect().width / new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a })()`)
  check('a caixa tem a largura do texto', await soon(async () => { const s = await slack(); return s >= 10 && s < 24 }), await slack())
  check('o texto livre não tem fundo nem borda', await run(`(() => { const s = getComputedStyle(${node(textId)}.querySelector('.card')); return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.borderTopColor === 'rgba(0, 0, 0, 0)' })()`))
  await doubleTap(await at(textId, 0.2, 0.5))
  await editing()
  key('End', ['control'])
  for (let i = 0; i < 3; i++) {
    key('Return')
    await type('linha')
  }
  key('Escape')
  await editing(false)
  check('a altura acompanha o texto', await file('Novo.canvas', (d) => d.nodes[1].text.endsWith('linha\nlinha\nlinha') && d.nodes[1].height >= low + 50), `${low} ${read('Novo.canvas')}`)
  check('o texto cabe na altura', await run(`(() => { const n = ${node(textId)}; return n.querySelector('.card-body').offsetHeight <= n.offsetHeight + 4 })()`), await run(`${node(textId)}.querySelector('.card-body').offsetHeight + ' em ' + ${node(textId)}.offsetHeight`))
  undo()
  await file('Novo.canvas', (d) => d.nodes[1].text === 'pela barra' && d.nodes[1].height === low)
  // Fonte, tamanho e peso
  const setStyle = (label, value) =>
    waitFor(`(() => { const s = document.querySelector('.text-style [aria-label="${label}"]'); if (!s) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${q(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`, `${label}: ${value}`)
  const lettersOf = (selector) => run(`(() => { const s = getComputedStyle(${node(textId)}.querySelector('${selector}')); return [s.fontFamily.split(',')[0], s.fontSize, s.fontWeight].join(' ') })()`)
  await tap(await at('z', 0.5, 0.6))
  check('a barra de estilo não aparece num cartão comum', !(await run(`!!document.querySelector('.text-style')`)))
  await tap(await at(textId, 0.1, 0.5))
  await setStyle('Tamanho', '32')
  await setStyle('Peso', '700')
  await setStyle('Fonte', 'serifa')
  const styled = (d) => { const n = d.nodes[1]; return n.mynotion.size === 32 && n.mynotion.weight === 700 && n.mynotion.font === 'serifa' }
  check('fonte, tamanho e peso ficam guardados', await file('Novo.canvas', styled), read('Novo.canvas'))
  check('e valem na hora', (await lettersOf('.card-body')) === 'Georgia 32px 700', await lettersOf('.card-body'))
  check('a caixa cresce junto', await file('Novo.canvas', (d) => d.nodes[1].width > narrow * 1.8 && d.nodes[1].width < narrow * 4 && d.nodes[1].height > low && d.nodes[1].height < low * 3), read('Novo.canvas'))
  undo()
  undo()
  undo()
  check('cada mudança é desfeita num passo', await file('Novo.canvas', (d) => q(d.nodes[1].mynotion) === '{"look":"free"}' && d.nodes[1].width === narrow && d.nodes[1].height === low), read('Novo.canvas'))
  await doubleTap(await at(textId, 0.1, 0.5))
  await editing()
  await setStyle('Tamanho', '24')
  check('dá para mudar enquanto se escreve', (await soon(async () => (await lettersOf('.cm-content')).includes('24px'))) && (await run(`!!document.activeElement.closest('.card-editor')`)), await lettersOf('.cm-content'))
  key('End', ['control'])
  await type(' ok')
  key('Escape')
  await editing(false)
  check('e o texto continua sendo gravado', await file('Novo.canvas', (d) => d.nodes[1].text === 'pela barra ok' && d.nodes[1].mynotion.size === 24), read('Novo.canvas'))
  undo()
  undo()
  await file('Novo.canvas', (d) => d.nodes[1].text === 'pela barra' && d.nodes[1].width === narrow)
  await tap(await at('z', 0.5, 0.6))
  await tap(await at(textId, 0.3, 0.5))
  const side = await boxOf(`${node(textId)}.querySelector('.react-flow__resize-control.line.right')`)
  const edge = { x: side.x + side.width / 2, y: side.y + side.height * 0.25 }
  await drag(edge, { x: edge.x - (narrow - 55) * (await run(`new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a`)), y: edge.y })
  check('puxar a lateral fixa a largura, e o texto quebra linha', await file('Novo.canvas', (d) => d.nodes[1].mynotion.wrap === true && d.nodes[1].width < narrow - 5 && d.nodes[1].height > low + 10), read('Novo.canvas'))
  await menu(await at(textId, 0.3, 0.5), 'Ajustar a largura ao texto')
  check('dá para voltar à largura do texto', await file('Novo.canvas', (d) => !d.nodes[1].mynotion.wrap && d.nodes[1].width === narrow && d.nodes[1].height === low), read('Novo.canvas'))
  undo()
  undo()
  await file('Novo.canvas', (d) => !d.nodes[1].mynotion.wrap && d.nodes[1].width === narrow)
  await tap(spotAt(0.05, 0.1))
  key('t')
  await isTool('text')
  await tap(spotAt(0.15, 0.7))
  await editing()
  await setStyle('Tamanho', '48')
  key('Escape')
  await editing(false)
  check('vazio, some mesmo com o estilo mudado', await file('Novo.canvas', (d) => d.nodes.length === 2))
  key('s')
  await isTool('sticky')
  await tap(spotAt(0.5, 0.75))
  await editing()
  await type('lembrar')
  key('Escape')
  await editing(false)
  check('S cria um post-it amarelo e quadrado', await file('Novo.canvas', (d) => d.nodes.length === 3 && d.nodes[2].text === 'lembrar' && d.nodes[2].color === '3' && d.nodes[2].width === 200 && d.nodes[2].height === 200 && d.nodes[2].mynotion.look === 'sticky'), read('Novo.canvas'))
  const paper = () => run(`getComputedStyle(${node(nodesOf()[2].id)}.querySelector('.card')).backgroundColor`)
  const yellow = await paper()
  await menu(await at(nodesOf()[2].id, 0.5, 0.7), 'Verde')
  check('a cor do post-it muda pelo botão direito', (await file('Novo.canvas', (d) => d.nodes[2].color === '4')) && (await soon(async () => (await paper()) !== yellow)))
  undo()
  await file('Novo.canvas', (d) => d.nodes[2].color === '3')
  const noteId = nodesOf()[2].id
  await t.press('Cor')
  await waitFor(`document.querySelector('.menu .swatches')`, 'cores')
  check('o post-it tem doze cores', (await run(`document.querySelectorAll('.menu .swatches button').length`)) === 12)
  await run(`document.querySelector('.menu [aria-label="Rosa"]').click()`)
  check('a cor também muda pela barra', await file('Novo.canvas', (d) => d.nodes[2].color === '#ffbad9'), read('Novo.canvas'))
  await setStyle('Tamanho', '48')
  await setStyle('Fonte', 'manuscrita')
  check('fonte e tamanho valem no post-it, sem alargar', await file('Novo.canvas', (d) => d.nodes[2].mynotion.size === 48 && d.nodes[2].mynotion.font === 'manuscrita' && d.nodes[2].width === 200), read('Novo.canvas'))
  await doubleTap(await at(noteId, 0.5, 0.8))
  await editing()
  key('End', ['control'])
  for (let i = 0; i < 4; i++) {
    key('Return')
    await type('mais')
  }
  key('Escape')
  await editing(false)
  check('o post-it cresce com o texto', await file('Novo.canvas', (d) => d.nodes[2].height > 300), read('Novo.canvas'))
  check('e o texto cabe nele', await run(`(() => { const n = ${node(noteId)}; const c = n.querySelector('.card'); return Math.abs(c.offsetHeight - n.offsetHeight) <= 8 })()`), await run(`${node(noteId)}.querySelector('.card').offsetHeight + ' em ' + ${node(noteId)}.offsetHeight`))
  for (let i = 0; i < 4; i++) undo()
  await file('Novo.canvas', (d) => d.nodes[2].color === '3' && d.nodes[2].text === 'lembrar')
  undo()
  undo()
  await file('Novo.canvas', (d) => d.nodes.length === 2)
  await t.press('Grupo')
  check('o botão fica marcado', await soon(() => run(`document.querySelector('.tools [aria-label="Grupo"]').getAttribute('aria-pressed') === 'true'`)))
  const zoom = await run(`new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a`)
  await drag(spotAt(0.7, 0.1), spotAt(0.95, 0.4))
  check('arrastar desenha o grupo do tamanho certo', await file('Novo.canvas', (d) => d.nodes.length === 3 && d.nodes[2].type === 'group' && Math.abs(d.nodes[2].width - (wide.width * 0.25) / zoom) < 4 && Math.abs(d.nodes[2].height - (wide.height * 0.3) / zoom) < 4), read('Novo.canvas'))
  await waitFor(`document.querySelector('.label-input')`, 'nome do grupo')
  key('Escape')
  await soon(() => run(`!document.querySelector('.label-input')`))
  const kept = nodesOf()
  key('l')
  await isTool('arrow')
  await drag(await at('z', 0.5, 0.6), await at(textId, 0.5, 0.6))
  check('a seta liga dois cartões, sem mover nenhum', (await file('Novo.canvas', (d) => d.edges.length === 1 && d.edges[0].fromNode === 'z' && d.edges[0].toNode === textId)) && q(nodesOf()) === q(kept), read('Novo.canvas'))
  key('l')
  await isTool('arrow')
  await tap(await at('z', 0.5, 0.6))
  check('um clique com a seta não cria nada', board('Novo.canvas').edges.length === 1 && (await tool()) === 'arrow')
  key('Escape')
  check('Esc solta a ferramenta', await isTool(undefined))
  undo()
  check('desfazer tira a seta', await file('Novo.canvas', (d) => d.edges.length === 0))
  await t.press('Seta')
  await isTool('arrow')
  await t.press('Seta')
  check('clicar de novo solta a ferramenta', await isTool(undefined))
  const above = await pickMore('Opções de página', 'Página nova')
  check('página nova cria o arquivo e o cartão', await file('Novo.canvas', (d) => d.nodes.length === 4 && /^Sem título.*\.md$/.test(d.nodes[3].file) && existsSync(join(vault, d.nodes[3].file))), read('Novo.canvas'))
  check('o menu abre acima da barra', above)
  await pickMore('Opções de imagem', 'Do cofre')
  await waitFor(`document.querySelector('.picker')`, 'lista de arquivos')
  check('a lista de imagens não tem páginas', await run(`(() => { const n = [...document.querySelectorAll('.picker-list button span')].map((s) => s.textContent); return n.some((x) => x.includes('Ponto')) && !n.some((x) => x.includes('Nota')) })()`), await t.text('.picker-list'))
  await t.fill('Ponto')
  check('escolher uma imagem do cofre', await file('Novo.canvas', (d) => d.nodes.length === 5 && d.nodes[4].file === 'Ponto.png'), read('Novo.canvas'))

  await run(`[...document.querySelectorAll('.row')].find((r) => r.title === 'Errado.canvas').click()`)
  check('canvas com erro avisa e não é alterado', (await soon(async () => (await t.text('.empty')).includes('erro no arquivo'))) && read('Errado.canvas') === '{"nodes":[{"id":"a"}]}')
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  t.app.on('will-quit', () => t.app.exit(failed ? 1 : 0))
  t.win.close()
}

main().catch(async (error) => {
  console.log(error.stack, `\n${await shown()}`)
  process.exit(1)
})
