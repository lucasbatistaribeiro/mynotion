/**
 * A linguagem dos filtros e das fórmulas de um arquivo .base, a mesma do Obsidian.
 * O texto vem do cofre, então nunca é executado como código: ele é lido e calculado aqui.
 */
import type { PageInfo } from '../platform'
import { baseOf, folderOf } from '../vault/names'
import type { Property } from '../vault/properties'

export type Node =
  | { type: 'value'; value: Value }
  | { type: 'name'; name: string }
  | { type: 'list'; items: Node[] }
  | { type: 'field'; of: Node; name: string }
  | { type: 'item'; of: Node; at: Node }
  | { type: 'call'; of: Node; args: Node[] }
  | { type: 'unary'; op: string; right: Node }
  | { type: 'binary'; op: string; left: Node; right: Node }

export class DateValue {
  constructor(
    readonly ms: number,
    readonly time: boolean
  ) {}
}
export class Duration {
  constructor(
    readonly months: number,
    readonly ms: number
  ) {}
  /** Um mês conta como 30 dias, só para comparar. */
  get total() {
    return this.months * 30 * DAY + this.ms
  }
}
export class Link {
  constructor(
    readonly target: string,
    readonly label?: string
  ) {}
}
export class FileRef {
  constructor(readonly page: PageInfo) {}
}
export class Bag {
  constructor(readonly entries: Map<string, Value>) {}
}
export type Value = null | boolean | number | string | RegExp | DateValue | Duration | Link | FileRef | Bag | Value[]

export interface Scope {
  page: PageInfo
  /** O próprio arquivo da base. */
  self: PageInfo | null
  formulas: ReadonlyMap<string, Node | Error>
  /** O caminho para onde um link leva. */
  resolve(target: string): string | null
  pageAt(path: string): PageInfo | undefined
  locals?: Record<string, Value>
  /** As fórmulas em cálculo, para achar uma que dependa dela mesma. */
  running?: readonly string[]
}

const DAY = 86_400_000

// Leitura do texto

type Token = { type: 'number' | 'string' | 'name' | 'regex' | 'sign' | 'end'; text: string; value?: Value; at: number }

const SIGN = /^(?:&&|\|\||==|!=|<=|>=|[-+*/%()[\].,!<>])/
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r' }

function tokens(text: string): Token[] {
  const list: Token[] = []
  let at = 0
  while (at < text.length) {
    const rest = text.slice(at)
    const space = /^\s+/.exec(rest)
    if (space) {
      at += space[0].length
      continue
    }
    const before = list.at(-1)
    // Depois de um valor, a barra divide. No começo de um, ela abre uma expressão regular.
    const divides = before && (['number', 'string', 'name', 'regex'].includes(before.type) || before.text === ')' || before.text === ']')
    let match = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(rest)
    if (match) list.push({ type: 'number', text: match[0], value: Number(match[0]), at })
    else if ((match = /^"((?:[^"\\]|\\[\s\S])*)"|^'((?:[^'\\]|\\[\s\S])*)'/.exec(rest)))
      list.push({ type: 'string', text: match[0], value: (match[1] ?? match[2]).replace(/\\([\s\S])/g, (_, char: string) => ESCAPES[char] ?? char), at })
    else if ((match = /^[\p{L}_$][\p{L}\p{M}\p{N}_$]*/u.exec(rest))) list.push({ type: 'name', text: match[0], at })
    else if (!divides && (match = /^\/((?:[^/\\\n]|\\.)+)\/([a-z]*)/.exec(rest))) {
      try {
        list.push({ type: 'regex', text: match[0], value: new RegExp(match[1], match[2]), at })
      } catch {
        throw new Error(`Não entendi ${match[0]}`)
      }
    } else if ((match = SIGN.exec(rest))) list.push({ type: 'sign', text: match[0], at })
    else throw new Error(`Não entendi "${rest[0]}"`)
    at += match![0].length
  }
  list.push({ type: 'end', text: '', at })
  return list
}

