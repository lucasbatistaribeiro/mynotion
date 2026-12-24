import { parse } from 'yaml'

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
  const links = new Set<string>()
  for (const m of prose.matchAll(/\[\[([^\]|#\n]+)[^\]\n]*\]\]/g)) links.add(m[1].trim())
  return { body, links, tags, props }
}
