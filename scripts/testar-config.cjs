// Tema, configurações do cofre e posição da janela. Rodado por scripts/testar.mjs.
const { existsSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { session } = require('electron')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTION_COFRE
const at = (path) => join(vault, path)
const read = (path) => (existsSync(at(path)) ? readFileSync(at(path), 'utf8') : '')
const saved = () => JSON.parse(read('.mynotion/settings.json') || '{}')
const soon = (test) => until(test, 'espera', 4_000).catch(() => false)
let failures = 0
const check = (name, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `  ${detail}`}`)
}

async function main() {
  const { win, page, errors, run, waitFor, click, key, ready, open, press, fill, menuOf } = await start()
  const q = JSON.stringify
  const color = (selector, property = 'backgroundColor') => run(`getComputedStyle(document.querySelector(${q(selector)})).${property}`)
  const WHITE = 'rgb(255, 255, 255)'
  const FRAME = 'rgb(235, 235, 235)'
  await ready()

  if (process.env.MYNOTION_ETAPA === '2') {
    check('o tema continua claro ao reabrir', (await color('html')) === FRAME && win.getBackgroundColor().toLowerCase() === '#ebebeb', win.getBackgroundColor())
    const { width, height } = win.getNormalBounds()
    check('a janela volta com o mesmo tamanho', Math.abs(width - 900) <= 2 && Math.abs(height - 640) <= 2, `${width}x${height}`)
    await open('Nota')
    check('a fonte e a largura continuam', (await color('.cm-scroller', 'fontFamily')).startsWith('Georgia') && (await color('.cm-content', 'maxWidth')) === '1008px')
    check('sem erros no console', !errors.length, errors.join(' | '))
    return
  }

  const show = async () => {
    key(',', ['control'])
    await waitFor(`document.querySelector('dialog[aria-label="Configurações"] select')`, 'configurações')
  }
  const hide = async () => {
    await run(`document.querySelector('dialog').close()`)
    await waitFor(`!document.querySelector('dialog')`, 'fechar')
  }
  const control = (label) => `document.getElementById([...document.querySelectorAll('.setting label')].find((l) => l.textContent === ${q(label)})?.htmlFor)`
  const choose = (label, value) =>
    waitFor(
      `(() => { const s = ${control(label)}; if (!s || ![...s.options].some((o) => o.value === ${q(value)})) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${q(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); return true })()`,
      `${label}: ${value}`
    )
  const toggle = (label) => waitFor(`(() => { const c = ${control(label)}; c?.click(); return !!c })()`, label)
  const attach = (name) => run(`window.mynotion.attach(${q(name)}, new ArrayBuffer(3))`)

  // Tema
  check('começa no tema escuro', (await color('html')) === 'rgb(22, 22, 22)')
  await open('Quadro')
  await waitFor(`document.querySelector('.card')`, 'canvas')
  const darkCard = await color('.card')
  check('o canvas usa o tema escuro', (await color('.canvas', 'colorScheme')) !== 'light' && darkCard === 'rgb(43, 43, 43)', darkCard)
  // O botão de tema
  const themeButton = () => run(`document.querySelector('.tab-row [aria-label^="Usar o tema"]')?.getAttribute('aria-label')`)
  check('o botão de tema fica à esquerda do painel direito', await run(`document.querySelector('.tab-row [aria-label="Painel direito"]').previousElementSibling?.getAttribute('aria-label') === 'Usar o tema claro'`))
  await press('Usar o tema claro')
  check('o botão muda para o tema claro', (await soon(async () => (await color('html')) === FRAME && (await themeButton()) === 'Usar o tema escuro')) && (await run('window.mynotion.theme()')) === 'light')
  await show()
  check('as configurações acompanham o botão', await soon(() => run(`${control('Tema')}?.value === 'light'`)))
  await hide()
  await press('Usar o tema escuro')
  check('e volta para o escuro', await soon(async () => (await color('html')) === 'rgb(22, 22, 22)' && (await themeButton()) === 'Usar o tema claro'))
  await show()
  await choose('Tema', 'light')
  check('o tema claro vale na hora', await soon(async () => (await color('html')) === FRAME))
  check('o canvas também muda', (await color('.card')) === WHITE && (await color('.canvas')) === WHITE)
  // Contraste do texto com o fundo, como pede a WCAG AA.
  const weakTexts = () => run(`(() => {
    const parse = (c) => { const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data] }
    const light = (rgb) => { const [r, g, b] = rgb.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const behind = (el) => { const layers = []; for (; el; el = el.parentElement) { const c = parse(getComputedStyle(el).backgroundColor); if (c[3]) layers.push(c); if (c[3] === 255) break } return layers.reduceRight((under, [r, g, b, a]) => [r, g, b].map((v, i) => v * a / 255 + under[i] * (1 - a / 255)), [255, 255, 255]) }
    return [...document.querySelectorAll('body *')].filter((el) => el.offsetParent && !el.disabled && [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((el) => {
      const [a, b] = [light(parse(getComputedStyle(el).color).slice(0, 3)), light(behind(el))]
      return [el.className + ':' + el.textContent.trim().slice(0, 20), (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]
    }).filter(([, ratio]) => ratio < 4.5)
  })()`)
  const weak = await weakTexts()
  check('os textos têm contraste no tema claro', !weak.length, q(weak))
  await choose('Tema', 'dark')
  await soon(async () => (await color('html')) === 'rgb(22, 22, 22)')
  const weakDark = await weakTexts()
  check('os textos têm contraste no tema escuro', !weakDark.length, q(weakDark))
  await choose('Tema', 'light')
  await soon(async () => (await color('html')) === FRAME)

  // Configurações do cofre
  await choose('Fonte das notas', 'serifa')
  await choose('Largura do texto', 'larga')
  check('grava no cofre e mantém o que não conhece', (await soon(() => saved().lineWidth === 'larga' && saved().font === 'serifa')) && saved().doFuturo?.x === 1, read('.mynotion/settings.json'))
  await choose('Pasta de anexos', '/Pasta')
  await soon(() => saved().attachmentsFolder === 'Pasta')
  check('os anexos vão para a pasta escolhida', (await attach('a.bin')) === 'Pasta/a.bin' && existsSync(at('Pasta/a.bin')))
  await choose('Pasta de anexos', '/')
  await soon(() => saved().attachmentsFolder === '')
  check('ou para a raiz do cofre', (await attach('b.bin')) === 'b.bin')
  await choose('Pasta de anexos', '/Pasta')
  await choose('Criar notas novas', '/Pasta/Entrada')
  await soon(() => saved().newNotesFolder === 'Pasta/Entrada' && saved().attachmentsFolder === 'Pasta')
  await hide()
  await open('Nota')
  check('a fonte e a largura valem na nota', (await color('.cm-scroller', 'fontFamily')).startsWith('Georgia') && (await color('.cm-content', 'maxWidth')) === '1008px')
  win.setBounds({ width: 1800, height: 800 })
  const gaps = () => run(`(() => { const [a, b] = ['.editor', '.cm-content'].map((s) => document.querySelector(s).getBoundingClientRect()); return [b.left - a.left, a.right - b.right, b.width] })()`)
  check('numa janela larga, o texto fica no centro', await soon(async () => { const [left, right, width] = await gaps(); return left > 100 && Math.abs(left - right) <= 20 && Math.round(width) === 1008 }), q(await gaps()))
  key('n', ['control'])
  await fill('Nova')
  check('a nota nova vai para a pasta escolhida', await soon(() => existsSync(at('Pasta/Entrada/Nova.md'))))
  await menuOf('Vazia')
  await click('Nova nota')
  await fill('Aqui')
  check('mas pelo menu de uma pasta fica nela', await soon(() => existsSync(at('Vazia/Aqui.md'))))

  // Pastas renomeadas e links
  await run(`window.mynotion.move('Pasta', 'Arquivo')`)
  check('renomear a pasta corrige as configurações', saved().attachmentsFolder === 'Arquivo' && saved().newNotesFolder === 'Arquivo/Entrada', read('.mynotion/settings.json'))
  check('o link foi atualizado', await soon(() => read('Nota.md').includes('[[Arquivo/Alvo]]')), read('Nota.md'))
  await show()
  check('a tela mostra a pasta renomeada', (await run(`${control('Pasta de anexos')}.value`)) === '/Arquivo')
  await toggle('Atualizar links')
  await soon(() => saved().updateLinks === false)
  await run(`window.mynotion.move('Arquivo/Alvo.md', 'Alvo novo.md')`)
  await sleep(400)
  check('desligado, renomear não mexe nas notas', read('Nota.md').includes('[[Arquivo/Alvo]]') && existsSync(at('Alvo novo.md')))

  // Ortografia. Ligar de verdade baixaria os dicionários.
  check('a ortografia começa desligada', !session.defaultSession.isSpellCheckerEnabled())

  // Valores e arquivos errados
  const kept = read('.mynotion/settings.json')
  await run(`window.mynotion.saveVaultSettings({ attachmentsFolder: '../fora', font: 'x', newNotesFolder: '.git', lineWidth: 'constructor', inventado: 1 })`)
  check('valores inválidos são ignorados', q(saved()) === q(JSON.parse(kept)), read('.mynotion/settings.json'))
  writeFileSync(at('.mynotion/settings.json'), '{"font": "mono",')
  const broken = await run(`Promise.all([window.mynotion.vaultSettings().then((s) => s.attachmentsFolder), window.mynotion.saveVaultSettings({ font: 'mono' }).then(() => 'gravou', (e) => e.message)])`)
  check('um arquivo com erro não é sobrescrito', broken[0] === 'Anexos' && /tem um erro/.test(broken[1]) && read('.mynotion/settings.json') === '{"font": "mono",', q(broken))
  await toggle('Atualizar links')
  check('e a tela explica', await waitFor(`/tem um erro/.test(document.querySelector('dialog [role="alert"]')?.textContent)`, 'aviso').catch(() => false))
  writeFileSync(at('.mynotion/settings.json'), kept)
  check('tema inválido é recusado', (await run(`window.mynotion.setTheme('rosa').then(() => 'aceitou', () => 'recusou')`)) === 'recusou')

  // Atualização. Aqui o app não está instalado, então os avisos são simulados.
  const about = () => run(`document.querySelector('.settings [role="status"]').textContent`)
  check('fora do app instalado, não procura versões', (await about()) === 'Só o app instalado se atualiza.', await about())
  await toggle('Atualizar o app sozinho')
  check('dá para desligar a atualização', await soon(() => run(`window.mynotion.autoUpdate().then((on) => on === false)`)))
  await toggle('Atualizar o app sozinho')
  check('e ligar de novo', await soon(() => run(`window.mynotion.autoUpdate()`)))
  page.send('update:event', { step: 'downloading', version: '9.9.9', percent: 42 })
  check('mostra o progresso', await soon(async () => (await about()) === 'Baixando a versão 9.9.9: 42%'))
  page.send('update:event', { step: 'ready', version: '9.9.9' })
  check('o rodapé avisa que a versão está pronta', await soon(() => run(`document.querySelector('footer .update')?.textContent === 'Versão 9.9.9 pronta: reiniciar'`)))
  await run(`document.querySelector('footer .update').click()`)
  check('sem uma versão baixada, nada é instalado', await soon(() => run(`/Nenhuma atualização pronta/.test(document.querySelector('.notice')?.textContent)`)))
  page.send('update:event', { step: 'error', message: 'Sem conexão.' })
  await show()
  check('mostra o erro', (await about()) === 'Não deu para atualizar. Sem conexão.')

  // Sobre
  check('mostra a versão', await soon(() => run(`/mynotion \\d+\\.\\d+\\.\\d+/.test(document.querySelector('.settings').textContent)`)))
  await click('Licenças')
  check('mostra as licenças', await waitFor(`/react \\d/.test(document.querySelector('.licenses')?.textContent) && /better-sqlite3 \\d/.test(document.querySelector('.licenses').textContent)`, 'licenças').catch(() => false))
  await click('Voltar')
  await waitFor(`document.querySelector('.settings')`, 'voltar')
  await hide()
  await press('Configurações')
  check('o botão do rodapé abre as configurações', await waitFor(`document.querySelector('.settings')`, 'botão').catch(() => false))
  await hide()

  // Janela sem a barra do Windows. Os botões dela ficam sobre a interface e não podem cobrir nada.
  const covered = () => run(`(() => {
    const free = navigator.windowControlsOverlay.getTitlebarAreaRect()
    const under = [...document.querySelectorAll('button, [role=tab], input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.tabs') && r.right > free.right + 1 && r.top < free.bottom - 1 })
    const tabs = document.querySelector('.tabs').getBoundingClientRect()
    return { visible: navigator.windowControlsOverlay.visible, buttons: Math.round(innerWidth - free.right), under: under.map((e) => e.ariaLabel || e.textContent), tabs: tabs.right <= free.right + 1 }
  })()`)
  const clear = async (name) => check(name, await soon(async () => { const c = await covered(); return c.visible && c.buttons > 60 && !c.under.length && c.tabs }), q(await covered()))
  const region = (selector) => run(`getComputedStyle(document.querySelector(${q(selector)})).webkitAppRegion`)
  win.setBounds({ width: 900, height: 640 })
  check('a janela não tem a barra do Windows', win.getContentBounds().height >= 632, q([win.getBounds(), win.getContentBounds()]))
  const hasRight = () => run(`!!document.querySelector('aside.right')`)
  if (await hasRight()) await press('Painel direito')
  await clear('minimizar, maximizar e fechar não cobrem nada')
  await press('Painel direito')
  await waitFor(`document.querySelector('aside.right')`, 'painel direito')
  await clear('nem com o painel direito aberto')
  page.setZoomFactor(0.6)
  await sleep(200)
  await clear('nem com o zoom diminuído')
  page.setZoomFactor(1.5)
  await sleep(200)
  await clear('nem com o zoom aumentado')
  page.setZoomFactor(1)
  check('a linha das abas arrasta a janela', (await region('.tab-row')) === 'drag' && (await region('.tab')) === 'no-drag' && (await region('.tab-row > button')) === 'no-drag')
  await show()
  check('com um diálogo aberto, não', (await region('.tab-row')) === 'no-drag')
  await hide()
  await press('Painel direito')
  await sleep(200)
  check('sem erros no console', !errors.length, errors.join(' | '))
}

main()
  .catch((error) => {
    failures++
    console.log(`FALHA ${error.stack}`)
  })
  .finally(async () => {
    const { app, BrowserWindow } = require('electron')
    // Fecha como o usuário fecharia, para a posição da janela ser guardada.
    app.once('will-quit', (event) => {
      event.preventDefault()
      app.exit(failures ? 1 : 0)
    })
    BrowserWindow.getAllWindows()[0]?.close()
  })