const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']]
const WORDS: Record<string, Value> = { true: true, false: false, null: null }

/** Lê uma expressão. Dá erro se ela não estiver completa. */
export function parseExpression(text: string): Node {
  const list = tokens(text)
  let at = 0
  let depth = 0
  const is = (sign: string) => list[at].type === 'sign' && list[at].text === sign
  const take = (sign: string) => is(sign) && !!++at
  const need = (sign: string) => {
    if (!take(sign)) throw new Error(list[at].type === 'end' ? `Falta "${sign}" no fim` : `Esperava "${sign}" antes de "${list[at].text}"`)
  }
  const until = (sign: string) => {
    const items: Node[] = []
    if (take(sign)) return items
    do items.push(binary(0))
    while (take(','))
    need(sign)
    return items
  }
  const start = (): Node => {
    const token = list[at++]
    if (token.type === 'name') return Object.hasOwn(WORDS, token.text) ? { type: 'value', value: WORDS[token.text] } : { type: 'name', name: token.text }
    if (token.value !== undefined) return { type: 'value', value: token.value }
    if (token.text === '(') {
      const inside = binary(0)
      need(')')
      return inside
    }
    if (token.text === '[') return { type: 'list', items: until(']') }
    throw new Error(token.type === 'end' ? 'A expressão está incompleta' : `Não esperava "${token.text}"`)
  }
  const unary = (): Node => {
    if (++depth > 200) throw new Error('A expressão é longa demais')
    try {
      for (const op of ['!', '-']) if (take(op)) return { type: 'unary', op, right: unary() }
      let node = start()
      for (;;) {
        if (take('.')) {
          const name = list[at++]
          if (name.type !== 'name') throw new Error('Falta um nome depois do ponto')
          node = { type: 'field', of: node, name: name.text }
        } else if (take('[')) {
          node = { type: 'item', of: node, at: binary(0) }
          need(']')
        } else if (take('(')) node = { type: 'call', of: node, args: until(')') }
        else return node
      }
    } finally {
      depth--
    }
  }
  const binary = (level: number): Node => {
    if (level === LEVELS.length) return unary()
    let left = binary(level + 1)
    for (;;) {
      const op = LEVELS[level].find(is)
      if (!op) return left
      at++
      left = { type: 'binary', op, left, right: binary(level + 1) }
    }
  }
  const node = binary(0)
  if (list[at].type !== 'end') throw new Error(`Não esperava "${list[at].text}"`)
  return node
}

// Valores

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?(Z|[+-]\d{2}:?\d{2})?)?$/

export function toDate(text: string): DateValue | null {
  const match = DATE.exec(text.trim())
  if (!match) return null
  const [, year, month, day, hour, minute, second, part, zone] = match
  if (zone) {
    const ms = Date.parse(text.trim().replace(' ', 'T'))
    return Number.isNaN(ms) ? null : new DateValue(ms, true)
  }
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour ?? 0), Number(minute ?? 0), Number(second ?? 0), Number((part ?? '0').padEnd(3, '0')))
  // 31 de fevereiro viraria março.
  return date.getDate() === Number(day) && date.getMonth() === Number(month) - 1 ? new DateValue(date.getTime(), hour !== undefined) : null
}

const UNITS: [RegExp, number, number][] = [
  [/^(?:y|years?)$/, 12, 0],
  [/^(?:M|months?)$/, 1, 0],
  [/^(?:w|weeks?)$/, 0, 7 * DAY],
  [/^(?:d|days?)$/, 0, DAY],
  [/^(?:h|hours?)$/, 0, DAY / 24],
  [/^(?:m|minutes?)$/, 0, 60_000],
  [/^(?:s|seconds?)$/, 0, 1000]
]

