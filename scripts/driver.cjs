// Abre o app compilado e o controla como uma pessoa faria: teclado, mouse e tela.
const { app, BrowserWindow } = require('electron')
const { join } = require('node:path')

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function until(check, what, timeout = 8_000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error(`Tempo esgotado: ${what}`)
    await sleep(20)
  }
}

async function start() {
  // Sem isto, a página para de desenhar quando outra janela cobre a do teste, e o mouse simulado falha.
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  // A janela não aparece nem tira o foco de outro programa. Para ver o teste: MYNOTION_OCULTA=0.
  process.env.MYNOTION_OCULTA ??= '1'
  require(join(__dirname, '../out/main/main.js'))
  await app.whenReady()
  const win = await until(() => BrowserWindow.getAllWindows()[0], 'janela')
  const page = win.webContents
  const errors = []
  page.on('console-message', (event) => event.level === 'error' && errors.push(event.message))
  if (page.isLoading()) await new Promise((done) => page.once('did-finish-load', done))
  const run = (code) => page.executeJavaScript(code)
  const text = (selector) => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`)
  const waitFor = (code, what, timeout) => until(() => run(`!!(${code})`), what ?? code, timeout)
  const click = (label) =>
    waitFor(
      `(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().replace(/^[▸▾]/, '') === ${JSON.stringify(label)}); b?.click(); return !!b })()`,
      `botão ${label}`
    )
  const key = (keyCode, modifiers = []) => {
    page.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    // Um Enter de verdade também envia o caractere, que confirma formulários.
    if (keyCode === 'Return') page.sendInputEvent({ type: 'char', keyCode, modifiers })
    page.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
  }
  const type = async (value, gap = 0) => {
    for (const char of value) {
      page.sendInputEvent({ type: 'keyDown', keyCode: char })
      page.sendInputEvent({ type: 'char', keyCode: char })
      page.sendInputEvent({ type: 'keyUp', keyCode: char })
      if (gap) await sleep(gap)
    }
  }
  const open = async (name) => {
    await click(name)
    await waitFor(`document.querySelector('header .title')?.textContent === ${JSON.stringify(name)}`, `abrir ${name}`)
  }
  const ready = () => waitFor(`/lidos em/.test(document.querySelector('.index-status')?.textContent)`, 'índice', 60_000)
  // Seleciona o conteúdo do campo e escreve por cima.
  const fill = async (value, enter = true) => {
    await waitFor(`/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)`, 'campo aberto')
    // Teclas e texto chegam à página por caminhos diferentes, então cada passo espera o anterior.
    await run(`document.activeElement.select()`)
    await page.insertText(value)
    await waitFor(`document.activeElement.value === ${JSON.stringify(value)}`, `campo com ${value}`)
    if (enter) key('Return')
  }
  const menuOf = async (name) => {
    await waitFor(
      `(() => { const row = [...document.querySelectorAll('.row')].find((b) => b.textContent.replace(/^[▸▾]/, '') === ${JSON.stringify(name)}); if (!row) return false; const r = row.getBoundingClientRect(); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 40, clientY: r.y + 10 })); return true })()`,
      `menu de ${name}`
    )
    await waitFor(`document.querySelector('.menu')`, 'menu')
  }
  const press = (label) => waitFor(`(() => { const b = document.querySelector('button[aria-label=${JSON.stringify(label)}]'); b?.click(); return !!b })()`, label)
  /** Começa de novo com as capas ocultas nas páginas. */
  const hideCovers = async () => {
    await run(`localStorage.setItem('capas-ocultas', 'true')`)
    const loaded = new Promise((done) => page.once('did-finish-load', done))
    page.reload()
    await loaded
    await ready()
  }
  // A página se comporta como se tivesse o foco, sem a janela precisar dele.
  page.debugger.attach('1.3')
  await page.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (process.env.MYNOTION_OCULTA === '1') {
    win.on('show', () => errors.push('a janela do teste apareceu'))
    win.on('focus', () => errors.push('a janela do teste tomou o foco'))
  }
  return { app, win, page, errors, run, text, waitFor, click, key, type, open, ready, fill, menuOf, press, hideCovers }
}

module.exports = { start, sleep, until }
