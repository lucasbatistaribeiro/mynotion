// Testes do app inteiro, num cofre temporário. Uso: npm test. Para rodar só um: node scripts/testar.mjs interface
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'

const here = dirname(fileURLToPath(import.meta.url))
const base = resolve(here, '../.tmp', `teste-${process.pid}`)
const vault = join(base, 'cofre')
mkdirSync(join(vault, 'Pasta'), { recursive: true })
mkdirSync(join(vault, '.obsidian'))
const files = {
  'CRLF.md': '\uFEFF# Título\r\n\r\nlinha  com espaços  \r\nsó LF\nfim\r\n',
  'LF.md': '* item\n+ outro\n\n\n| a|b |\n|--|:-:|\n|1|  2|\n',
  'Conflito.md': 'original\n',
  'Fechar.md': 'antes\n',
  'Organização.md': '---\ntags: [Teste]\n---\nA memória da organização liga a [[CRLF]].\n',
  'Pasta/Perigo.md': '<img src=x onerror="window.invadido=1"><script>window.invadido=2</script> texto',
  '.obsidian/app.json': '{}',
  'Quadro.canvas': JSON.stringify({
    versaoFutura: 7,
    nodes: [
      { id: 'a', type: 'text', text: 'Olá', x: 0, y: 0, width: 300, height: 200, campoNovo: { x: 1 } },
      { id: 'b', type: 'file', file: 'Pasta/Perigo.md', x: 400, y: 0, width: 300, height: 200 }
    ],
    edges: [{ id: 'e', fromNode: 'a', toNode: 'b', outroCampo: true }]
  })
}
for (const [name, text] of Object.entries(files)) writeFileSync(join(vault, name), text)
writeFileSync(join(vault, 'Latin1.md'), Buffer.from([0x6e, 0xe3, 0x6f]))
writeFileSync(join(base, 'segredo.md'), 'fora do cofre')


// Cofre dos testes de arquivos: links de vários jeitos para as mesmas notas.
const organize = join(base, 'cofre-arquivos')
for (const folder of ['Pasta/Sub', 'Vazia', '.obsidian']) mkdirSync(join(organize, folder), { recursive: true })
const linked = {
  'Alvo.md': 'alvo, cita a si mesma: [[Alvo]]\n',
  'Pasta/Gêmea.md': 'a de dentro\n',
  'Gêmea.md': 'a da raiz\n',
  'Pasta/Sub/Funda.md': 'funda\n',
  'Links.md':
    "\uFEFF---\r\nvê: '[[Alvo]]'\r\n---\r\n[[Alvo]] [[alvo#Parte|apelido]] ![[Alvo.md]] [[Outra que não existe]]\r\n`[[Alvo]]`\n\n```\n[[Alvo]]\n```\n\n| a |\n|---|\n| [[Alvo\\|x]] |\n[[Pasta/Sub/Funda]] [[Funda]] [[Gêmea]] [[Pasta/Gêmea]]\n",
  'Quadro.canvas':
    '{"nodes":[{"id":"1","type":"file","file":"Alvo.md","x":0,"y":0,"width":10,"height":10},\n  {"id":"2","type":"text","text":"diz \\"file\\": \\"Alvo.md\\" e [[Alvo]]","x":50,"y":0,"width":10,"height":10},{"id":"3","type":"file","file":"Pasta/Sub/Funda.md","x":0,"y":0,"width":10,"height":10}],"edges":[]}',
  'Foto.png': 'imagem'
}
for (const [name, text] of Object.entries(linked)) writeFileSync(join(organize, name), text)

