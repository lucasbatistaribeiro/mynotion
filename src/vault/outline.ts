export interface Heading {
  level: number
  text: string
  /** Onde a linha começa no texto. */
  pos: number
}

/** Os títulos com # de uma nota, fora de blocos de código e das propriedades. */
export function outline(text: string): Heading[] {
  const found: Heading[] = []
  const front = /^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/.exec(text)
  let fence = ''
  for (let pos = front?.[0].length ?? 0; pos < text.length; ) {
    let end = text.indexOf('\n', pos)
    if (end < 0) end = text.length
    const first = text.slice(pos, pos + 4).trimStart()[0]
    if (first === '#' || first === '`' || first === '~') {
      const line = text.slice(pos, end)
      const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
      if (fence) {
        if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = ''
      } else if (mark) {
        // Crases na mesma linha são código no meio do texto, não um bloco.
        if (mark[1][0] === '~' || !mark[2].includes('`')) fence = mark[1]
      } else {
        const heading = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line)
        if (heading?.[2]) found.push({ level: heading[1].length, text: plainText(heading[2]), pos })
      }
    }
    pos = end + 1
  }
  return found
}

const plainText = (text: string) =>
  text
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`|\*)(.+?)\1/g, '$2')

/** Palavras e caracteres do texto, sem as propriedades. */
export function countWords(text: string) {
  const start = /^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/.exec(text)?.[0].length ?? 0
  let words = 0
  let inside = false
  let characters = 0
  for (let i = start; i < text.length; i++) {
    const code = text.charCodeAt(i)
    const space = code === 32 || code === 10 || code === 9 || code === 160
    if (!space && !inside) words++
    inside = !space
    if (code !== 10) characters++
  }
  return { words, characters }
}