export function toDuration(text: string): Duration | null {
  let [months, ms, end] = [0, 0, 0]
  for (const match of text.matchAll(/\s*([+-]?\d+(?:\.\d+)?)\s*([A-Za-z]+)\s*,?/gy)) {
    const unit = UNITS.find(([name]) => name.test(match[2]))
    if (!unit) return null
    months += Number(match[1]) * unit[1]
    ms += Number(match[1]) * unit[2]
    end = match.index + match[0].length
  }
  return end > 0 && !text.slice(end).trim() ? new Duration(months, ms) : null
}

const LINK = /^!?\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]$/

const textValue = (text: string): Value => {
  const link = LINK.exec(text.trim())
  return link ? new Link(link[1].trim(), link[2]) : text
}

/** O valor de uma propriedade da página. Um objeto dentro de outro não é lido. */
export function propertyValue({ type, value }: Pick<Property, 'type' | 'value'>): Value {
  if (Array.isArray(value)) return value.map(textValue)
  if (typeof value !== 'string') return value
  return (type === 'date' ? toDate(value) : null) ?? textValue(value)
}

export const isEmpty = (value: Value): boolean =>
  value === null || value === '' || (Array.isArray(value) && !value.length) || (value instanceof Bag && !value.entries.size)
const truthy = (value: Value) => !isEmpty(value) && value !== false && value !== 0

const TYPES: [string, (value: Value) => boolean][] = [
  ['null', (value) => value === null],
  ['string', (value) => typeof value === 'string'],
  ['number', (value) => typeof value === 'number'],
  ['boolean', (value) => typeof value === 'boolean'],
  ['list', Array.isArray],
  ['date', (value) => value instanceof DateValue],
  ['duration', (value) => value instanceof Duration],
  ['link', (value) => value instanceof Link],
  ['file', (value) => value instanceof FileRef],
  ['object', (value) => value instanceof Bag],
  ['regexp', (value) => value instanceof RegExp]
]

const two = (n: number) => String(n).padStart(2, '0')
const month = (date: Date, size: 'long' | 'short') => date.toLocaleDateString('pt-BR', { month: size })
const weekday = (date: Date, size: 'long' | 'short') => date.toLocaleDateString('pt-BR', { weekday: size })
const hour12 = (date: Date) => date.getHours() % 12 || 12
const FORMATS: Record<string, (date: Date) => string | number> = {
  YYYY: (d) => String(d.getFullYear()).padStart(4, '0'),
  YY: (d) => two(d.getFullYear() % 100),
  MMMM: (d) => month(d, 'long'),
  MMM: (d) => month(d, 'short'),
  MM: (d) => two(d.getMonth() + 1),
  M: (d) => d.getMonth() + 1,
  dddd: (d) => weekday(d, 'long'),
  ddd: (d) => weekday(d, 'short'),
  DD: (d) => two(d.getDate()),
  D: (d) => d.getDate(),
  HH: (d) => two(d.getHours()),
  H: (d) => d.getHours(),
  hh: (d) => two(hour12(d)),
  h: hour12,
  mm: (d) => two(d.getMinutes()),
  m: (d) => d.getMinutes(),
  ss: (d) => two(d.getSeconds()),
  s: (d) => d.getSeconds(),
  SSS: (d) => String(d.getMilliseconds()).padStart(3, '0'),
  A: (d) => (d.getHours() < 12 ? 'AM' : 'PM'),
  a: (d) => (d.getHours() < 12 ? 'am' : 'pm')
}
export const formatDate = ({ ms }: DateValue, pattern: string) =>
  pattern.replace(/\[([^\]]*)\]|YYYY|YY|M{1,4}|d{3,4}|DD?|HH?|hh?|mm?|ss?|SSS|A|a/g, (token, literal?: string) => literal ?? String(FORMATS[token]?.(new Date(ms)) ?? token))

function relative({ ms }: DateValue) {
  const gap = ms - Date.now()
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['year', 365 * DAY], ['month', 30 * DAY], ['week', 7 * DAY], ['day', DAY], ['hour', DAY / 24], ['minute', 60_000]]
  const [unit, size] = steps.find(([, size]) => Math.abs(gap) >= size) ?? ['second', 1000]
  return new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' }).format(Math.round(gap / size), unit)
}

