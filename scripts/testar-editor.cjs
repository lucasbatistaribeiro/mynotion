// Propriedades, menu /, sugestões, formatação e anexos. Iniciado por testar.mjs.
const { existsSync, readdirSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTION_COFRE
const at = (name) => join(vault, name)
const read = (name) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : null)
let failed = 0
let shownErrors = []
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${detail}`}`)
}

async function main() {
  const t = await start()
  shownErrors = t.errors
  const { run, open, key, waitFor, click } = t
  const q = JSON.stringify
  const soon = (test) => until(async () => test(), '', 5000).then(() => true, () => false)
  const fileIs = async (name, file, wanted) => check(name, await soon(() => read(file) === wanted), q(read(file)))
  const write = (text) => t.page.insertText(text)
  const field = async (label) => {
    await waitFor(`(() => { const e = document.querySelector('[aria-label=${q(label)}]'); e?.focus(); e?.select?.(); return document.activeElement === e && !!e })()`, label)
  }
  const choose = (label, value) =>
    run(`(() => { const e = document.querySelector('select[aria-label=${q(label)}]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${q(value)}); e.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const body = async () => {
    await run(`document.querySelector('.cm-content').focus()`)
    await waitFor(`document.activeElement?.classList.contains('cm-content')`, 'foco no texto')
    key('End', ['control'])
    await sleep(60)
  }
  const options = () => run(`[...document.querySelectorAll('.cm-tooltip-autocomplete li')].map((e) => e.textContent).join()`)
  const optionsAre = async (name, wanted) => check(name, await soon(async () => (await options()) === wanted), `${await options()} em vez de ${wanted}`)
  const accept = async () => {
    // O editor ignora o Enter por um instante depois de a lista aparecer.
    await waitFor(`document.querySelector('.cm-tooltip-autocomplete li[aria-selected]')`, 'sugestões')
    await sleep(120)
    key('Return')
    await waitFor(`!document.querySelector('.cm-tooltip-autocomplete') || document.querySelector('.cm-content').textContent.endsWith('[[')`, 'aceitar')
  }
  const slash = async (text) => {
    await write(text)
    await accept()
  }
  await t.ready()

  // Propriedades
  const front = "# topo\ntítulo:   'Uma nota'  # comentário\nnota: 7\nlida: false\nquando: 2026-01-31\ntags:\n- um\n- dois # segundo\n\n# do objeto\nobjeto:\n  a: 1\nlink: \"[[Outra]]\"\n"
  const note = (yaml) => `---\n${yaml}---\n# Corpo\n`
  const step = (from, to) => (current) => {
    if (!current.includes(from)) throw new Error(`O teste esperava ${from}`)
    return current.replace(from, to)
  }
  let yaml = front
  const yamlIs = (name, change) => fileIs(name, 'Props.md', note((yaml = change(yaml))))
  await open('Props')
  const names = () => run(`[...document.querySelectorAll('.prop-name')].map((e) => e.value).join()`)
  check('o painel mostra as propriedades', await soon(async () => (await names()) === 'título,nota,lida,quando,tags,objeto,link'), await names())
  check('com o tipo de cada uma', (await run(`[...document.querySelectorAll('.prop select')].map((e) => e.value).join()`)) === 'text,number,check,date,list,other,text')
  await sleep(1000)
  check('abrir não altera o arquivo', read('Props.md') === note(front))
  await field('Valor de título')
  await write("D'água: 1")
  await yamlIs('mudar um texto mantém aspas, comentário e o resto', step("título:   'Uma nota'  # comentário", "título: 'D''água: 1' # comentário"))
  await field('Valor de nota')
  await write('8.5')
  await yamlIs('mudar um número', step('nota: 7', 'nota: 8.5'))
  await run(`document.querySelector('[aria-label="Valor de lida"]').click()`)
  await yamlIs('marcar a caixa', step('lida: false', 'lida: true'))
  await field('Valor de tags')
  await write('#três coisas')
  key('Return')
  await yamlIs('acrescentar uma tag mantém a lista como estava', step('- dois # segundo\n', '- dois # segundo\n- três-coisas\n'))
  await run(`document.querySelector('[aria-label="Tirar um"]').click()`)
  await yamlIs('tirar uma tag', step('- um\n', ''))
  await field('Nome de nota')
  await write('nota final')
  key('Return')
  await yamlIs('mudar o nome', step('nota: 8.5', 'nota final: 8.5'))
  await field('Nome de nota final')
  await write('lida')
  key('Return')
  check('nome repetido é recusado', await soon(async () => (await run(`document.querySelector('.props [role=alert]')?.textContent ?? ''`)).includes('Já existe')))
  await choose('Tipo de título', 'number')
  check('não troca o tipo se o valor se perderia', await soon(async () => (await run(`document.querySelector('.props [role=alert]')?.textContent ?? ''`)).includes('não serve como número')))
  await choose('Tipo de quando', 'text')
  await yamlIs('data como texto ganha aspas', step('quando: 2026-01-31', 'quando: "2026-01-31"'))
  await run(`document.querySelector('[aria-label="Remover objeto"]').click()`)
  await yamlIs('remover tira só a propriedade', step('objeto:\n  a: 1\n', ''))
  await body()
  key('z', ['control'])
  await fileIs('desfazer traz de volta', 'Props.md', note((yaml = yaml.replace('link:', 'objeto:\n  a: 1\nlink:'))))
  key('a', ['control'])
  await sleep(60)
  key('Delete')
  await sleep(100)
  key('Backspace')
  await fileIs('apagar todo o texto não apaga as propriedades', 'Props.md', note(yaml).replace('# Corpo\n', ''))
  await write('novo')
  await fileIs('e o texto novo entra depois delas', 'Props.md', note(yaml).replace('# Corpo\n', 'novo'))
  await write('\n\nvárias\nlinhas')
  await fileIs('várias linhas de uma vez não se perdem', 'Props.md', note(yaml).replace('# Corpo\n', 'novo\n\nvárias\nlinhas'))
  key('Home', ['control'])
  await sleep(60)
  key('Backspace')
  await write('_')
  await fileIs('apagar no começo não junta o texto às propriedades', 'Props.md', note(yaml).replace('# Corpo\n', '_novo\n\nvárias\nlinhas'))
  await click('Editar como texto')
  check('dá para editar como texto', await soon(() => run(`!document.querySelector('.props') && document.querySelector('.cm-content').textContent.includes('# topo')`)))
  await body()
  check('ao sair, o painel volta', await soon(() => run(`!!document.querySelector('.props')`)))

  await open('Quebrada')
  check('YAML com erro aparece como texto, com aviso', await soon(() => run(`!!document.querySelector('.props-warning') && document.querySelector('.cm-content').textContent.includes('a: [1')`)))
  await open('Grudada')
  await body()
  await write('oi')
  await fileIs('sem linha depois do ---, o texto não gruda nele', 'Grudada.md', '---\na: b\n---\noi')

  // Propriedade numa nota sem nenhuma
  await open('Vazia')
  await body()
  key(';', ['control'])
  await field('Nome da propriedade')
  await write('tags')
  key('Return')
  await fileIs('a primeira propriedade cria o bloco', 'Vazia.md', '---\ntags: []\n---\n')
  await run(`document.querySelector('[aria-label="Remover tags"]').click()`)
  await fileIs('tirar a última remove o bloco', 'Vazia.md', '')

  // Menu /
  await body()
  await write('/')
  check('o menu / abre', await soon(async () => (await options()).startsWith('Texto,Título 1#,Título 2##')), await options())
  await write('titulo')
  await optionsAre('e filtra sem acentos', 'Título 1#,Título 2##,Título 3###,Título 4####')
  await sleep(120)
  key('Down')
  await accept()
  await write('Seção')
  key('Return')
  await slash('/tarefas')
  await write('comprar')
  await fileIs('título e lista de tarefas', 'Vazia.md', '## Seção\n- [ ] comprar')
  await slash(' /cita')
  await fileIs('trocar o tipo da linha', 'Vazia.md', '## Seção\n> comprar ')
  key('Return')
  key('Return')
  await sleep(100)
  await slash('/tabela')
  await write('x')
  check('tabela', await soon(() => read('Vazia.md').includes('| Coluna 1 | Coluna 2 |\n| --- | --- |\n| x |  |\n')), q(read('Vazia.md')))
  await body()
  await slash('/codigo')
  await write('/')
  await sleep(300)
  check('bloco de código, sem menu dentro dele', (await options()) === '' && (await soon(() => read('Vazia.md').endsWith('```\n/\n```'))), `${await options()} ${q(read('Vazia.md'))}`)

  // Links e tags
  await open('Escrita')
  await body()
  await write('[[agua')
  await optionsAre('sugestões de notas sem acentos', 'Água,Água parada')
  await accept()
  await fileIs('aceitar fecha o link', 'Escrita.md', '[[Água]]')
  await write(' [[igual')
  await optionsAre('nomes repetidos mostram a pasta', 'Igual,IgualPasta')
  await sleep(120)
  key('Down')
  await accept()
  await fileIs('e usam o caminho quando precisa', 'Escrita.md', '[[Água]] [[Pasta/Igual]]')
  await write(' [[Água#')
  await optionsAre('sugere os títulos da nota', 'Rio,Mar aberto')
  await sleep(120)
  key('Down')
  await accept()
  await fileIs('link para um título', 'Escrita.md', '[[Água]] [[Pasta/Igual]] [[Água#Mar aberto]]')
  await write(' #natu')
  await optionsAre('sugere tags', 'natureza')
  await accept()
  await write(' `[[ag`')
  await sleep(150)
  key('Escape')
  key('Left')
  await write('u')
  await sleep(300)
  check('sem sugestões num código', (await options()) === '', await options())
  key('End')
  key('Return')
  await write('fim')
  await waitFor(`document.querySelector('[data-target="Água#Mar aberto"]')`, 'link')
  await run(`document.querySelector('[data-target="Água#Mar aberto"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  await waitFor(`document.querySelector('header .title')?.textContent === 'Água'`, 'abrir Água')
  await sleep(150)
  await write('>')
  check('clicar leva ao título', await soon(() => read('Água.md').includes('\n## >Mar aberto')), q(read('Água.md')))

  // Formatação
  await open('Forma')
  await body()
  await write('uma palavra')
  key('b', ['control'])
  await fileIs('Ctrl+B na palavra', 'Forma.md', 'uma **palavra**')
  key('i', ['control'])
  await fileIs('Ctrl+I junto', 'Forma.md', 'uma ***palavra***')
  key('b', ['control'])
  await fileIs('Ctrl+B de novo tira só o negrito', 'Forma.md', 'uma *palavra*')

  // Anexos
  await open('Anexo')
  await body()
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const send = (type, files, text) =>
    run(`(() => {
      const data = new DataTransfer(); const bytes = Uint8Array.from(atob(${q(png)}), (c) => c.charCodeAt(0))
      for (const name of ${q(files)}) data.items.add(new File([bytes], name, { type: 'image/png' }))
      ${text ? `data.setData('text/plain', ${q(text)})` : ''}
      const target = document.querySelector('.cm-content'); const r = target.getBoundingClientRect()
      target.dispatchEvent(${q(type)} === 'paste' ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: r.x + 30, clientY: r.y + 5 })) })()`)
  await send('paste', ['image.png'])
  await write('depois')
  const [image] = (await soon(() => existsSync(at('Anexos')) && readdirSync(at('Anexos')).length === 1)) ? readdirSync(at('Anexos')) : ['']
  check('colar uma imagem cria o anexo com data no nome', /^Imagem \d{4}-\d\d-\d\d \d{6}\.png$/.test(image) && readFileSync(at(`Anexos/${image}`)).toString('base64') === png, image)
  check('e o link entra onde se colou', await soon(() => [`![[${image}]]depois`, `depois![[${image}]]`].includes(read('Anexo.md'))), q(read('Anexo.md')))
  key('Return')
  check('a imagem aparece na nota', await soon(() => run(`document.querySelector('.lp-image')?.naturalWidth === 1`)))
  await body()
  await send('drop', ['foto [1].png', 'foto [1].png'])
  check('soltar arquivos não sobrescreve nada', await soon(() => read('Anexo.md').includes('![[foto -1-.png]]\n![[foto -1- 1.png]]')), q(read('Anexo.md')))
  await body()
  await send('paste', ['image.png'], 'texto da planilha')
  check('se vem texto junto, cola o texto', (await soon(() => read('Anexo.md').includes('texto da planilha'))) && readdirSync(at('Anexos')).length === 3)
  const refused = await run(`Promise.all(['../fora.png', 'a/b.png', '..', ''].map((n) => window.mynotion.attach(n, new ArrayBuffer(1)).then(() => n, () => null))).then((r) => r.filter((x) => x !== null).join('|'))`)
  check('anexos não saem da pasta', refused === '' && !existsSync(join(vault, '../fora.png')), refused)

  // Capa da página
  const chooseImage = async (name, action) => {
    // No lugar da janela do sistema.
    await run(`(() => { const old = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () {
      HTMLInputElement.prototype.click = old
      const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(${q(png)}), (c) => c.charCodeAt(0))], ${q(name)}))
      this.files = data.files; this.onchange() } })()`)
    await action()
  }
  const cover = (code) => soon(() => run(`(() => { const c = document.querySelector('.cover'); return ${code} })()`))
  await open('Capa')
  await body()
  await chooseImage('praia.png', () => slash('/capa'))
  await fileIs('a capa vira uma propriedade da nota', 'Capa.md', '---\ncapa: "[[praia.png]]"\n---\ntexto\n')
  check('e aparece no topo, na largura toda', await cover(`c?.querySelector('img')?.naturalWidth === 1 && Math.abs(c.getBoundingClientRect().width - document.querySelector('.cm-scroller').clientWidth) < 2 && document.querySelector('.cm-scroller').scrollWidth <= document.querySelector('.cm-scroller').clientWidth`))
  await chooseImage('serra.png', () => click('Trocar capa'))
  await fileIs('dá para trocar', 'Capa.md', '---\ncapa: "[[serra.png]]"\n---\ntexto\n')
  await run(`window.mynotion.move('Anexos/serra.png', 'Anexos/monte.png')`)
  await fileIs('renomear a imagem corrige a capa', 'Capa.md', '---\ncapa: "[[monte.png]]"\n---\ntexto\n')
  check('e ela continua na tela', await cover(`c?.querySelector('img')?.src.endsWith('monte.png')`))
  await click('Remover capa')
  await fileIs('e remover', 'Capa.md', 'texto\n')
  check('a capa some da página', await cover(`!c`))
  await run(`document.querySelector('[aria-label="Mais opções"]').click()`)
  await chooseImage('lago.png', () => click('Adicionar ou trocar a capa'))
  await fileIs('também pelo menu da nota', 'Capa.md', '---\ncapa: "[[lago.png]]"\n---\ntexto\n')
  await open('Capa antiga')
  await run(`document.querySelector('[aria-label="Mais opções"]').click()`)
  await chooseImage('rio.png', () => click('Adicionar ou trocar a capa'))
  check('uma nota com banner continua com o nome dela', await soon(() => read('Capa antiga.md').includes('Banner: "[[rio.png]]"') && read('Capa antiga.md').includes('ano: 2020 # nota')), q(read('Capa antiga.md')))

  // O nome no topo da página
  await open('Forma')
  const pageTitle = () => run(`document.querySelector('.page-title textarea')?.value ?? null`)
  const onTitle = () => run(`document.querySelector('.page-title textarea').focus(); document.querySelector('.page-title textarea').select()`)
  const crumb = (name) => soon(async () => (await t.text('header .title')) === name)
  check('a página mostra o nome no topo, com 40px', (await pageTitle()) === 'Forma' && (await run(`getComputedStyle(document.querySelector('.page-title textarea')).fontSize`)) === '40px')
  await onTitle()
  await write('Forma nova')
  key('Return')
  check('escrever nele renomeia o arquivo', (await crumb('Forma nova')) && existsSync(at('Forma nova.md')) && !existsSync(at('Forma.md')))
  check('e Enter leva ao texto', await soon(() => run(`document.activeElement.classList.contains('cm-content')`)))
  await onTitle()
  await write('Água')
  key('Return')
  check('um nome que já existe é recusado', (await soon(() => run(`!!document.querySelector('.page-title [role=alert]')`))) && existsSync(at('Forma nova.md')))
  key('Escape')
  check('e Esc volta ao nome de antes', (await soon(async () => (await pageTitle()) === 'Forma nova')) && (await crumb('Forma nova')))
  key('F2')
  await soon(() => run(`document.activeElement === document.querySelector('.page-title textarea')`))
  await write('Forma')
  key('Return')
  check('F2 também edita o nome', (await crumb('Forma')) && existsSync(at('Forma.md')))
  await open('Capa antiga')
  check('a capa não se repete nas propriedades', (await names()) === 'ano', await names())
  await click('Ocultar propriedades')
  check('dá para esconder as propriedades', await soon(async () => (await names()) === '' && (await run(`document.querySelector('.props').textContent`)).includes('Mostrar 1 propriedade')))
  await click('Mostrar 1 propriedade')
  await soon(async () => (await names()) === 'ano')

  // Botão + ao lado da linha
  const plus = () => run(`(() => { const b = document.querySelector('.add-block'); if (!b || b.parentElement.hidden) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, right: r.right } })()`)
  const lineBox = (text) => run(`(() => { const l = [...document.querySelectorAll('.cm-line')].find((l) => l.textContent.includes(${q(text)})); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2, left: r.x, top: r.top, bottom: r.bottom } })()`)
  const point = (type, at, more = {}) => t.page.sendInputEvent({ type, x: Math.round(at.x), y: Math.round(at.y), ...more })
  const hover = async (text) => {
    const at = await lineBox(text)
    // Mover para o mesmo ponto não gera evento.
    point('mouseMove', { x: at.x + 9, y: at.y })
    point('mouseMove', at)
    await soon(async () => { const b = await plus(); return b && b.y > at.top && b.y < at.bottom })
    return { button: await plus(), line: await lineBox(text) }
  }
  const press = async (text, modifiers = []) => {
    const { button } = await hover(text)
    point('mouseMove', button)
    await sleep(60)
    point('mouseDown', button, { button: 'left', clickCount: 1, modifiers })
    point('mouseUp', button, { button: 'left', clickCount: 1, modifiers })
    await waitFor(`document.querySelector('.cm-tooltip-autocomplete li')`, 'lista do +')
  }
  const pick = async (label) => {
    await write(label)
    await accept()
  }
  const reset = async () => {
    key('Escape')
    await waitFor(`!document.querySelector('.cm-tooltip-autocomplete')`, 'fechar lista')
    await sleep(80)
  }
  const blocks = read('Blocos.md')
  await open('Blocos')
  const { button, line } = await hover('primeira')
  check('o + aparece ao lado da linha, fora do texto', button && button.right <= line.left + 24 && Math.abs(button.y - line.y) < 6, q({ button, line }))
  const second = await hover('segunda')
  check('e acompanha o mouse', second.button.y > button.y, q(second))
  await press('primeira')
  check('o + abre a lista de blocos', (await options()).startsWith('Texto,Título 1#'), await options())
  const menu = await run(`(() => { const m = document.querySelector('.add-menu'); const items = [...m.querySelectorAll('li')]; return { width: m.offsetWidth, icons: items.every((li) => li.querySelector('.add-icon svg path')), sections: [...m.querySelectorAll('completion-section')].map((e) => e.textContent).join() } })()`)
  check('com ícones, seções e mais larga', menu.width >= 320 && menu.icons && menu.sections === 'Blocos básicos,Inserir,Página', q(menu))
  // A lista ignora as teclas por um instante depois de aparecer.
  await sleep(120)
  key('Down')
  check('ao lado, um exemplo do bloco escolhido', await soon(async () => (await t.text('.cm-completionInfo')).includes('Título de seção grande')), await t.text('.cm-completionInfo'))
  const foot = await run(`(() => { const r = document.querySelector('.add-menu').getBoundingClientRect(); return { x: r.x + 60, y: r.bottom - 12 } })()`)
  point('mouseDown', foot, { button: 'left', clickCount: 1 })
  point('mouseUp', foot, { button: 'left', clickCount: 1 })
  check('Fechar menu fecha a lista', await soon(async () => (await options()) === ''), await options())
  await sleep(900)
  await run(`document.querySelector('.cm-content').focus()`)
  for (let n = 0; n < 6 && read('Blocos.md') !== blocks; n++) {
    key('z', ['control'])
    await sleep(500)
  }
  await press('primeira')
  await pick('h2')
  await write('Novo')
  check('o + some enquanto se escreve', !(await plus()))
  await fileIs('escolher cria o bloco abaixo', 'Blocos.md', blocks.replace('primeira\n', 'primeira\n\n## Novo\n\n'))
  await body()
  await run(`document.querySelector('.cm-content').focus()`)
  for (let n = 0; n < 10 && read('Blocos.md') !== blocks; n++) {
    key('z', ['control'])
    await sleep(500)
  }
  check('desfazer volta ao que era', read('Blocos.md') === blocks, q(read('Blocos.md')))
  await press('primeira', ['alt'])
  await pick('cita')
  await write('Antes')
  await fileIs('Alt e clique cria acima', 'Blocos.md', `> Antes\n\n${blocks}`)
  const now = `> Antes\n\n${blocks}`
  await press('item um')
  await reset()
  const gave = now.replace('  - filho\n', '  - filho\n\n\n\n')
  await fileIs('desistir com Esc tira a barra', 'Blocos.md', gave)
  check('a linha vazia mostra a dica', await run(`(() => { const l = document.querySelector('.cm-line[data-hint]'); return !!l && getComputedStyle(l, '::before').content.includes('Pressione /') && l.textContent === '' })()`), await run(`'página em foco: ' + document.hasFocus() + ', editor em foco: ' + !!document.querySelector('.cm-focused') + ', dica: ' + !!document.querySelector('.cm-line[data-hint]')`))
  await press('const x')
  await pick('separador')
  await fileIs('o código não é cortado ao meio', 'Blocos.md', gave.replace('y = 2\n```\n', 'y = 2\n```\n\n---\n\n\n\n'))

  // Arrastar pela alça
  const grip = () => run(`(() => { const b = document.querySelector('.drag-block'); if (!b || b.parentElement.hidden || b.style.visibility) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  /** Leva o bloco de uma linha para antes ou depois de outra. dx: quanto para a direita do começo do texto. */
  const drag = async (text, onto, { after = true, dx = -20, drop = true } = {}) => {
    await hover(text)
    const from = await grip()
    const line = await lineBox(onto)
    const to = { x: line.left + 6 + dx, y: after ? line.bottom - 3 : line.top + 3 }
    point('mouseMove', from)
    point('mouseDown', from, { button: 'left', clickCount: 1 })
    for (const part of [0.3, 0.7, 1]) {
      point('mouseMove', { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, { button: 'left', modifiers: ['leftButtonDown'] })
      await sleep(30)
    }
    const shown = await soon(() => run(`!!document.querySelector('.drag-ghost') && !!document.querySelector('.drop-line:not([hidden])')`))
    if (drop) point('mouseUp', to, { button: 'left', clickCount: 1 })
    return { shown, to }
  }
  const original = read('Arrastar.md')
  let text = original
  const dragged = (name, to) => fileIs(name, 'Arrastar.md', (text = to(text)))
  await open('Arrastar')
  await hover('segunda')
  const drawn = await run(`['.add-block path', '.drag-block svg'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.min(r.height, 99) })`)
  check('os ícones têm pelo menos 16 px', drawn.every((size) => size >= 16), q(drawn))
  const first = await drag('segunda', 'primeira', { after: false })
  await dragged('arrastar pela alça muda a linha de lugar', (s) => s.replace('primeira\nsegunda', 'segunda\nprimeira'))
  check('a sombra e a linha de destino aparecem', first.shown)
  check('e somem ao soltar', await run(`!document.querySelector('.drag-ghost, .drop-line')`))
  await drag('um', 'dois')
  await dragged('um item leva os filhos', (s) => s.replace('- um\n  - filho\n- dois', '- dois\n- um\n  - filho'))
  await drag('dois', 'filho', { dx: 60 })
  await dragged('para a direita, ele entra no item de cima', (s) => s.replace('- dois\n- um\n  - filho', '- um\n  - filho\n    - dois'))
  await drag('const x', 'fim')
  await dragged('um código vai inteiro', (s) => s.replace('```\nconst x = 1\n\ny = 2\n```\n\nfim', 'fim\n\n```\nconst x = 1\n\ny = 2\n```'))
  await drag('terceiro', 'primeiro', { after: false })
  await dragged('a lista numerada é renumerada', (s) => s.replace('1. primeiro\n2. segundo\n3. terceiro', '1. terceiro\n2. primeiro\n3. segundo'))
  const { to } = await drag('segunda', 'fim', { drop: false })
  key('Escape')
  await soon(() => run(`!document.querySelector('.drag-ghost')`))
  point('mouseUp', to, { button: 'left', clickCount: 1 })
  await sleep(900)
  check('Esc cancela', read('Arrastar.md') === text, q(read('Arrastar.md')))
  await hover('um')
  const handle = await grip()
  point('mouseDown', handle, { button: 'left', clickCount: 1 })
  point('mouseUp', handle, { button: 'left', clickCount: 1 })
  check('clicar na alça seleciona o bloco', await soon(async () => (await run(`getSelection().toString()`)).replace(/\s+/g, ' ').includes('filho')), await run(`getSelection().toString()`))
  await drag('um', 'segunda', { after: false })
  await dragged('uma seleção vai junta', (s) => `- um\n  - filho\n    - dois\n\n${s.replace('- um\n  - filho\n    - dois\n\n', '')}`)
  for (let n = 0; n < 12 && read('Arrastar.md') !== original; n++) {
    key('z', ['control'])
    await sleep(450)
  }
  check('desfazer volta cada arrasto', read('Arrastar.md') === original, q(read('Arrastar.md')))

  await open('Props')
  const panel = await run(`(() => { const r = document.querySelector('.props').getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 } })()`)
  point('mouseMove', panel)
  check('nas propriedades não há +', await soon(async () => !(await plus())))

  await open('Forma')
  check('rodapé com palavras e caracteres', await soon(async () => (await t.text('.size')) === '2 palavras, 13 caracteres'), await t.text('.size'))
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(error.stack, shownErrors.join('\n'))
  process.exit(1)
})
