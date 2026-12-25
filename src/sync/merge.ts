/** Junta duas versões de um arquivo a partir da última versão em comum. */
import { diff3Merge } from 'node-diff3'

/** clash: as duas versões mexeram no mesmo ponto. O texto da outra precisa ser guardado numa cópia. */
export interface Merged {
  text: string
  clash: boolean
}

const lines = (text: string) => text.split(/(?<=\n)/)

/** Devolve null se as duas mudaram o mesmo trecho. */
export function mergeText(mine: string, base: string, theirs: string): string | null {
  const [a, o, b] = [lines(mine), lines(base), lines(theirs)]
  // Tira o começo e o fim iguais, para notas grandes não custarem caro.
  const shortest = Math.min(a.length, o.length, b.length)
  let start = 0
  while (start < shortest && a[start] === o[start] && b[start] === o[start]) start++
  let end = 0
  while (end < shortest - start && a.at(-1 - end) === o.at(-1 - end) && b.at(-1 - end) === o.at(-1 - end)) end++
  const middle = (all: string[]) => all.slice(start, all.length - end)

  const merged: string[] = []
  for (const region of diff3Merge(middle(a), middle(o), middle(b), { excludeFalseConflicts: true })) {
    if (!region.ok) return null
    merged.push(...region.ok)
  }
  return [...o.slice(0, start), ...merged, ...o.slice(o.length - end)].join('')
}

type Json = Record<string, unknown>
type Item = Json & { id: string }

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && same((a as Json)[key], (b as Json)[key]))
}

// Posição e tamanho podem ser refeitos à mão. Perder um deles não justifica uma cópia do canvas.
const GEOMETRY = new Set(['x', 'y', 'width', 'height'])

function mergeFields(winner: Json, base: Json, other: Json, clash: () => void): Json {
  const result: Json = {}
  for (const key of new Set([...Object.keys(winner), ...Object.keys(other)])) {
    const [w, o, b] = [winner[key], other[key], base[key]]
    let value = w
    if (same(w, b)) value = o
    else if (!same(o, b) && !same(w, o) && !GEOMETRY.has(key)) clash()
    if (value !== undefined) result[key] = value
  }
  return result
}

function mergeItems(winner: Item[], base: Item[], other: Item[], clash: () => void): Item[] {
  const [inBase, inOther, inWinner] = [base, other, winner].map((items) => new Map(items.map((item) => [item.id, item])))
  const result: Item[] = []
  for (const item of winner) {
    const [b, o] = [inBase.get(item.id), inOther.get(item.id)]
    if (o) result.push(mergeFields(item, b ?? {}, o, clash) as Item)
    // Apagado do outro lado: só some se este lado não mexeu nele.
    else if (!b || !same(item, b)) result.push(item)
  }
  for (const item of other) {
    if (inWinner.has(item.id)) continue
    const b = inBase.get(item.id)
    if (!b || !same(item, b)) result.push(item)
  }
  return result
}

const items = (value: unknown) => {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some((item) => typeof item?.id !== 'string')) throw new Error('Canvas inválido')
  if (new Set(value.map((item) => item.id)).size !== value.length) throw new Error('Canvas com itens repetidos')
  return value as Item[]
}

const parse = (text: string): Json => {
  const data = text.trim() ? JSON.parse(text) : {}
  if (typeof data !== 'object' || !data || Array.isArray(data)) throw new Error('Canvas inválido')
  return data
}

/** Junta por cartão, seta e campo. No mesmo campo, vale o winner. Devolve null se algum não puder ser lido. */
export function mergeCanvas(winner: string, base: string, other: string): Merged | null {
  try {
    const [w, b, o] = [parse(winner), parse(base), parse(other)]
    let clash = false
    const onClash = () => {
      clash = true
    }
    const { nodes: wn, edges: we, ...wRest } = w
    const { nodes: bn, edges: be, ...bRest } = b
    const { nodes: on, edges: oe, ...oRest } = o
    const nodes = mergeItems(items(wn), items(bn), items(on), onClash)
    const present = new Set(nodes.map((node) => node.id))
    const edges = mergeItems(items(we), items(be), items(oe), onClash).filter(
      (edge) => present.has(String(edge.fromNode)) && present.has(String(edge.toNode))
    )
    return { text: JSON.stringify({ ...mergeFields(wRest, bRest, oRest, onClash), nodes, edges }, null, '\t'), clash }
  } catch {
    return null
  }
}
