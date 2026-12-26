/**
 * Propriedades do topo da nota. Cada mudança reescreve só a propriedade alterada:
 * o resto do YAML, com comentários e formatação, fica igual.
 *
 * O texto aqui é o que está entre as duas linhas ---, com a quebra de linha no fim.
 */
import { type Document, isMap, isScalar, isSeq, type Pair, parseDocument, Scalar } from 'yaml'

export const TYPES = { text: 'Texto', list: 'Lista', number: 'Número', check: 'Caixa de seleção', date: 'Data' }
export type PropertyType = keyof typeof TYPES
export type PropertyValue = string | string[] | number | boolean | null

export interface Property {
  key: string
  /** 'other' só pode ser editado como texto, como um objeto dentro de outro. */
  type: PropertyType | 'other'
  value: PropertyValue
}
interface Found extends Property {
  start: number
  end: number
  keyEnd: number
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
/** Sem valor, estas continuam sendo listas. */
const LISTS = new Set(['tags', 'aliases'])

function read(node: unknown, key: string): Pick<Property, 'type' | 'value'> {
  if (node === null || (isScalar(node) && node.value === null)) return LISTS.has(key) ? { type: 'list', value: [] } : { type: 'text', value: null }
  if (isSeq(node) && node.items.every((item) => isScalar(item) && !String(item.value).includes('\n'))) {
    return { type: 'list', value: node.items.map((item) => String((item as Scalar).value ?? '')) }
  }
  if (isScalar(node) && !node.anchor) {
    const { value } = node
    if (typeof value === 'boolean') return { type: 'check', value }
    if (typeof value === 'number') return { type: 'number', value }
    if (typeof value === 'string' && !value.includes('\n')) {
      // Entre aspas, uma data é só um texto.
      return { type: node.type === 'PLAIN' && DATE.test(value) ? 'date' : 'text', value }
    }
  }
  return { type: 'other', value: null }
}

function find(yaml: string): Found[] | null {
  const doc = parseDocument(yaml)
  if (doc.errors.length) return null
  if (doc.contents === null) return []
  if (!isMap(doc.contents) || doc.contents.flow) return null
  const pairs = doc.contents.items
  const starts = pairs.map(({ key }) => (isScalar(key) && key.range ? key.range[0] : -1))
  // Uma chave fora do começo da linha é um caso que não vale a pena arriscar.
  if (starts.some((start) => start < 0 || (start > 0 && yaml[start - 1] !== '\n'))) return null
  return pairs.map((pair, i) => {
    const node = pair.key as Scalar
    const key = String(node.value)
    // Comentários e linhas vazias entre duas propriedades não são de nenhuma.
    const block = yaml.slice(starts[i], starts[i + 1] ?? yaml.length).replace(/\n(?:(?:#.*|[ \t]*)(?:\n|$))+$/, '\n')
    return { key, ...read(pair.value, key), start: starts[i], end: starts[i] + block.length, keyEnd: node.range![1] }
  })
}

/** null se o YAML tem um erro ou um formato que o painel não edita. */
export const readProperties = (yaml: string): Property[] | null =>
  find(yaml)?.map(({ key, type, value }) => ({ key, type, value })) ?? null

const print = (doc: Document, before = '') => {
  const text = doc.toString({ lineWidth: 0, nullStr: '', flowCollectionPadding: false, indentSeq: !/\n- /.test(before) })
  return `${text.replace(/[ \t]+$/gm, '').trimEnd()}\n`
}

function newNode(doc: Document, value: PropertyValue, type: PropertyType) {
  const node = doc.createNode(value)
  if (isScalar(node) && typeof value === 'string' && DATE.test(value)) node.type = type === 'date' ? 'PLAIN' : 'QUOTE_DOUBLE'
  return node
}

const checked = (yaml: string) => (find(yaml) ? yaml : null)
const splice = (yaml: string, start: number, end: number, text: string) => checked(yaml.slice(0, start) + text + yaml.slice(end))

/** As funções abaixo devolvem o YAML novo, ou null se a mudança não é possível. */

export function setProperty(yaml: string, key: string, value: PropertyValue, type: PropertyType): string | null {
  const old = find(yaml)?.find((item) => item.key === key)
  if (!old || old.type === 'other') return null
  const block = yaml.slice(old.start, old.end)
  const doc = parseDocument(block)
  if (doc.errors.length || !isMap(doc.contents)) return null
  const pair = doc.contents.items[0] as Pair
  const before = pair.value
  if (Array.isArray(value) && isSeq(before)) {
    // Os itens que ficam continuam como foram escritos.
    const left = [...(before.items as Scalar[])]
    before.items = value.map((text) => {
      const at = left.findIndex((item) => String(item.value ?? '') === text)
      return at < 0 ? doc.createNode(text) : left.splice(at, 1)[0]
    })
  } else {
    const node = newNode(doc, value, type)
    if (isScalar(before) && isScalar(node)) {
      node.comment = before.comment
      if (typeof value === 'string' && typeof before.value === 'string' && node.type === undefined && before.type?.startsWith('QUOTE')) node.type = before.type
    }
    pair.value = node
  }
  return splice(yaml, old.start, old.end, print(doc, block))
}

export function addProperty(yaml: string, key: string, type: PropertyType): string | null {
  const known = find(yaml)
  if (!known || known.some((item) => item.key === key)) return null
  const doc = parseDocument('')
  doc.contents = doc.createNode({ [key]: type === 'list' ? [] : type === 'check' ? false : null }) as never
  return checked((yaml && !yaml.endsWith('\n') ? `${yaml}\n` : yaml) + print(doc))
}

/** Muda o valor, criando a propriedade se a nota ainda não a tem. */
export function putProperty(yaml: string, key: string, value: PropertyValue, type: PropertyType): string | null {
  const known = find(yaml)?.some((item) => item.key === key)
  const added = known ? yaml : addProperty(yaml, key, type)
  return added === null ? null : setProperty(added, key, value, type)
}

export function renameProperty(yaml: string, key: string, name: string): string | null {
  const known = find(yaml)
  const old = known?.find((item) => item.key === key)
  if (!old || known!.some((item) => item.key === name)) return null
  const doc = parseDocument('')
  doc.contents = doc.createNode({ [name]: 0 }) as never
  return splice(yaml, old.start, old.keyEnd, print(doc).replace(/: 0\n$/, ''))
}

export function removeProperty(yaml: string, key: string): string | null {
  const old = find(yaml)?.find((item) => item.key === key)
  return old ? splice(yaml, old.start, old.end, '') : null
}

/** O valor em outro tipo, ou undefined se ele se perderia. */
export function convert(value: PropertyValue, type: PropertyType): PropertyValue | undefined {
  const text = Array.isArray(value) ? value.join(', ') : value === null ? '' : String(value)
  if (type === 'text') return text || null
  if (type === 'list') return Array.isArray(value) ? value : text ? [text] : []
  if (type === 'check') return text === '' ? false : text === 'true' ? true : text === 'false' ? false : undefined
  if (!text) return null
  if (type === 'number') return Number.isFinite(Number(text)) ? Number(text) : undefined
  return DATE.test(text) ? text : undefined
}
