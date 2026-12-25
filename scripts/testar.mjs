// Testes do app inteiro, num cofre temporário. Uso: npm test. Para rodar só um: node scripts/testar.mjs arquivos
import { spawnSync } from 'node:child_process'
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

let failed = 0
for (const [script, root] of [['testar-app.cjs', vault], ['testar-arquivos.cjs', organize]]) {
  if (process.argv[2] && script !== `testar-${process.argv[2]}.cjs`) continue
  const result = spawnSync(electron, [join(here, script)], {
    stdio: ['ignore', 'inherit', 'ignore'],
    timeout: 90_000,
    env: { ...process.env, MYNOTION_COFRE: root, MYNOTION_DADOS: join(base, `dados-${script}`) }
  })
  if (result.status !== 0) failed++
}
// A pasta foi criada por este script. Se algo falhou, ela fica para investigar.
if (!failed) rmSync(base, { recursive: true, force: true, maxRetries: 5 })
else console.log(`Arquivos do teste em ${base}`)
process.exit(failed ? 1 : 0)
