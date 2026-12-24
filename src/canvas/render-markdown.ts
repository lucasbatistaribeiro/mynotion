import DOMPurify from 'dompurify'
import { marked } from 'marked'

const LIMIT = 4000

/** HTML limpo para mostrar uma nota num cartão. Mostra só o começo de notas longas. */
export function renderMarkdown(text: string) {
  const body = text
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '')
    .slice(0, LIMIT)
    .replace(/!?\[\[(?:[^\]|\n]*\|)?([^\]\n]+)\]\]/g, '$1')
  const html = marked.parse(body, { async: false, gfm: true })
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['img', 'style', 'form', 'button'], FORBID_ATTR: ['style'] })
}
