// Abas, painéis, busca rápida, paleta e cofres recentes. Iniciado por testar.mjs.
const { existsSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTION_COFRE
const other = process.env.MYNOTION_OUTRO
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
  const { run, open, key, waitFor, click, fill, menuOf, press } = t
  const soon = (test) => until(async () => test(), '').then(() => true, () => false)
  const q = JSON.stringify
  const list = (selector) => run(`[...document.querySelectorAll(${q(selector)})].map((e) => e.textContent).join()`)
  const tabs = () => run(`[...document.querySelectorAll('.tab')].map((e) => (e.ariaSelected === 'true' ? '*' : '') + e.textContent).join()`)
  const tabsAre = async (name, wanted) => check(name, await soon(async () => (await tabs()) === wanted), `${await tabs()} em vez de ${wanted}`)
  const title = () => run(`document.querySelector('header .title')?.textContent ?? ''`)
  const body = () => run(`document.querySelector('.cm-content')?.textContent ?? ''`)
  const titleIs = (name) => soon(async () => (await title()) === name)
  const ctrlClick = (selector, name, button = 0) =>
    waitFor(
      `(() => { const e = [...document.querySelectorAll(${q(selector)})].find((e) => e.textContent.replace(/^[▸▾]/, '') === ${q(name)}); if (!e) return false
        for (const type of ['mousedown', 'mouseup', ${button} ? 'auxclick' : 'click']) e.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ctrlKey: !${button}, button: ${button} })); return true })()`,
      `clicar em ${name}`
    )
  const focused = () => waitFor(`document.activeElement?.classList.contains('cm-content')`, 'foco no texto')
  const noDialog = () => waitFor(`!document.querySelector('dialog')`, 'janela fechada')

  if (process.env.MYNOTION_ETAPA === '2') return second()
  await t.ready()

  // Abas e histórico
  await tabsAre('começa com uma aba nova', '*Nova aba')
  await open('A')
  await open('B')
  await tabsAre('abrir usa a aba atual', '*B')
  key('Left', ['alt'])
  check('Alt+← volta', await titleIs('A'), await title())
  key('Right', ['alt'])
  check('Alt+→ avança', await titleIs('B'), await title())
  await ctrlClick('.row', 'C')
  await tabsAre('Ctrl+clique abre em outra aba', 'B,*C')
  await ctrlClick('.row', 'A', 1)
  await tabsAre('o botão do meio também', 'B,C,*A')
  await focused()
  key('Tab', ['control'])
  await tabsAre('Ctrl+Tab passa para a próxima', '*B,C,A')
  key('Tab', ['control', 'shift'])
  await tabsAre('Ctrl+Shift+Tab volta', 'B,C,*A')
  key('w', ['control'])
  await tabsAre('Ctrl+W fecha a aba, não a janela', 'B,*C')
  key('t', ['control', 'shift'])
  await tabsAre('Ctrl+Shift+T reabre no lugar', 'B,C,*A')
  await run(`(() => {
    const [first, , last] = document.querySelectorAll('.tab'); const data = new DataTransfer(); const r = first.getBoundingClientRect()
    const fire = (e, type, x) => e.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: x, clientY: r.y + 5 }))
    fire(last, 'dragstart', 0); fire(first, 'dragover', r.x + 5); fire(first, 'drop', r.x + 5) })()`)
  await tabsAre('arrastar muda a ordem', '*A,B,C')

  // Um arquivo por aba
  await open('B')
  await tabsAre('abrir o que já está em uma aba vai para ela', 'A,*B,C')
  await ctrlClick('.row', 'C')
  await tabsAre('com Ctrl+clique também, sem repetir', 'A,B,*C')
  key('t', ['control'])
  await tabsAre('uma aba nova', 'A,B,C,*Nova aba')
  await open('A')
  await tabsAre('não fica para trás ao abrir o que já está aberto', '*A,B,C')

  // Texto ao trocar de aba
  await focused()
  key('End', ['control'])
  await t.page.insertText(' rascunho')
  key('Tab', ['control'])
  await titleIs('B')
  check('trocar de aba grava na hora', read('A.md').includes(' rascunho'), read('A.md'))
  key('Tab', ['control', 'shift'])
  await titleIs('A')
  await focused()
  key('z', ['control'])
  check('ao voltar, dá para desfazer', await soon(async () => !(await body()).includes('rascunho')), await body())
  await soon(() => !read('A.md').includes('rascunho'))
  await open('Longa')
  await run(`document.querySelector('.cm-scroller').scrollTop = 3000`)
  await sleep(150)
  // A altura do que ainda não foi desenhado é estimada, então vale a linha no alto, não os pixels.
  const topLine = () => run(`(() => { const box = document.querySelector('.cm-scroller').getBoundingClientRect(); return [...document.querySelectorAll('.cm-line')].find((l) => l.getBoundingClientRect().bottom > box.top + 2)?.textContent })()`)
  const line = await topLine()
  key('Tab', ['control'])
  await titleIs('B')
  writeFileSync(at('Longa.md'), readFileSync(at('Longa.md'), 'utf8') + 'mudou fora')
  key('Tab', ['control', 'shift'])
  await titleIs('Longa')
  check('a rolagem é mantida, mesmo com mudança de fora', await soon(async () => (await topLine()) === line) && /linha 1\d\d/.test(line), `${await topLine()} em vez de ${line}`)
  key('End', ['control'])
  check('e o texto de fora aparece', await soon(async () => (await body()).includes('mudou fora')))

  // Renomear e excluir com abas
  await menuOf('C')
  await click('Renomear')
  await fill('Cê')
  await tabsAre('renomear muda o nome na aba', '*Longa,B,Cê')
  await menuOf('B')
  await click('Excluir')
  await tabsAre('excluir fecha a aba da nota', '*Longa,Cê')
  key('Left', ['alt'])
  check('voltar pula o que saiu', await titleIs('A'), await title())

  // Conflito não some ao fechar a aba
  await focused()
  await t.page.insertText('meu ')
  writeFileSync(at('A.md'), 'de fora')
  await waitFor(`document.body.textContent.includes('mudou fora do app')`, 'conflito')
  key('w', ['control'])
  await sleep(400)
  check('não fecha uma aba com texto não salvo', (await tabs()) === '*A,Cê' && (await body()).includes('meu '), await tabs())
  await click('Usar a versão de fora')
  await soon(async () => (await body()) === 'de fora')

  // Busca rápida
  key('o', ['control'])
  await fill('memoria', false)
  check('busca rápida ignora acentos', await soon(async () => (await list('[role=option]')) === 'Memória da águaPasta,Criar a nota "memoria"'), await list('[role=option]'))
  key('Return')
  await noDialog()
  check('Enter abre a primeira', await titleIs('Memória da água'), await title())
  key('o', ['control'])
  await waitFor(`document.querySelector('[role=option]')`, 'lista')
  check('sem texto, mostra as últimas abertas', (await list('[role=option]')).startsWith('Memória da águaPasta,A,'), await list('[role=option]'))
  await fill('Nota inventada')
  check('sem resultado, cria a nota', (await titleIs('Nota inventada')) && read('Pasta/Nota inventada.md') === '', await title())

  // Paleta
  await noDialog()
  await focused()
  key('p', ['control'])
  await fill('painel dir', false)
  check('a paleta filtra os comandos', await soon(async () => (await list('[role=option]')) === 'Mostrar ou esconder o painel direito'), await list('[role=option]'))
  key('Return')
  check('e executa', await waitFor(`document.querySelector('aside.right')`, 'painel').catch(() => false))
  await noDialog()
  key('p', ['control'])
  await fill('abrir nota')
  check('um comando pode abrir outra janela', await waitFor(`document.querySelector('dialog[aria-label="Abrir ou criar uma nota"]')`, 'busca').catch(() => false))
  key('Escape')
  await noDialog()

  // Painel direito
  await open('Alvo')
  const items = () => list('.right .item')
  check('links inversos', await soon(async () => (await items()) === 'OrigemRaiz do cofre'), await items())
  await ctrlClick('.right .item', 'OrigemRaiz do cofre')
  check('Ctrl+clique abre o link inverso em outra aba', await titleIs('Origem'))
  await press('Painel esquerdo')
  check('dá para esconder o painel esquerdo', await soon(() => run(`!document.querySelector('aside:not(.right)')`)))
  await press('Painel esquerdo')
  await click('Sumário')
  check('sumário sem código nem marcação', await soon(async () => (await items()) === 'Um,Dois forte,Três link'), await items())
  await focused()
  key('End', ['control'])
  await t.page.insertText('\n\n## Quatro')
  check('o sumário acompanha a digitação', await soon(async () => (await items()).endsWith('Quatro')), await items())
  await run(`[...document.querySelectorAll('.right .item')][1].click()`)
  await focused()
  await t.page.insertText('>')
  check('clicar num título leva a ele', await soon(() => read('Origem.md').includes('\n## >Dois')), read('Origem.md'))
  await click('Tags')
  check('tags com a contagem', await soon(async () => (await items()) === '#projeto2,#projeto/casa1'), await items())
  await ctrlClick('.right .item', '#projeto2')
  check('clicar numa tag busca as notas dela', await soon(async () => (await run(`[...document.querySelectorAll('.result strong')].map((e) => e.textContent).sort().join()`)) === 'Alvo,Memória da água,Origem'), await list('.result strong'))
  const search = (text) => run(`window.mynotion.search(${q(text)}).then((r) => r.hits.map((h) => h.path).join())`)
  check('tag e palavra juntas', (await search('#projeto rio')) === 'Pasta/Memória da água.md', await search('#projeto rio'))
  check('links inversos com nomes repetidos', (await run(`Promise.all([window.mynotion.backlinks('Igual.md'), window.mynotion.backlinks('Pasta/Igual.md')]).then((r) => r.join('|'))`)) === 'Origem.md|Alvo.md')
  key('f', ['control', 'shift'])
  check('Ctrl+Shift+F vai para a busca', await waitFor(`document.activeElement?.type === 'search'`, 'foco').catch(() => false))
  const width = () => run(`document.querySelector('aside.right').offsetWidth`)
  const wide = await width()
  await run(`document.querySelector('.splitter.right').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`)
  check('a largura do painel muda', await soon(async () => (await width()) === wide + 16), await width())
  await click('Arquivos')

  // Canvas volta onde estava
  await ctrlClick('.row', 'QuadroCANVAS').catch(() => ctrlClick('.row', 'Quadro'))
  const view = () => run(`document.querySelector('.react-flow__viewport')?.style.transform ?? ''`)
  await waitFor(`document.querySelector('.react-flow__viewport') && !document.querySelector('.react-flow__viewport').style.transform.startsWith('translate(0px, 0px)')`, 'canvas')
  await run(`document.querySelector('.react-flow__pane').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }))`)
  await sleep(500)
  const place = await view()
  key('Tab', ['control'])
  await waitFor(`!document.querySelector('.react-flow')`, 'outra aba')
  key('Tab', ['control', 'shift'])
  await waitFor(`document.querySelector('.react-flow__viewport')`, 'canvas de novo')
  await sleep(300)
  check('o canvas volta na mesma posição', (await view()) === place, `${await view()} em vez de ${place}`)

  // Cofres
  check('só abre cofres da lista', (await run(`window.mynotion.openVault(${q(join(vault, 'Pasta'))}).then(() => 'abriu', () => 'recusou')`)) === 'recusou')
  const before = await tabs()
  writeFileSync(join(process.env.MYNOTION_DADOS, 'cofres.json'), JSON.stringify([vault, other, join(vault, 'sumiu')]))
  await run(`document.querySelector('.vault').click()`)
  await waitFor(`document.querySelectorAll('.vault-item').length === 3`, 'lista de cofres')
  check('pasta que sumiu aparece como não encontrada', (await list('.vault-open:disabled small')).startsWith('Pasta não encontrada'))
  await run(`document.querySelectorAll('.vault-open')[1].click()`)
  check('troca de cofre', await soon(async () => (await list('.row')) === 'Do outro'), await list('.row'))
  await tabsAre('cada cofre tem as suas abas', '*Nova aba')
  await open('Do outro')
  await run(`document.querySelector('.vault').click()`)
  await waitFor(`document.querySelectorAll('.vault-item').length === 3`, 'lista de cofres')
  await run(`document.querySelectorAll('.vault-open')[1].click()`)
  await tabsAre('as abas voltam com o cofre', before)
  writeFileSync(join(process.env.MYNOTION_DADOS, 'abas-esperadas.txt'), before)

  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  finish()

  /** O app aberto de novo, sem dizer qual é o cofre. */
  async function second() {
    await t.ready()
    await tabsAre('ao abrir o app, voltam o último cofre e as abas', readFileSync(join(process.env.MYNOTION_DADOS, 'abas-esperadas.txt'), 'utf8'))
    check('o painel direito continua aberto', await run(`!!document.querySelector('aside.right')`))
    await run(`document.querySelector('.vault').click()`)
    await waitFor(`document.querySelectorAll('.vault-item').length === 3`, 'lista de cofres')
    await run(`[...document.querySelectorAll('.vault-item button')].filter((b) => b.textContent === 'Tirar da lista')[0].click()`)
    check('tirar da lista não apaga a pasta', (await soon(() => run(`document.querySelectorAll('.vault-item').length === 2`))) && existsSync(join(other, 'Do outro.md')))
    key('Escape')
    await noDialog()
    check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
    finish()
  }
  function finish() {
    console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
    // Fecha como uma pessoa fecharia, para as preferências irem para o disco.
    t.app.on('will-quit', () => t.app.exit(failed ? 1 : 0))
    t.win.close()
  }
}

main().catch((error) => {
  console.log(error.stack, shownErrors.join('\n'))
  process.exit(1)
})
