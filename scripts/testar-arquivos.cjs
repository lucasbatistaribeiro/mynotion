// Criar, renomear, mover, excluir e restaurar, pela interface. Iniciado por testar.mjs.
const { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTION_COFRE
const at = (name) => join(vault, name)
const read = (name) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : null)
const listing = (folder = '') => readdirSync(at(folder)).filter((name) => !name.startsWith('.')).sort().join()
let failed = 0
let shownErrors = []
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${detail}`}`)
}

async function main() {
  const t = await start()
  shownErrors = t.errors
  const { run, open, key, waitFor, click, fill, menuOf, press, type } = t
  const soon = (test, what = '') => until(async () => test(), what).then(() => true, () => false)
  const rows = () => run(`[...document.querySelectorAll('.row')].map((r) => r.querySelector('input')?.value ?? r.textContent).join()`)
  const title = () => run(`document.querySelector('header .title')?.textContent ?? ''`)
  const seen = (text) => soon(() => run(`document.body.textContent.includes(${JSON.stringify(text)})`))
  const call = (method, ...args) =>
    run(`window.mynotion[${JSON.stringify(method)}](...${JSON.stringify(args)}).then((r) => r ?? 'ok', (e) => 'ERRO ' + e.message)`)
  await t.ready()

  // Árvore
  check('a árvore mostra pastas vazias e esconde as com ponto', (await rows()) === '▸Pasta,▸Vazia,Alvo,Foto.png,Gêmea,Links,Quadro', await rows())

  // Renomear pelo menu, com links
  const before = { links: read('Links.md'), canvas: read('Quadro.canvas') }
  await open('Links')
  await menuOf('Alvo')
  await click('Renomear')
  await fill("D'Ávila")
  check('renomear avisa quantos arquivos mudaram', await seen('Links atualizados em 3 arquivos.'))
  const expected = before.links
    .replace("'[[Alvo]]'", "'[[D''Ávila]]'")
    .replace('---\r\n[[Alvo]] [[alvo#Parte|apelido]] ![[Alvo.md]]', "---\r\n[[D'Ávila]] [[D'Ávila#Parte|apelido]] ![[D'Ávila.md]]")
    .replace('[[Alvo\\|x]]', "[[D'Ávila\\|x]]")
  check('os links mudam e o resto da nota fica igual, inclusive o código', read('Links.md') === expected, JSON.stringify(read('Links.md')))
  check('a nota que cita a si mesma também muda', read("D'Ávila.md") === "alvo, cita a si mesma: [[D'Ávila]]\n" && read('Alvo.md') === null)
  const canvas = before.canvas.replace('"file":"Alvo.md"', `"file":"D'Ávila.md"`).replace('e [[Alvo]]', "e [[D'Ávila]]")
  check('os cartões do canvas mudam, sem reformatar o arquivo', read('Quadro.canvas') === canvas, read('Quadro.canvas'))
  check('a nota aberta mostra os links novos', await seen("D'Ávila#Parte") || (await seen('apelido')))
  check('links inversos acompanham o nome novo', (await soon(async () => (await call('backlinks', "D'Ávila.md")).length === 3)), JSON.stringify(await call('backlinks', "D'Ávila.md")))
  const found = await run(`window.mynotion.search('avila').then((r) => r.hits.map((h) => h.path).join())`)
  check('a busca acha pelo nome novo', found.includes("D'Ávila.md") && !found.includes('Alvo.md'), found)

  // Nomes recusados
  await menuOf('Links')
  await click('Renomear')
  await fill('a/b')
  check('nome inválido mostra o motivo e mantém o campo aberto', (await seen('O nome não pode ter')) && existsSync(at('Links.md')))
  await fill('Gêmea')
  check('nome em uso é recusado', (await seen('Já existe "Gêmea.md"')) && read('Gêmea.md') === 'a da raiz\n')
  key('Escape')
  await waitFor(`!document.querySelector('.name-input')`, 'fechar campo')
  await menuOf('Links')
  await click('Renomear')
  await fill('links')
  check('mudar só maiúsculas funciona', await soon(() => listing().includes('links.md')), listing())
  check('e não duplica na árvore', (await soon(async () => (await rows()).includes('links'))) && (await sleep(500), (await rows()).split(',').filter((r) => r.toLowerCase() === 'links').length === 1), await rows())

  // Nomes repetidos e pastas
  const moved = await call('move', 'Pasta/Sub', 'Vazia/Fundo')
  const text = read('links.md')
  check('mover uma pasta corrige só os links com caminho', text.includes('[[Vazia/Fundo/Funda]] [[Funda]] [[Gêmea]] [[Pasta/Gêmea]]') && moved.updated === 2, `${JSON.stringify(moved)} ${text}`)
  check('o cartão acompanha a pasta', read('Quadro.canvas').includes('"Vazia/Fundo/Funda.md"'))
  await call('move', 'Gêmea.md', 'Vazia/Gêmea.md')
  check('com nomes repetidos, o link passa a usar o caminho', read('links.md').includes('[[Vazia/Gêmea]] [[Pasta/Gêmea]]'), read('links.md'))
  check('uma pasta não vai para dentro dela mesma', String(await call('move', 'Vazia', 'Vazia/Fundo/Vazia')).includes('dentro dela mesma'))
  const outside = []
  for (const args of [['move', 'links.md', '../fora.md'], ['move', '../segredo.md', 'x.md'], ['createFile', '../fora.md'], ['createFile', '.obsidian/x.md'], ['trash', '.obsidian'], ['trash', ''], ['restore', '../..'], ['purge', ['..']], ['createFile', 'x.exe'], ['showInFolder', '../segredo.md']]) {
    const answer = await call(...args)
    if (!String(answer).startsWith('ERRO')) outside.push(args.join(' '))
  }
  check('nada é criado, movido ou apagado fora do cofre', !outside.length && !existsSync(join(vault, '../fora.md')) && existsSync(join(vault, '../segredo.md')), outside.join(' | '))

  // Mover pela janela
  await menuOf('links')
  await click('Mover para…')
  await fill('pasta')
  check('mover pela janela', await soon(() => existsSync(at('Pasta/links.md'))), listing())
  check('a nota aberta acompanha o arquivo movido', (await title()) === 'links')
  await run(`document.querySelector('.cm-content').focus()`)
  key('End', ['control'])
  await type('zz')
  check('e continua gravando no lugar novo', (await soon(() => read('Pasta/links.md')?.endsWith('zz'))) && !existsSync(at('links.md')))

  // Renomear com duplo clique, com o mouse de verdade
  for (const [name, text] of [['Dc página.md', 'x'], ['Dc canvas.canvas', '{"nodes":[],"edges":[]}'], ['Dc tempo.timeline', '{"nodes":[]}'], ['Dc base.base', 'views:\n  - type: table\n    name: T\n']]) writeFileSync(at(name), text)
  mkdirSync(at('Dc pasta'))
  const spot = async (name) => {
    const code = `[...document.querySelectorAll('.row')].find((b) => (b.querySelector('.ellipsis') ?? b).textContent === ${JSON.stringify(name)})`
    await waitFor(code, name)
    const box = await run(`(() => { const e = ${code}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + 60), y: Math.round(r.y + 14) } })()`)
    await sleep(60)
    return box
  }
  const press2 = async (name) => {
    const place = await spot(name)
    for (const clickCount of [1, 2]) {
      for (const type of ['mouseDown', 'mouseUp']) t.page.sendInputEvent({ type, ...place, button: 'left', clickCount })
      await sleep(80)
    }
  }
  for (const [name, extension] of [['Dc página', '.md'], ['Dc canvas', '.canvas'], ['Dc tempo', '.timeline'], ['Dc base', '.base'], ['Dc pasta', '']]) {
    await press2(name)
    await waitFor(`document.activeElement?.closest('.tree .name-input')`, `campo de ${name}`)
    // O arquivo ainda está abrindo: ele não pode tirar o cursor do campo.
    await sleep(400)
    check(`duplo clique em ${name} abre o campo, que continua aberto`, await run(`!!document.activeElement?.closest('.tree .name-input') && document.activeElement.value === ${JSON.stringify(name)}`), await run(`document.activeElement.className`))
    await fill(`${name} novo`)
    check('e muda o nome', await soon(() => existsSync(at(`${name} novo${extension}`)) && !existsSync(at(name + extension))), listing())
  }
  check('a pasta continua como estava', await soon(async () => (await rows()).includes('▸Dc pasta novo')), await rows())
  check('cada arquivo abriu uma vez só', await run(`new Set([...document.querySelectorAll('[role=tab]')].map((t) => t.textContent)).size === document.querySelectorAll('[role=tab]').length`))
  for (const name of ['Dc página novo.md', 'Dc canvas novo.canvas', 'Dc tempo novo.timeline', 'Dc base novo.base', 'Dc pasta novo']) rmSync(at(name), { recursive: true })
  await soon(async () => !(await rows()).includes('Dc '))
  await open('links')

  // Arrastar
  const drag = (from, to) =>
    run(`(() => {
      const row = (n) => [...document.querySelectorAll('.row')].find((b) => b.textContent.replace(/^[▸▾]/, '') === n)
      const data = new DataTransfer()
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
      fire(row(${JSON.stringify(from)}), 'dragstart'); fire(row(${JSON.stringify(to)}), 'dragover'); fire(row(${JSON.stringify(to)}), 'drop')
    })()`)
  await drag('Foto.png', 'Vazia')
  check('arrastar move para a pasta', await soon(() => existsSync(at('Vazia/Foto.png'))), listing())

  // Criar
  await click('Quadro')
  await waitFor(`document.querySelector('.react-flow__node')`, 'canvas na tela')
  await sleep(300)
  await press('Nova nota')
  await fill('Ideia nova')
  check('nota nova já pede o título', (await soon(() => read('Ideia nova.md') === '')) && (await soon(async () => (await title()) === 'Ideia nova')), listing())
  await waitFor(`document.activeElement?.classList.contains('cm-content')`, 'foco no texto')
  await type('oi ')
  await t.page.insertText('[[Nota pelo link]]')
  // Com o cursor em outra linha, o link fica clicável.
  key('Return')
  await type('fim')
  await soon(() => read('Ideia nova.md').endsWith('fim'))
  const target = `document.querySelector('[data-target="Nota pelo link"]')`
  if (await waitFor(target, 'link').catch(() => false)) await run(`${target}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  check('clicar num link sem nota cria a nota', await soon(() => read('Nota pelo link.md') === ''), listing())
  await press('Nova pasta')
  await fill('Projetos')
  check('pasta nova já pede o nome', await soon(() => existsSync(at('Projetos'))), listing())
  await menuOf('Projetos')
  await click('Novo canvas')
  key('Escape')
  check('canvas novo dentro da pasta', await soon(() => read('Projetos/Sem título.canvas')?.includes('"nodes"')), listing('Projetos'))
  check('o canvas novo abre', await soon(() => run(`!!document.querySelector('.react-flow')`)))
  check('criar de novo não sobrescreve', (await call('createFile', 'Ideia nova.md')) === 'Ideia nova 1.md' && read('Ideia nova.md').includes('oi'))
  await soon(async () => (await rows()).includes('Ideia nova 1'))
  await menuOf('Ideia nova')
  await click('Duplicar')
  check('duplicar cria uma cópia numerada', await soon(() => read('Ideia nova 2.md') === read('Ideia nova.md')), listing())

  // Lixeira
  await open('Ideia nova')
  const kept = read('Ideia nova.md')
  await menuOf('Ideia nova')
  await click('Excluir')
  check('excluir tira do cofre e fecha a nota', (await soon(() => !existsSync(at('Ideia nova.md')))) && (await soon(async () => (await title()) === '')))
  await click('Desfazer')
  check('desfazer traz de volta igual', await soon(() => read('Ideia nova.md') === kept), listing())
  await call('trash', 'Vazia')
  check('uma pasta vai inteira para a lixeira', !existsSync(at('Vazia')) && (await call('listTrash'))[0].path === 'Vazia')
  writeFileSync(at('Pasta/some.md'), 'primeiro')
  await call('trash', 'Pasta/some.md')
  writeFileSync(at('Pasta/some.md'), 'segundo')
  await press('Lixeira')
  check('a lixeira lista os itens', (await seen('Pasta Vazia')) && (await seen('some')))
  const items = await call('listTrash')
  check('restaurar não passa por cima de outro arquivo', (await call('restore', items.find((i) => i.path === 'Pasta/some.md').id)) === 'Pasta/some 1.md' && read('Pasta/some.md') === 'segundo' && read('Pasta/some 1.md') === 'primeiro')
  await call('trash', 'Pasta/some.md')
  renameSync(at('Pasta'), at('Pasta antiga'))
  check('restaurar recria a pasta de origem', (await call('restore', (await call('listTrash')).find((i) => i.path === 'Pasta/some.md').id)) === 'Pasta/some.md' && read('Pasta/some.md') === 'segundo')
  mkdirSync(at('.mynotion/trash/sem-dados/Um/Dois'), { recursive: true })
  writeFileSync(at('.mynotion/trash/sem-dados/Um/Dois/n.md'), 'n')
  check('item sem dados ainda mostra a origem', (await call('listTrash')).some((i) => i.path === 'Um/Dois/n.md'))
  await click('Fechar')
  await waitFor(`!document.querySelector('dialog')`, 'fechar lixeira')
  await press('Lixeira')
  await click('Esvaziar lixeira')
  check('esvaziar pede confirmação', (await seen('Não dá para desfazer')) && (await call('listTrash')).length === 2, JSON.stringify(await call('listTrash')))
  await run(`document.querySelector('dialog .danger').click()`)
  check('esvaziar apaga de vez', await soon(() => readdirSync(at('.mynotion/trash')).length === 0))
  await run(`document.querySelector('dialog').close()`)

  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  check('sem temporários', !readdirSync(vault, { recursive: true }).some((f) => f.endsWith('.tmp')))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(error.stack, shownErrors.join('\n'))
  process.exit(1)
})
