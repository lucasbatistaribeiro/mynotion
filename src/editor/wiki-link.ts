import type { MarkdownConfig } from '@lezer/markdown'

const OPEN = 91 // [
const BANG = 33 // !

/** Reconhece [[nota]], [[nota|texto]] e ![[imagem.png]]. */
export const wikiLink: MarkdownConfig = {
  defineNodes: ['WikiLink', 'WikiEmbed'],
  parseInline: [
    {
      name: 'WikiLink',
      before: 'Link',
      parse(cx, next, pos) {
        const embed = next === BANG
        const start = embed ? pos + 1 : pos
        if (cx.char(start) !== OPEN || cx.char(start + 1) !== OPEN) return -1
        const match = /^\[\[[^[\]\n]+\]\]/.exec(cx.slice(start, Math.min(cx.end, start + 500)))
        if (!match) return -1
        return cx.addElement(cx.elt(embed ? 'WikiEmbed' : 'WikiLink', pos, start + match[0].length))
      }
    }
  ]
}
