/** A capa da nota: uma propriedade com o link de uma imagem do cofre. */
import { addProperty, type Property, readProperties, removeProperty, setProperty } from './properties'

/** A primeira é a que o app escreve. As outras são comuns em cofres do Obsidian. */
const KEYS = ['capa', 'cover', 'banner']
const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i
const isKey = (key: string) => KEYS.includes(key.toLowerCase())

export interface Cover {
  key: string
  /** O arquivo, como está escrito no link. */
  target: string
}

export function coverOf(items: Property[]): Cover | null {
  for (const { key, value } of items) {
    if (!isKey(key) || typeof value !== 'string') continue
    const text = value.trim()
    const target = /^!?\[\[([^\]|#]+)[^\]]*\]\]$/.exec(text)?.[1].trim() ?? text
    // Imagens da internet não são carregadas.
    if (IMAGE.test(target) && !/^[a-z]+:/i.test(target)) return { key, target }
  }
  return null
}

/** O YAML com a capa nova, ou null se ele não pode ser mudado. */
export function setCover(yaml: string, link: string): string | null {
  const items = readProperties(yaml)
  if (!items) return null
  const old = items.find((item) => item.key === coverOf(items)?.key) ?? items.find((item) => isKey(item.key))
  if (old && old.type !== 'other') return setProperty(yaml, old.key, link, 'text')
  const base = old ? removeProperty(yaml, old.key) : yaml
  const key = old?.key ?? KEYS[0]
  const added = base === null ? null : addProperty(base, key, 'text')
  return added === null ? null : setProperty(added, key, link, 'text')
}

const FRONT = /^\uFEFF?---\r?\n((?:(?!---[ \t]*\r?(?:\n|$)).*\r?\n)*)---[ \t]*(?:\r?\n|$)/

/** Aplica uma mudança ao YAML de uma nota, já só com "\n". Devolve null se ela não é possível. */
export function changeNote(text: string, change: (yaml: string) => string | null): string | null {
  const match = FRONT.exec(text)
  const body = match ? text.slice(match[0].length) : text
  const yaml = change(match?.[1] ?? '')
  if (yaml === null) return null
  return yaml.trim() ? `---\n${yaml}---\n${body}` : body
}

/** As propriedades e o texto de uma nota. As propriedades são null se o YAML tem um erro. */
export function splitNote(text: string): { items: Property[] | null; body: string } {
  const match = FRONT.exec(text)
  if (!match) return { items: [], body: text }
  return { items: readProperties(match[1].replaceAll('\r\n', '\n')), body: text.slice(match[0].length) }
}
