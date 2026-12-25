import { parse } from 'yaml'
import { wikiLinks } from '../src/vault/links'

export interface ParsedNote {
  body: string
  links: Set<string>
  tags: Set<string>
  props: [string, string][]
}

const asText = (value: unknown) => (typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value))

export function parseNote(raw: string): ParsedNote {
  const text = raw.replace(/^\uFEFF/, '')
  const front = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  const body = front ? text.slice(front[0].length) : text
  const props: [string, string][] = []
  const tags = new Set<string>()

  if (front) {
    try {
      const data: unknown = parse(front[1])
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const [key, value] of Object.entries(data)) {
          for (const item of Array.isArray(value) ? value : [value]) {
            if (item === null || item === undefined) continue
            props.push([key, asText(item)])
            if (key === 'tags') tags.add(asText(item).replace(/^#/, '').toLowerCase())
          }
        }
      }
    } catch {
      // Propriedades com erro de digitação não impedem a busca no texto.
    }
  }

  const prose = body.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '')
  for (const m of prose.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) tags.add(m[1].toLowerCase())
  return { body, links: wikiLinks(text), tags, props }
}

/** Um canvas liga às notas dos cartões e às citadas nos textos. */
export function parseCanvasFile(raw: string): ParsedNote {
  const links = new Set<string>()
  const texts: string[] = []
  try {
    for (const node of JSON.parse(raw).nodes ?? []) {
      if (typeof node?.file === 'string') links.add(node.file)
      if (typeof node?.text !== 'string') continue
      texts.push(node.text)
      for (const link of wikiLinks(node.text)) links.add(link)
    }
  } catch {
    // Um canvas com erro entra no índice só pelo nome.
  }
  return { body: texts.join('\n\n'), links, tags: new Set(), props: [] }
}
