/** Os filtros de uma base: a árvore do arquivo e as condições que a tela sabe mostrar em campos. */
import { isTrue, type Node, parseExpression, type Scope, type Value } from './expression'

export type Join = 'and' | 'or' | 'not'
/** Uma condição escrita, ou um grupo delas. */
export type Filter = string | Group
export interface Group {
  join: Join
  items: Filter[]
}

/** Lê o que está no arquivo. Sem filtros, um grupo vazio. */
export function readFilter(data: unknown): Group {
  const read = (data: unknown): Filter => {
    if (typeof data === 'string') return data
    if (typeof data === 'boolean') return String(data)
    if (typeof data !== 'object' || data === null) throw new Error('Os filtros desta base têm um formato que o app não conhece.')
    const groups = Object.entries(data).map(([join, items]): Group => {
      if (join !== 'and' && join !== 'or' && join !== 'not') throw new Error(`Os filtros desta base usam "${join}", que o app não conhece.`)
      return { join, items: (Array.isArray(items) ? items : items === null ? [] : [items]).map(read) }
    })
    return groups.length === 1 ? groups[0] : { join: 'and', items: groups }
  }
  if (data === undefined || data === null) return { join: 'and', items: [] }
  const filter = read(data)
  return typeof filter === 'string' ? { join: 'and', items: [filter] } : filter
}

/** Como o filtro é gravado. Um grupo vazio não precisa ficar no arquivo. */
export const writeFilter = (filter: Filter): unknown => (typeof filter === 'string' ? filter : { [filter.join]: filter.items.map(writeFilter) })

const parsed = new Map<string, Node | Error>()
/** A mesma condição vale para milhares de páginas, então é lida uma vez. */
export function read(text: string): Node | Error {
  let node = parsed.get(text)
  if (!node) {
    try {
      node = parseExpression(text)
    } catch (error) {
      node = error as Error
    }
    if (parsed.size > 500) parsed.clear()
    parsed.set(text, node)
  }
  return node
}

/** Verdadeiro se a página passa. Uma condição com erro não esconde nada, e o motivo vai para problems. */
export function passes(filter: Filter, scope: Scope, problems: Map<string, string>): boolean {
  const test = (filter: Filter): boolean | null => {
    if (typeof filter === 'string') {
      try {
        const node = read(filter)
        if (node instanceof Error) throw node
        return isTrue(node, scope)
      } catch (error) {
        problems.set(filter, (error as Error).message)
        return null
      }
    }
    const results = filter.items.map(test).filter((result) => result !== null)
    if (!results.length) return filter.items.length ? null : true
    return filter.join === 'and' ? results.every(Boolean) : filter.join === 'or' ? results.some(Boolean) : !results.some(Boolean)
  }
  return test(filter) ?? true
}

// Condições em campos

export type Kind = 'text' | 'number' | 'date' | 'list' | 'check' | 'folder' | 'tags'
export type Operator = 'has' | 'hasNot' | 'is' | 'not' | 'starts' | 'ends' | 'gt' | 'lt' | 'gte' | 'lte' | 'on' | 'off' | 'in' | 'out' | 'empty' | 'filled'
export interface Condition {
  /** 'file.name', 'note.status' ou 'formula.total'. */
  id: string
  op: Operator
  value: string
}