export function toText(value: Value): string {
  if (value === null) return ''
  if (Array.isArray(value)) return value.map(toText).join(', ')
  if (value instanceof DateValue) return formatDate(value, value.time ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD')
  if (value instanceof Duration) {
    const parts = [[Math.trunc(value.months / 12), 'a'], [value.months % 12, 'm'], [Math.trunc(value.ms / DAY), 'd'], [Math.trunc((value.ms % DAY) / 3_600_000), 'h'], [Math.trunc((value.ms % 3_600_000) / 60_000), 'min']] as const
    return parts.flatMap(([n, unit]) => (n ? [`${n} ${unit}`] : [])).join(' ') || '0 min'
  }
  if (value instanceof Link) return value.label || value.target
  if (value instanceof FileRef) return value.page.path
  if (value instanceof Bag) return [...value.entries].map(([key, item]) => `${key}: ${toText(item)}`).join(', ')
  return String(value)
}

/** O arquivo para onde um link, um caminho ou um arquivo leva. */
const pathOf = (value: Value, scope: Scope): string | null =>
  value instanceof FileRef ? value.page.path : value instanceof Link ? scope.resolve(value.target) : typeof value === 'string' ? scope.resolve(LINK.exec(value)?.[1] ?? value) : null

function equal(a: Value, b: Value, scope: Scope): boolean {
  if (a === b) return true
  if (a === null || b === null) return false
  if (a instanceof DateValue || b instanceof DateValue) {
    const [x, y] = [a, b].map((value) => (typeof value === 'string' ? toDate(value) : value))
    return x instanceof DateValue && y instanceof DateValue && x.ms === y.ms
  }
  if (a instanceof Link || b instanceof Link || a instanceof FileRef || b instanceof FileRef) {
    const [x, y] = [pathOf(a, scope), pathOf(b, scope)]
    return x || y ? x === y : toText(a instanceof Link ? a.target : a).toLowerCase() === toText(b instanceof Link ? b.target : b).toLowerCase()
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => equal(item, b[i], scope))
  if (a instanceof Duration || b instanceof Duration) return compare(a, b) === 0
  return (typeof a === 'string' && typeof b === 'number') || (typeof a === 'number' && typeof b === 'string') ? String(a) === String(b) : false
}

/** Negativo, zero ou positivo. NaN se os dois não podem ser comparados. */
function compare(a: Value, b: Value): number {
  if (a instanceof DateValue || b instanceof DateValue) {
    const [x, y] = [a, b].map((value) => (value instanceof DateValue ? value.ms : typeof value === 'string' ? (toDate(value)?.ms ?? NaN) : typeof value === 'number' ? value : NaN))
    return x - y
  }
  if (a instanceof Duration || b instanceof Duration) {
    const [x, y] = [a, b].map((value) => (value instanceof Duration ? value.total : typeof value === 'string' ? (toDuration(value)?.total ?? NaN) : typeof value === 'number' ? value : NaN))
    return x - y
  }
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0
  const [x, y] = [a, b].map((value) => (typeof value === 'number' || typeof value === 'boolean' ? Number(value) : typeof value === 'string' && value.trim() ? Number(value) : NaN))
  return x - y
}

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

/** Para pôr as linhas em ordem. Quem chama deixa os vazios no fim. */
export function order(a: Value, b: Value): number {
  const same = (['number', 'boolean'].includes(typeof a) && ['number', 'boolean'].includes(typeof b)) || (a instanceof DateValue && b instanceof DateValue) || (a instanceof Duration && b instanceof Duration)
  return same ? compare(a, b) : collator.compare(toText(a), toText(b))
}

function shift(date: DateValue, by: Duration, sign: number): DateValue {
  const moved = new Date(date.ms)
  if (by.months) {
    // 31 de janeiro mais um mês é o último dia de fevereiro.
    const day = moved.getDate()
    moved.setDate(1)
    moved.setMonth(moved.getMonth() + sign * by.months)
    moved.setDate(Math.min(day, new Date(moved.getFullYear(), moved.getMonth() + 1, 0).getDate()))
  }
  // Os dias inteiros andam no calendário, para o horário de verão não mudar a hora.
  const days = Math.trunc(by.ms / DAY)
  if (days) moved.setDate(moved.getDate() + sign * days)
  const rest = by.ms - days * DAY
  return new DateValue(moved.getTime() + sign * rest, date.time || rest !== 0)
}

function math(op: string, a: Value, b: Value): Value {
  if (a instanceof DateValue && (op === '+' || op === '-')) {
    if (op === '-' && b instanceof DateValue) return new Duration(0, a.ms - b.ms)
    const by = typeof b === 'string' ? toDuration(b) : b
    if (by instanceof Duration) return shift(a, by, op === '+' ? 1 : -1)
    if (typeof b === 'string' && op === '+') return toText(a) + b
    throw new Error('Uma data só soma ou subtrai uma duração, como "7d"')
  }
  if (a instanceof Duration) {
    if (typeof b === 'number' && op === '*') return new Duration(a.months * b, a.ms * b)
    if (typeof b === 'number' && op === '/') return new Duration(a.months / b, a.ms / b)
    const other = typeof b === 'string' ? toDuration(b) : b
    if (other instanceof Duration && (op === '+' || op === '-')) return new Duration(a.months + (op === '+' ? other.months : -other.months), a.ms + (op === '+' ? other.ms : -other.ms))
  }
  if (op === '+' && (typeof a === 'string' || typeof b === 'string')) return toText(a) + toText(b)
  if (a === null || b === null) return null
  const [x, y] = [a, b].map((value) => (typeof value === 'number' || typeof value === 'boolean' ? Number(value) : typeof value === 'string' && value.trim() ? Number(value) : NaN))
  if (Number.isNaN(x) || Number.isNaN(y)) throw new Error(`Não dá para calcular ${toText(a) || 'vazio'} ${op} ${toText(b) || 'vazio'}`)
  return op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : x % y
}

// Cálculo

const propertiesOf = (page: PageInfo) => new Bag(new Map((page.props ?? []).map((item) => [item.key, propertyValue(item)])))
const propertyOf = (page: PageInfo, key: string): Value => {
  const item = page.props?.find((item) => item.key === key)
  return item ? propertyValue(item) : null
}
const extensionOf = (path: string) => /\.([^./]+)$/.exec(path)?.[1] ?? ''

/** Um campo de file, como file.name. undefined se não existe. */
export function fileField(page: PageInfo, name: string): Value | undefined {
  switch (name) {
    case 'file':
      return new FileRef(page)
    case 'name':
      return baseOf(page.path)
    case 'basename':
      return baseOf(page.path).replace(/\.[^.]+$/, '')
    case 'path':
      return page.path
    case 'folder':
      return folderOf(page.path)
    case 'ext':
      return extensionOf(page.path)
    case 'size':
      return page.size
    case 'ctime':
      return new DateValue(page.ctime, true)
    case 'mtime':
      return new DateValue(page.mtime, true)
    case 'tags':
      return page.tags
    case 'links':
      return page.links.map((target) => new Link(target))
    case 'properties':
      return propertiesOf(page)
  }
}

function formulaValue(name: string, scope: Scope): Value {
  const formula = scope.formulas.get(name)
  if (!formula) throw new Error(`A fórmula "${name}" não existe`)
  if (formula instanceof Error) throw formula
  if (scope.running?.includes(name)) throw new Error(`A fórmula "${name}" depende dela mesma`)
  return evaluate(formula, { ...scope, locals: undefined, running: [...(scope.running ?? []), name] })
}

function field(value: Value, name: string, scope: Scope): Value {
  if (value === null) return null
  if (value instanceof FileRef) {
    const found = fileField(value.page, name)
    if (found !== undefined) return found
    if (name === 'embeds' || name === 'backlinks') throw new Error(`file.${name} ainda não funciona no mynotion`)
    return propertyOf(value.page, name)
  }
  if (value instanceof Bag) return value.entries.get(name) ?? null
  if (name === 'length' && (typeof value === 'string' || Array.isArray(value))) return value.length
  if (value instanceof DateValue) {
    const date = new Date(value.ms)
    const parts: Record<string, number> = { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds(), millisecond: date.getMilliseconds() }
    if (Object.hasOwn(parts, name)) return parts[name]
  }
  if (value instanceof Duration) {
    const sizes: Record<string, number> = { days: DAY, hours: DAY / 24, minutes: 60_000, seconds: 1000, milliseconds: 1 }
    if (Object.hasOwn(sizes, name)) return value.total / sizes[name]
  }
  if (value instanceof Link) {
    const path = scope.resolve(value.target)
    const page = path && scope.pageAt(path)
    if (page) return field(new FileRef(page), name, scope)
  }
  return null
}

const now = () => new DateValue(Date.now(), true)
const midnight = ({ ms }: DateValue) => new DateValue(new Date(ms).setHours(0, 0, 0, 0), false)
const asNumber = (value: Value): number => {
  const number = value instanceof DateValue ? value.ms : value instanceof Duration ? value.total : typeof value === 'string' && !value.trim() ? NaN : value === null || typeof value === 'object' ? NaN : Number(value)
  if (Number.isNaN(number)) throw new Error(`"${toText(value)}" não é um número`)
  return number
}
const asFile = (value: Value, scope: Scope) => {
  const path = pathOf(value, scope)
  const page = path === null ? undefined : scope.pageAt(path)
  return page ? new FileRef(page) : null
}

type Lazy = (at: number, locals?: Record<string, Value>) => Value

function globalCall(name: string, args: Value[], scope: Scope): Value {
  const [first = null, second] = args
  switch (name) {
    case 'date':
      if (first === null || first instanceof DateValue) return first
      return toDate(toText(first)) ?? fail(`"${toText(first)}" não é uma data`)
    case 'duration':
      return first instanceof Duration ? first : (toDuration(toText(first)) ?? fail(`"${toText(first)}" não é uma duração`))
    case 'now':
      return now()
    case 'today':
      return midnight(now())
    case 'number':
      return asNumber(first)
    case 'max':
      return Math.max(...args.map(asNumber))
    case 'min':
      return Math.min(...args.map(asNumber))
    case 'random':
      return Math.random()
    case 'list':
      return Array.isArray(first) ? first : first === null ? [] : [first]
    case 'link': {
      const target = first instanceof FileRef ? first.page.path : first instanceof Link ? first.target : (LINK.exec(toText(first))?.[1] ?? toText(first))
      return new Link(target, second === undefined ? (first instanceof Link ? first.label : undefined) : toText(second))
    }
    case 'file':
      return asFile(first, scope)
    case 'escapeHTML':
      return toText(first).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
  }
  throw new Error(`${name}() ainda não funciona no mynotion`)
}

const fail = (message: string): never => {
  throw new Error(message)
}
/** Uma tag vale com ou sem #. */
const bare = (value: Value) => (typeof value === 'string' ? value.replace(/^#(?=\S)/, '') : value)

function method(value: Value, name: string, args: Value[], lazy: Lazy, count: number, scope: Scope): Value {
  const [first = null, second] = args
  const text = () => toText(first)
  if (name === 'isEmpty') return isEmpty(value)
  if (name === 'isTruthy') return truthy(value)
  if (name === 'toString') return toText(value)
  if (name === 'isType') return TYPES.some(([type, test]) => type === text().toLowerCase() && test(value))

  if (value instanceof FileRef) {
    const { page } = value
    if (name === 'hasTag') return args.some((tag) => page.tags.some((own) => `${own}/`.startsWith(`${toText(bare(tag)).toLowerCase()}/`)))
    if (name === 'inFolder') return !text() || `${folderOf(page.path)}/`.toLowerCase().startsWith(`${text().replace(/^\/+|\/+$/g, '')}/`.toLowerCase())
    if (name === 'hasProperty') return page.props?.some((item) => item.key === text()) ?? false
    if (name === 'hasLink') {
      const wanted = pathOf(first, scope)
      return page.links.some((target) => (wanted ? scope.resolve(target) === wanted : target.toLowerCase() === text().toLowerCase()))
    }
    if (name === 'asLink') return new Link(page.path, second === undefined && first === null ? undefined : text())
  }
  if (value instanceof Link) {
    if (name === 'asFile') return asFile(value, scope)
    if (name === 'linksTo') {
      const page = asFile(value, scope)
      return page ? method(page, 'hasLink', args, lazy, count, scope) : false
    }
  }
  if (value instanceof RegExp && name === 'matches') return new RegExp(value.source, value.flags.replace(/[gy]/g, '')).test(text())
  if (value instanceof Bag) {
    if (name === 'keys') return [...value.entries.keys()]
    if (name === 'values') return [...value.entries.values()]
  }
  if (value instanceof DateValue) {
    if (name === 'date') return midnight(value)
    if (name === 'time') return formatDate(value, 'HH:mm:ss')
    if (name === 'format') return formatDate(value, text())
    if (name === 'relative') return relative(value)
  }
  if (typeof value === 'number') {
    if (name === 'abs') return Math.abs(value)
    if (name === 'ceil') return Math.ceil(value)
    if (name === 'floor') return Math.floor(value)
    if (name === 'round') return Number(`${Math.round(Number(`${value}e${first === null ? 0 : asNumber(first)}`))}e-${first === null ? 0 : asNumber(first)}`)
    if (name === 'toFixed') return value.toFixed(first === null ? 0 : asNumber(first))
  }
  if (Array.isArray(value)) {
    const has = (item: Value) => value.some((own) => equal(bare(own), bare(item), scope))
    if (name === 'contains') return has(first)
    if (name === 'containsAll') return args.every(has)
    if (name === 'containsAny') return args.some(has)
    if (name === 'join') return value.map(toText).join(first === null ? ',' : text())
    if (name === 'flat') return flat(value)
    if (name === 'reverse') return value.toReversed()
    if (name === 'slice') return value.slice(asNumber(first ?? 0), second === undefined ? undefined : asNumber(second))
    if (name === 'sort') return value.toSorted(order)
    if (name === 'unique') return value.filter((item, i) => value.findIndex((other) => equal(item, other, scope)) === i)
    if (name === 'filter') return value.filter((item, index) => truthy(lazy(0, { value: item, index })))
    if (name === 'map') return value.map((item, index) => lazy(0, { value: item, index }))
    if (name === 'reduce') return value.reduce<Value>((acc, item, index) => lazy(0, { value: item, index, acc }), count > 1 ? lazy(1) : null)
  }
  // Uma propriedade que a página não tem conta como um texto vazio.
  if (typeof value === 'string' || value === null || value instanceof Link) {
    const own = value instanceof Link ? value.target : (value ?? '')
    if (name === 'contains') return value !== null && own.includes(text())
    if (name === 'containsAll') return value !== null && args.every((item) => own.includes(toText(item)))
    if (name === 'containsAny') return value !== null && args.some((item) => own.includes(toText(item)))
    if (name === 'startsWith') return value !== null && own.startsWith(text())
    if (name === 'endsWith') return value !== null && own.endsWith(text())
    if (value === null) return null
    if (name === 'lower') return own.toLowerCase()
    if (name === 'trim') return own.trim()
    if (name === 'title') return own.toLowerCase().replace(/(^|\s)\S/g, (char) => char.toUpperCase())
    if (name === 'reverse') return [...own].reverse().join('')
    if (name === 'repeat') return own.repeat(Math.max(0, Math.min(10_000, asNumber(first))))
    if (name === 'slice') return own.slice(asNumber(first ?? 0), second === undefined ? undefined : asNumber(second))
    if (name === 'replace') return first instanceof RegExp ? own.replace(first, toText(second ?? '')) : own.replaceAll(text(), () => toText(second ?? ''))
    if (name === 'split') return own.split(first instanceof RegExp ? first : text(), second === undefined ? undefined : asNumber(second))
  }
  throw new Error(`${name}() não funciona com esse valor`)
}

const flat = (items: Value[]): Value[] => items.flatMap((item) => (Array.isArray(item) ? flat(item) : [item]))
const LAZY = new Set(['filter', 'map', 'reduce'])

export function evaluate(node: Node, scope: Scope): Value {
  switch (node.type) {
    case 'value':
      return node.value
    case 'list':
      return node.items.map((item) => evaluate(item, scope))
    case 'name': {
      const { name } = node
      if (scope.locals && Object.hasOwn(scope.locals, name)) return scope.locals[name]
      if (name === 'file') return new FileRef(scope.page)
      if (name === 'note') return propertiesOf(scope.page)
      if (name === 'this') return scope.self && new FileRef(scope.self)
      return propertyOf(scope.page, name)
    }
    case 'field':
    case 'item': {
      const key = node.type === 'field' ? node.name : evaluate(node.at, scope)
      if (node.of.type === 'name' && node.of.name === 'formula') return formulaValue(toText(key), scope)
      // Sem montar a lista inteira de propriedades.
      if (node.of.type === 'name' && node.of.name === 'note') return propertyOf(scope.page, toText(key))
      const of = evaluate(node.of, scope)
      if (typeof key === 'number') return Array.isArray(of) ? (of.at(key) ?? null) : typeof of === 'string' ? (of[key] ?? null) : null
      return field(of, toText(key), scope)
    }
    case 'unary': {
      const right = evaluate(node.right, scope)
      return node.op === '!' ? !truthy(right) : right === null ? null : -asNumber(right)
    }
    case 'binary': {
      const { op } = node
      const left = evaluate(node.left, scope)
      if (op === '&&') return truthy(left) && truthy(evaluate(node.right, scope))
      if (op === '||') return truthy(left) || truthy(evaluate(node.right, scope))
      const right = evaluate(node.right, scope)
      if (op === '==') return equal(left, right, scope)
      if (op === '!=') return !equal(left, right, scope)
      if (LEVELS[3].includes(op)) {
        const result = left === null || right === null ? NaN : compare(left, right)
        return op === '<' ? result < 0 : op === '>' ? result > 0 : op === '<=' ? result <= 0 : result >= 0
      }
      return math(op, left, right)
    }
    case 'call': {
      const { of, args } = node
      const lazy: Lazy = (at, locals) => (args[at] ? evaluate(args[at], locals ? { ...scope, locals: { ...scope.locals, ...locals } } : scope) : null)
      if (of.type === 'name') {
        if (of.name === 'if') return truthy(lazy(0)) ? lazy(1) : lazy(2)
        return globalCall(of.name, args.map((_, i) => lazy(i)), scope)
      }
      if (of.type !== 'field') throw new Error('Isso não é uma função')
      return method(evaluate(of.of, scope), of.name, LAZY.has(of.name) ? [] : args.map((_, i) => lazy(i)), lazy, args.length, scope)
    }
  }
}

/** O valor de uma coluna: 'file.name', 'note.status' ou 'formula.total'. */
export function valueOf(id: string, scope: Scope): Value {
  const name = id.slice(id.indexOf('.') + 1)
  return id.startsWith('formula.') ? formulaValue(name, scope) : id.startsWith('file.') ? field(new FileRef(scope.page), name, scope) : propertyOf(scope.page, name)
}

export const isTrue = (node: Node, scope: Scope) => truthy(evaluate(node, scope))
