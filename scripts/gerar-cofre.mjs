// Gera um cofre fictício para os testes da fase 0. Uso: node scripts/gerar-cofre.mjs [pasta] [notas]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

const root = resolve(process.argv[2] ?? '.tmp/cofre-teste')
const total = Number(process.argv[3] ?? 10_000)
const marker = join(root, '.gerado-pelo-mynotion')
if (existsSync(root)) {
  if (existsSync(marker) && readFileSync(marker, 'utf8') === String(total)) {
    console.log(`Cofre de teste já existe: ${root}`)
    process.exit(0)
  }
  console.error(`${root} já existe e não é este cofre de teste. Escolha outra pasta.`)
  process.exit(1)
}

// Sorteio fixo: o cofre sai sempre igual.
let seed = 42
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
const pick = (list) => list[Math.floor(random() * list.length)]
const words =
  'design cadeira madeira projeto memória cidade livro ideia processo forma função história pessoa material cor luz espaço tempo trabalho organização sistema nota pesquisa desenho indústria produto arte arquitetura ação conexão método cérebro leitura escrita imagem teoria prática detalhe conceito referência'.split(' ')
const folders = ['00 Inbox', '01 Biografias', '02 Movimentos', '03 Projetos', '04 Livros', '05 Conceitos', '06 Diário', '99 Meta']
const sentence = () => {
  const text = Array.from({ length: 8 + Math.floor(random() * 10) }, () => pick(words)).join(' ')
  return `${text[0].toUpperCase()}${text.slice(1)}.`
}
const paragraph = () => Array.from({ length: 3 + Math.floor(random() * 4) }, sentence).join(' ')
const name = (i) => `Nota ${String(i).padStart(5, '0')}`
const link = () => `[[${name(Math.floor(random() * total))}]]`

const note = (i) => `---
tipo: ${pick(['biografia', 'projeto', 'livro', 'conceito'])}
criada: 2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}
tags:
  - ${pick(words)}
  - ${pick(words)}
---

# ${name(i)}

${paragraph()} Veja também ${link()} e ${link()}.

## ${pick(words)}

- **${pick(words)}**: ${sentence()}
- *${pick(words)}*: ${sentence()}
- [ ] ${sentence()} #${pick(words)}

${Array.from({ length: 1 + Math.floor(random() * 5) }, paragraph).join('\n\n')}
`

function png(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width)
  head.writeUInt32BE(height, 4)
  head.set([8, 2], 8)
  const line = width * 3 + 1
  const rows = Buffer.alloc(height * line)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) rows.set([120 + x / 4, 90 + y / 3, 200], y * line + 1 + x * 3)
  const magic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([magic, chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

const big = () => {
  const parts = []
  for (let size = 0, i = 1; size < 5 * 1024 * 1024; i++) {
    const part = `## Seção ${i}\n\n${paragraph()} **${pick(words)}** e ${link()}.\n\n- ${sentence()}\n- ${sentence()}\n\n`
    size += Buffer.byteLength(part)
    parts.push(part)
  }
  return `# Nota de 5 MB\n\n${parts.join('')}`
}

const canvas = (count) => {
  const columns = 25
  const nodes = Array.from({ length: count }, (_, i) => {
    const box = { id: `n${i}`, x: (i % columns) * 480, y: Math.floor(i / columns) * 460, width: 400, height: 380 }
    if (i % 5 === 0) return { ...box, type: 'text', text: `# Ideia ${i}\n\n${sentence()}`, color: String(1 + (i % 6)) }
    if (i % 25 === 1) return { ...box, type: 'file', file: 'Anexos/imagem.png' }
    return { ...box, type: 'file', file: `${folders[i % folders.length]}/${name(i)}.md` }
  })
  const edges = nodes.slice(1).map((n, i) => ({ id: `e${i}`, fromNode: `n${i}`, fromSide: 'right', toNode: n.id, toSide: 'left' }))
  nodes.unshift({ id: 'g1', type: 'group', label: 'Grupo de teste', x: -40, y: -60, width: 1420, height: 920 })
  return JSON.stringify({ nodes, edges }, null, '\t')
}

for (const folder of [...folders, 'Anexos']) mkdirSync(join(root, folder), { recursive: true })
for (let i = 0; i < total; i++) writeFileSync(join(root, folders[i % folders.length], `${name(i)}.md`), note(i))
writeFileSync(join(root, 'Anexos/imagem.png'), png(400, 300))
writeFileSync(join(root, 'Nota de 5 MB.md'), big())
writeFileSync(join(root, 'Canvas de 500.canvas'), canvas(500))
writeFileSync(
  join(root, 'Exemplos.md'),
  `---
tipo: exemplo
tags: [teste]
---

# Título 1

## Título 2

Texto com **negrito**, *itálico*, \`código\`, ~~riscado~~ e um link para [[Nota 00001]] ou [[Nota 00002|com outro nome]].
Também um [link da web](https://jsoncanvas.org/) e uma #tag.

- Item
- [ ] Tarefa aberta
- [x] Tarefa feita

1. Primeiro
2. Segundo

> Uma citação

![[imagem.png]]

![Descrição](Anexos/imagem.png)

| Nome | Ano | Material |
|---|---|---|
| Cadeira nº 14 | 1859 | Madeira |
| Wassily | 1925 | Aço |

\`\`\`js
const x = 1
\`\`\`
`
)
writeFileSync(marker, String(total))
console.log(`${total} notas em ${root}`)