export const OPERATORS: Record<Kind, Partial<Record<Operator, string>>> = {
  text: { has: 'contém', hasNot: 'não contém', is: 'é', not: 'não é', starts: 'começa com', ends: 'termina com', empty: 'está vazio', filled: 'não está vazio' },
  number: { is: 'é igual a', not: 'é diferente de', gt: 'é maior que', lt: 'é menor que', gte: 'é pelo menos', lte: 'é no máximo', empty: 'está vazio', filled: 'não está vazio' },
  date: { is: 'é em', lt: 'é antes de', gt: 'é depois de', lte: 'é até', gte: 'é a partir de', empty: 'está vazia', filled: 'não está vazia' },
  list: { has: 'tem', hasNot: 'não tem', empty: 'está vazia', filled: 'não está vazia' },
  check: { on: 'está marcada', off: 'não está marcada' },
  folder: { in: 'fica em', out: 'não fica em' },
  tags: { has: 'tem', hasNot: 'não tem', empty: 'está vazia', filled: 'não está vazia' }
}
export const needsValue = (op: Operator) => !['on', 'off', 'empty', 'filled'].includes(op)
const SIGNS: Partial<Record<Operator, string>> = { is: '==', not: '!=', gt: '>', lt: '<', gte: '>=', lte: '<=' }

const split = (id: string) => [id.slice(0, id.indexOf('.')), id.slice(id.indexOf('.') + 1)] as const
const RESERVED = new Set(['file', 'note', 'formula', 'this', 'true', 'false', 'null', 'value', 'index', 'acc', 'values'])

/** O nome de uma propriedade dentro de uma expressão. */
export function codeOf(id: string): string {
  const [kind, name] = split(id)
  if (id === 'file.name') return 'file.basename'
  // Com a hora junto, nenhum arquivo seria de um dia inteiro.
  if (id === 'file.mtime' || id === 'file.ctime') return `${id}.date()`
  const simple = /^[A-Za-z_]\w*$/.test(name)
  if (kind === 'note') return simple && !RESERVED.has(name) ? name : `note[${JSON.stringify(name)}]`
  return simple ? `${kind}.${name}` : `${kind}[${JSON.stringify(name)}]`
}

export function writeCondition({ id, op, value }: Condition, kind: Kind): string {
  const code = codeOf(id)
  const text = JSON.stringify(value)
  if (op === 'in' || op === 'out') return `${op === 'out' ? '!' : ''}file.inFolder(${text})`
  if (id === 'file.tags' && (op === 'has' || op === 'hasNot')) return `${op === 'hasNot' ? '!' : ''}file.hasTag(${text})`
  if (op === 'empty' || op === 'filled') return `${op === 'filled' ? '!' : ''}${code}.isEmpty()`
  if (op === 'on' || op === 'off') return `${code} ${op === 'on' ? '==' : '!='} true`
  if (op === 'has' || op === 'hasNot') return `${op === 'hasNot' ? '!' : ''}${code}.contains(${text})`
  if (op === 'starts' || op === 'ends') return `${code}.${op}With(${text})`
  const literal = kind === 'date' ? `date(${text})` : kind === 'number' && value.trim() && Number.isFinite(Number(value)) ? String(Number(value)) : text
  return `${code} ${SIGNS[op]} ${literal}`
}

function idOf(node: Node): string | null {
  if (node.type === 'call' && node.of.type === 'field' && node.of.name === 'date' && !node.args.length) {
    const id = idOf(node.of.of)
    return id === 'file.mtime' || id === 'file.ctime' ? id : null
  }
  if (node.type === 'name') return RESERVED.has(node.name) ? null : `note.${node.name}`
  if ((node.type !== 'field' && node.type !== 'item') || node.of.type !== 'name') return null
  const name = node.type === 'field' ? node.name : node.at.type === 'value' && typeof node.at.value === 'string' ? node.at.value : null
  const kind = node.of.name
  if (name === null || !['file', 'note', 'formula'].includes(kind)) return null
  return kind === 'file' && name === 'basename' ? 'file.name' : kind === 'file' && name === 'name' ? null : `${kind}.${name}`
}
const literal = (node?: Node): Value | undefined => {
  if (node?.type === 'value') return node.value
  if (node?.type === 'unary' && node.op === '-' && node.right.type === 'value' && typeof node.right.value === 'number') return -node.right.value
  if (node?.type === 'call' && node.of.type === 'name' && node.of.name === 'date' && node.args.length === 1) return literal(node.args[0])
}

