/** O editor trabalha só com "\n". Estas funções devolvem ao arquivo o que era dele. */

const BOM = '\uFEFF'

function split(raw: string) {
  const lines: string[] = []
  const breaks: string[] = []
  let start = 0
  for (const m of raw.matchAll(/\r\n|\r|\n/g)) {
    lines.push(raw.slice(start, m.index))
    breaks.push(m[0])
    start = m.index + m[0].length
  }
  lines.push(raw.slice(start))
  return { lines, breaks }
}

export const toEditor = (raw: string) => (raw.startsWith(BOM) ? raw.slice(1) : raw).replace(/\r\n?/g, '\n')

/** Junta o texto editado ao original: BOM e quebras das linhas que não mudaram ficam como estavam. */
export function toFile(original: string, edited: string): string {
  const bom = original.startsWith(BOM) ? BOM : ''
  const body = original.slice(bom.length)
  if (!body.includes('\r')) return bom + edited

  const old = split(body)
  const lines = edited.split('\n')
  const crlf = old.breaks.filter((b) => b === '\r\n').length
  const usual = crlf * 2 >= old.breaks.length ? '\r\n' : '\n'

  const shared = Math.min(old.lines.length, lines.length)
  let head = 0
  while (head < shared && old.lines[head] === lines[head]) head++
  let tail = 0
  while (tail < shared - head && old.lines[old.lines.length - 1 - tail] === lines[lines.length - 1 - tail]) tail++

  const offset = old.breaks.length - (lines.length - 1)
  let out = bom
  for (let i = 0; i < lines.length; i++) {
    out += lines[i]
    if (i === lines.length - 1) break
    if (i < head) out += old.breaks[i] ?? usual
    else if (i >= lines.length - 1 - tail) out += old.breaks[i + offset] ?? usual
    else out += usual
  }
  return out
}
