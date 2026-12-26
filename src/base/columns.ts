/** O que cada coluna é: nome, tipo e valor. */
import type { PageInfo } from '../platform'
import type { PropertyType } from '../vault/properties'
import type { BaseData, Sort } from './base-doc'
import { DateValue, isEmpty, order, type Scope, type Value, valueOf } from './expression'
import type { Kind } from './filters'

export const NAME = 'file.name'
/** As informações do próprio arquivo. Não são editadas na tabela. */
export const FILE_FIELDS: Record<string, { label: string; type: PropertyType }> = {
  [NAME]: { label: 'Nome', type: 'text' },
  'file.folder': { label: 'Pasta', type: 'text' },
  'file.tags': { label: 'Tags', type: 'list' },
  'file.links': { label: 'Links', type: 'list' },
  'file.ctime': { label: 'Criada em', type: 'date' },
  'file.mtime': { label: 'Alterada em', type: 'date' },
  'file.size': { label: 'Tamanho', type: 'number' },
  'file.ext': { label: 'Extensão', type: 'text' },
  'file.path': { label: 'Caminho', type: 'text' }
}

/** O que toda página tem, seja qual for o assunto. As tags são as da propriedade, que dá para editar. */
export const GENERAL = [NAME, 'note.tags', 'file.folder', 'file.ctime', 'file.mtime', 'file.links', 'file.size', 'file.ext', 'file.path']

/** O nome da propriedade, ou null se a coluna não é uma. */
export const keyOf = (id: string) => (id.startsWith('note.') ? id.slice(5) : null)
/** Sem a base, o nome de origem. */
export const labelOf = (id: string, data?: BaseData) => data?.labels.get(id) ?? FILE_FIELDS[id]?.label ?? (id === 'note.tags' ? 'Tags' : id.slice(id.indexOf('.') + 1))

/** O tipo mais usado em cada propriedade. As vazias não contam. */
export function typesOf(pages: Iterable<PageInfo>, data: BaseData): Map<string, PropertyType> {
  const votes = new Map<string, Map<PropertyType, number>>()
  for (const { props } of pages) {
    for (const { key, type, value } of props ?? []) {
      const own = votes.get(key) ?? votes.set(key, new Map()).get(key)!
      if (type !== 'other' && value !== null) own.set(type, (own.get(type) ?? 0) + 1)
    }
  }
  const chosen = (key: string) => data.types.get(`note.${key}`) ?? (key === 'tags' || key === 'aliases' ? 'list' : 'text')
  const types = new Map([...votes].map(([key, own]) => [key, [...own].sort((a, b) => b[1] - a[1])[0]?.[0] ?? chosen(key)]))
  for (const id of ['note.tags', ...data.types.keys(), ...data.views.flatMap((view) => view.columns)]) {
    const key = keyOf(id)
    if (key !== null && !types.has(key)) types.set(key, chosen(key))
  }
  return types
}

/** O valor, ou o motivo de não ter um. */
export function valueAt(id: string, scope: Scope): Value | Error {
  try {
    return valueOf(id, scope)
  } catch (error) {
    return error as Error
  }
}

/** Como uma coluna pode ser filtrada. O de uma fórmula depende do que ela dá nas páginas. */
export function kindOfColumn(id: string, types: ReadonlyMap<string, PropertyType>, sample: () => Iterable<Scope>): Kind {
  if (id === 'file.folder') return 'folder'
  if (id === 'file.tags') return 'tags'
  const key = keyOf(id)
  if (key !== null) return types.get(key) ?? 'text'
  if (FILE_FIELDS[id]) return FILE_FIELDS[id].type
  for (const scope of sample()) {
    const value = valueAt(id, scope)
    if (value instanceof Error || isEmpty(value)) continue
    return typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'check' : value instanceof DateValue ? 'date' : Array.isArray(value) ? 'list' : 'text'
  }
  return 'text'
}

/** Na ordem pedida, com as vazias no fim. Sem ordem, vale o nome. */
export function sorted(scopes: Scope[], sort: Sort[]): Scope[] {
  const rows = scopes.map((scope) => ({
    scope,
    keys: [...sort.map(({ id }) => id), NAME].map((id) => {
      const value = valueAt(id, scope)
      return value instanceof Error ? null : value
    })
  }))
  rows.sort((a, b) => {
    for (let i = 0; i <= sort.length; i++) {
      const [x, y] = [a.keys[i], b.keys[i]]
      if (isEmpty(x) || isEmpty(y)) {
        if (isEmpty(x) !== isEmpty(y)) return isEmpty(x) ? 1 : -1
        continue
      }
      const result = order(x, y)
      if (result) return sort[i]?.down ? -result : result
    }
    return a.scope.page.path < b.scope.page.path ? -1 : 1
  })
  return rows.map(({ scope }) => scope)
}