/** A condição em campos, ou null se ela só pode ser mostrada como foi escrita. */
export function readCondition(text: string): Condition | null {
  let node = read(text)
  if (node instanceof Error) return null
  if (node.type === 'binary') {
    const op = (Object.keys(SIGNS) as Operator[]).find((op) => SIGNS[op] === (node as { op: string }).op)
    const [id, value] = [idOf(node.left), literal(node.right)]
    if (!op || !id || value === undefined || value === null) return null
    if (typeof value === 'boolean') return value && (op === 'is' || op === 'not') ? { id, op: op === 'is' ? 'on' : 'off', value: '' } : null
    return { id, op, value: String(value) }
  }
  const denied = node.type === 'unary' && node.op === '!'
  if (denied) node = (node as { right: Node }).right
  if (node.type !== 'call' || node.of.type !== 'field') return null
  const { of: owner, name } = node.of
  if (name === 'isEmpty' && !node.args.length) {
    const id = idOf(owner)
    return id === null ? null : { id, op: denied ? 'filled' : 'empty', value: '' }
  }
  const value = literal(node.args[0])
  if (node.args.length !== 1 || typeof value !== 'string') return null
  if (owner.type === 'name' && owner.name === 'file') {
    if (name === 'inFolder') return { id: 'file.folder', op: denied ? 'out' : 'in', value }
    if (name === 'hasTag') return { id: 'file.tags', op: denied ? 'hasNot' : 'has', value }
    return null
  }
  const id = idOf(owner)
  if (!id) return null
  if (name === 'contains') return { id, op: denied ? 'hasNot' : 'has', value }
  if (denied) return null
  return name === 'startsWith' ? { id, op: 'starts', value } : name === 'endsWith' ? { id, op: 'ends', value } : null
}

// De onde vêm as páginas: a parte dos filtros da base que escolhe uma pasta ou uma tag

export const ONLY_PAGES = 'file.ext == "md"'
const isPages = (filter: Filter) => typeof filter === 'string' && /^file\.ext\s*==\s*(["'])md\1$/.test(filter.trim())

export interface Source {
  folders: string[]
  tags: string[]
  /** Falso se imagens e outros arquivos também entram. */
  onlyPages: boolean
  /** Os outros filtros, que valem para a base toda. */
  rest: Filter[]
}

export function sourceOf(filter: Group): Source {
  const source: Source = { folders: [], tags: [], onlyPages: false, rest: [] }
  if (filter.join !== 'and') return { ...source, rest: filter.items.length ? [filter] : [] }
  for (const item of filter.items) {
    const condition = typeof item === 'string' ? readCondition(item) : null
    if (isPages(item)) source.onlyPages = true
    else if (condition?.op === 'in') source.folders.push(condition.value)
    else if (condition?.id === 'file.tags' && condition.op === 'has') source.tags.push(condition.value)
    else source.rest.push(item)
  }
  return source
}

export const withSource = (filter: Group, from: { folder?: string; tag?: string }): Group => ({
  join: 'and',
  items: [
    ONLY_PAGES,
    ...(from.folder ? [`file.inFolder(${JSON.stringify(from.folder)})`] : []),
    ...(from.tag ? [`file.hasTag(${JSON.stringify(from.tag)})`] : []),
    ...sourceOf(filter).rest
  ]
})

/** As condições que uma página nova precisa cumprir para aparecer. Só as que têm um jeito óbvio. */
export const demands = (...filters: Group[]): Condition[] =>
  filters.flatMap((filter) =>
    filter.join !== 'and'
      ? []
      : filter.items.flatMap((item) => {
          const condition = typeof item === 'string' ? readCondition(item) : null
          if (typeof item !== 'string') return demands(item)
          const canMeet = condition && (condition.id.startsWith('note.') ? ['is', 'has', 'on'] : condition.id === 'file.tags' ? ['has'] : ['in']).includes(condition.op)
          return canMeet ? [condition] : []
        })
  )
