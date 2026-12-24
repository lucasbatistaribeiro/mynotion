const { readdirSync, readFileSync, statSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep } = require('./driver.cjs')

const phase = process.argv.at(-1)
const began = Number(process.env.INICIO)
const since = () => Date.now() - began
const report = (name, value) => console.log(`${name.padEnd(52)} ${value}`)
const stats = (list) => {
  const s = [...list].sort((a, b) => a - b)
  const at = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))]
  return { n: s.length, median: at(0.5), p95: at(0.95), max: s.at(-1) }
}
const show = (list) => {
  const { n, median, p95, max } = stats(list)
  return `mediana ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, pior ${max.toFixed(1)} ms (${n})`
}

const memory = (app) => {
  const mb = (m) => Math.round((m.memory.privateBytes ?? m.memory.workingSetSize) / 1024)
  const all = app.getAppMetrics()
  return `${all.reduce((sum, m) => sum + mb(m), 0)} MB (${all.map((m) => `${m.name ?? m.type} ${mb(m)}`).join(', ')})`
}

async function openings(t) {
  await t.waitFor(`document.querySelectorAll('.row').length > 0`, 'árvore', 60_000)
  const tree = since()
  await t.ready()
  report(phase === 'primeira' ? 'Primeira abertura: árvore pronta' : 'Reabrir: árvore pronta', `${tree} ms desde o início do processo`)
  report('  índice conferido', `${since()} ms (${await t.text('.index-status')})`)
}

/** Tempo entre a tecla e o quadro desenhado. */
async function typing(t, name) {
  await t.run(`window.lat = []; window.addEventListener('keydown', window.onLat ??= (e) => { const s = e.timeStamp; requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => lat.push(performance.now() - s); c.port2.postMessage(0) }) }, true); 0`)
  await t.type('texto digitado durante a medicao do editor '.repeat(2), 50)
  await sleep(200)
  report(name, show(await t.run('window.lat')))
}

/** Intervalo entre quadros enquanto o mouse rola. */
async function frames(t, name, modifiers, steps) {
  await t.run(`window.fr = []; window.go = true; (() => { let last; const f = (now) => { if (last) fr.push(now - last); last = now; if (go) requestAnimationFrame(f) }; requestAnimationFrame(f) })(); 0`)
  for (const [deltaX, deltaY] of steps) {
    t.page.sendInputEvent({ type: 'mouseWheel', x: 780, y: 420, deltaX, deltaY, canScroll: true, modifiers })
    await sleep(16)
  }
  await sleep(100)
  const list = await t.run('window.go = false; window.fr')
  const cards = await t.run(`document.querySelectorAll('.card').length`)
  report(name, `${show(list)}, ${list.filter((f) => f > 50).length} acima de 50 ms, ${cards} cartões na tela`)
}

async function usage(t) {
  await openings(t)
  report('Memória com o cofre aberto', memory(t.app))

  for (const query of ['cadeira', 'des', 'cadeira madeira projeto', 'memoria organizacao', 'Nota 04321', 'inexistente']) {
    const times = []
    let hits = 0
    for (let i = 0; i < 15; i++) {
      const r = await t.run(`(async () => { const s = performance.now(); const r = await window.mynotion.search(${JSON.stringify(query)}); return [performance.now() - s, r.hits.length] })()`)
      times.push(r[0])
      hits = r[1]
    }
    report(`Busca "${query}" (${hits} mostrados)`, show(times))
  }

  await t.open('Exemplos')
  await sleep(500)
  writeFileSync(join(__dirname, '../.tmp/editor.png'), (await t.page.capturePage()).toPNG())
  await t.run(`document.querySelector('.cm-scroller').scrollTop = 1e6`)
  await sleep(300)
  writeFileSync(join(__dirname, '../.tmp/editor-fim.png'), (await t.page.capturePage()).toPNG())

  const file = join(process.env.MYNOTION_COFRE, 'Nota de 5 MB.md')
  const original = readFileSync(file)
  let s = Date.now()
  await t.open('Nota de 5 MB')
  await t.waitFor(`document.querySelector('.lp-h1')`, 'nota grande')
  report('Abrir a nota de 5 MB', `${Date.now() - s} ms`)
  await typing(t, 'Digitar no começo da nota de 5 MB')
  s = Date.now()
  t.key('End', ['control'])
  await t.waitFor(`(() => { const e = document.querySelector('.cm-scroller'); return e.scrollTop + e.clientHeight > e.scrollHeight - 300 })()`, 'ir ao fim')
  report('Ir ao fim da nota de 5 MB', `${Date.now() - s} ms`)
  await t.waitFor(`document.querySelectorAll('.lp-h2').length > 0`, 'formatar o fim', 15_000).then(
    () => report('  formatação ao vivo aparece no fim', `${Date.now() - s} ms`),
    () => report('  formatação ao vivo aparece no fim', 'NÃO em 15 s')
  )
  await typing(t, 'Digitar no fim da nota de 5 MB')
  await t.waitFor(`document.querySelector('.save-status').textContent === 'Salvo'`, 'salvar')
  report('Memória com a nota de 5 MB', memory(t.app))

  s = Date.now()
  await t.open('Canvas de 500')
  await t.waitFor(`document.querySelectorAll('.card').length > 0`, 'canvas')
  report('Abrir o canvas de 500 cartões', `${Date.now() - s} ms`)
  await sleep(1500)
  const path = [...Array(40).fill([-40, 0]), ...Array(40).fill([40, 0]), ...Array(20).fill([0, -40]), ...Array(20).fill([0, 40])]
  await frames(t, 'Mover com o canvas inteiro na tela', [], path)
  await frames(t, 'Aproximar', ['control'], Array(50).fill([0, 25]))
  await sleep(500)
  writeFileSync(join(__dirname, '../.tmp/canvas.png'), (await t.page.capturePage()).toPNG())
  await frames(t, 'Mover de perto', [], path)
  await frames(t, 'Afastar', ['control'], Array(50).fill([0, -25]))
  await sleep(500)
  writeFileSync(join(__dirname, '../.tmp/canvas-longe.png'), (await t.page.capturePage()).toPNG())
  report('Memória com o canvas', memory(t.app))
  report('Erros no console', t.errors.length ? t.errors.join(' | ') : 'nenhum')
  writeFileSync(file, original) // devolve a nota de teste ao estado inicial
}

async function main() {
  const t = await start()
  await (phase === 'uso' ? usage(t) : openings(t))
  if (phase === 'primeira') {
    const folder = join(process.env.MYNOTION_DADOS, 'indices')
    const size = readdirSync(folder).reduce((sum, f) => sum + statSync(join(folder, f)).size, 0)
    report('  tamanho do índice', `${(size / 1048576).toFixed(0)} MB`)
  }
  t.win.close()
}
main().catch((error) => {
  console.error(error)
  process.exit(1)
})