// Cofres dos testes de interface.
const tabsVault = join(base, 'cofre-interface')
const otherVault = join(base, 'cofre-outro')
mkdirSync(join(tabsVault, 'Pasta'), { recursive: true })
mkdirSync(otherVault)
const interfaceFiles = {
  'A.md': 'nota a',
  'B.md': 'nota b',
  'C.md': 'nota c',
  'Longa.md': Array.from({ length: 400 }, (_, i) => `linha ${i}\n`).join(''),
  'Alvo.md': '---\ntags: [projeto]\n---\n[[Pasta/Igual]]\n',
  'Origem.md': '---\n# comentário\n---\n# Um\n[[Alvo]] [[Igual]] #projeto/casa\n\n```\n# código\n```\n\n## Dois **forte**\n### Três [[Alvo|link]] ##\n',
  'Igual.md': 'raiz',
  'Pasta/Igual.md': 'dentro',
  'Pasta/Memória da água.md': 'rio #projeto',
  'Quadro.canvas': '{"nodes":[{"id":"a","type":"text","text":"oi","x":0,"y":0,"width":300,"height":200}],"edges":[]}'
}
for (const [name, text] of Object.entries(interfaceFiles)) writeFileSync(join(tabsVault, name), text)
writeFileSync(join(otherVault, 'Do outro.md'), 'outro cofre')

// Cofre dos testes do editor.
const editorVault = join(base, 'cofre-editor')
mkdirSync(join(editorVault, 'Pasta'), { recursive: true })
const editorFiles = {
  'Props.md':
    "---\n# topo\ntítulo:   'Uma nota'  # comentário\nnota: 7\nlida: false\nquando: 2026-01-31\ntags:\n- um\n- dois # segundo\n\n# do objeto\nobjeto:\n  a: 1\nlink: \"[[Outra]]\"\n---\n# Corpo\n",
  'Quebrada.md': '---\na: [1\nb: 2\n---\ntexto\n',
  'Grudada.md': '---\na: b\n---',
  'Vazia.md': '',
  'Escrita.md': '',
  'Forma.md': '',
  'Anexo.md': '',
  'Água.md': '# Rio\n\n## Mar aberto\n#natureza\n',
  'Água parada.md': '',
  'Igual.md': '',
  'Pasta/Igual.md': ''
}
for (const [name, text] of Object.entries(editorFiles)) writeFileSync(join(editorVault, name), text)

/** Roda um teste no app e devolve o que ele escreveu. */
const play = (script, env) =>
  new Promise((done) => {
    const child = spawn(electron, [join(here, script)], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 90_000, env: { ...process.env, ...env } })
    let text = ''
    child.stdout.setEncoding('utf8').on('data', (part) => (text += part))
    child.on('close', (code) => done({ text, ok: code === 0 }))
  })
const data = (name) => join(base, `dados-${name}`)

const suites = {
  app: () => play('testar-app.cjs', { MYNOTION_COFRE: vault, MYNOTION_DADOS: data('app') }),
  arquivos: () => play('testar-arquivos.cjs', { MYNOTION_COFRE: organize, MYNOTION_DADOS: data('arquivos') }),
  editor: () => play('testar-editor.cjs', { MYNOTION_COFRE: editorVault, MYNOTION_DADOS: data('editor') }),
  async interface() {
    const env = { MYNOTION_OUTRO: otherVault, MYNOTION_DADOS: data('interface') }
    const first = await play('testar-interface.cjs', { ...env, MYNOTION_COFRE: tabsVault })
    if (!first.ok) return first
    // De novo, sem dizer qual é o cofre: o app precisa lembrar.
    const second = await play('testar-interface.cjs', { ...env, MYNOTION_COFRE: '', MYNOTION_ETAPA: '2' })
    return { text: first.text + second.text, ok: second.ok }
  }
}
// Cada bateria tem cofre e dados próprios, então rodam ao mesmo tempo.
const chosen = Object.entries(suites).filter(([name]) => !process.argv[2] || name === process.argv[2])
const results = await Promise.all(
  chosen.map(async ([name, suite]) => {
    const result = await suite()
    console.log(`\n${name}\n${result.text.trim()}`)
    return result.ok
  })
)
const failed = results.includes(false)
// A pasta foi criada por este script. Se algo falhou, ela fica para investigar.
if (!failed) rmSync(base, { recursive: true, force: true, maxRetries: 5 })
else console.log(`Arquivos do teste em ${base}`)
process.exit(failed ? 1 : 0)
