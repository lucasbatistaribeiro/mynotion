// Testes do app inteiro, num cofre temporário. Uso: npm test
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

const result = spawnSync(electron, [join(here, 'testar-app.cjs')], {
  stdio: 'inherit',
  timeout: 90_000,
  env: { ...process.env, MYNOTION_COFRE: vault, MYNOTION_DADOS: join(base, 'dados') }
})
// A pasta foi criada por este script. Se algo falhou, ela fica para investigar.
if (result.status === 0) rmSync(base, { recursive: true, force: true, maxRetries: 5 })
else console.log(`Arquivos do teste em ${base}`)
process.exit(result.status ?? 1)
