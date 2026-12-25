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
      `(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().replace(/^[▸▾]/, '').replace(/\\.canvas$/, '') === ${JSON.stringify(label)}); b?.click(); return !!b })()`,
      `botão ${label}`
    )
  const key = (keyCode, modifiers = []) => {
    page.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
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
    await waitFor(`document.querySelector('header')?.textContent.startsWith(${JSON.stringify(name)})`, `abrir ${name}`)
  }
  const ready = () => waitFor(`/lidos em/.test(document.querySelector('.index-status')?.textContent)`, 'índice', 120_000)
  page.focus()
  return { app, win, page, errors, run, text, waitFor, click, key, type, open, ready }
}

module.exports = { start, sleep, until }
