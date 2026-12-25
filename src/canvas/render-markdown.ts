import DOMPurify from 'dompurify'
import { marked } from 'marked'

const LIMIT = 4000

/** HTML limpo para mostrar um texto num cartão. Mostra só o começo dos longos. */
export function renderMarkdown(text: string) {
  const body = text
    .slice(0, LIMIT)
    .replace(/!?\[\[(?:[^\]|\n]*\|)?([^\]\n]+)\]\]/g, '$1')
  const html = marked.parse(body, { async: false, gfm: true })
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['img', 'style', 'form', 'button'], FORBID_ATTR: ['style'] })
}
