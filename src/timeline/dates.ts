/** Datas da timeline: um ano, um mês ou um dia, também antes de Cristo. */
import type { Property } from '../vault/properties'
import { plain } from '../vault/names'

export interface Moment {
  /** Negativo antes de Cristo: -44 é 44 a.C. */
  year: number
  month?: number
  day?: number
}

const moment = (year: string, month?: string, day?: string, before = false): Moment | null => {
  const [y, m, d] = [Number(year) * (before ? -1 : 1), month === undefined ? undefined : Number(month), day === undefined ? undefined : Number(day)]
  if (!y || (m !== undefined && (m < 1 || m > 12))) return null
  // O último dia do mês. O ano 4 é bissexto e serve para os anos que o Date não conhece bem.
  if (d !== undefined && (d < 1 || d > new Date(Date.UTC(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 2004 : 2001, m!, 0)).getUTCDate())) return null
  return { year: y, ...(m !== undefined && { month: m }), ...(d !== undefined && { day: d }) }
}

/** Lê 1796, 07/1796, 02/07/1796, 1796-07-02 e 44 a.C. Devolve null para o resto. */
export function parseMoment(value: unknown): Moment | null {
  if (typeof value === 'number') return Number.isInteger(value) && Math.abs(value) < 1e6 ? moment(String(value)) : null
  if (typeof value !== 'string') return null
  let text = value.trim().replace(/^\[\[(?:[^\]|]*\|)?([^\]]*)\]\]$/, '$1').trim()
  const before = /\s*a\.?\s?c\.?$/i.test(text)
  text = text.replace(/\s*[ad]\.?\s?c\.?$/i, '')
  let match = /^(-?\d{1,6})$/.exec(text)
  if (match) return moment(match[1], undefined, undefined, before)
  match = /^(-?\d{4,6})-(\d{1,2})(?:-(\d{1,2})(?:[T ].*)?)?$/.exec(text)
  if (match) return moment(match[1], match[2], match[3], before)
  match = /^(?:(\d{1,2})\/)?(\d{1,2})\/(\d{1,6})$/.exec(text)
  return match && moment(match[3], match[2], match[1], before)
}

/** Para pôr em ordem. Só o ano vem antes de qualquer dia dele. */
export const orderOf = ({ year, month = 0, day = 0 }: Moment) => year * 10_000 + month * 100 + day

export const yearOf = ({ year }: Moment) => (year < 0 ? `${-year} a.C.` : String(year))
const two = (n: number) => String(n).padStart(2, '0')
export const textOf = (at: Moment) => [at.day, at.month].flatMap((n) => (n === undefined ? [] : [`${two(n)}/`])).join('') + yearOf(at)

/** Os nomes procurados quando a timeline não diz qual propriedade usar. */
const STARTS = ['data', 'date', 'inicio', 'start', 'nascimento', 'nascido', 'birth', 'born', 'ano', 'year', 'fundacao', 'lancamento', 'publicacao']
const ENDS = ['fim', 'termino', 'end', 'morte', 'falecimento', 'death', 'died']

function find(items: Property[], names: string[]) {
  for (const name of names) {
    const at = parseMoment(items.find(({ key }) => plain(key) === name)?.value)
    if (at) return at
  }
  return null
}

/** A data de uma página: a da propriedade escolhida, ou a primeira que parecer uma. */
export function startOf(items: Property[], key?: string): Moment | null {
  if (key) return parseMoment(items.find((item) => item.key === key)?.value)
  return find(items, STARTS) ?? parseMoment(items.find(({ key, type }) => type === 'date' && !ENDS.includes(plain(key)))?.value)
}
export const endOf = (items: Property[], key?: string): Moment | null => (key ? parseMoment(items.find((item) => item.key === key)?.value) : find(items, ENDS))
