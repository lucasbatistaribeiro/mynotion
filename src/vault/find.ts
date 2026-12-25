import { plain, titleOf } from './names'

export interface Entry {
  path: string
  mtime: number
  name: string
  full: string
}

/** Prepara os nomes uma vez, para a procura a cada tecla ser rápida. */
export const toEntries = (files: { path: string; mtime: number }[]): Entry[] =>
  files.map(({ path, mtime }) => ({ path, mtime, name: plain(titleOf(path)), full: plain(path) }))

/** Nota menor vem primeiro. null se não serve. */
function score({ name, full }: Entry, query: string, terms: string[]): number | null {
  if (name === query) return 0
  if (name.startsWith(query)) return 1
  if (name.includes(` ${query}`)) return 2
  if (name.includes(query)) return 3
  if (terms.every((term) => name.includes(term))) return 4
  return terms.every((term) => full.includes(term)) ? 5 : null
}

/** Os caminhos que combinam com o texto. Sem texto: os abertos por último e depois os alterados por último. */
export function findPaths(entries: Entry[], recent: string[], text: string, limit: number): string[] {
  const query = plain(text.trim())
  if (!query) {
    const known = new Set(entries.map((entry) => entry.path))
    const rest = [...entries].sort((a, b) => b.mtime - a.mtime).map((entry) => entry.path)
    return [...new Set([...recent.filter((path) => known.has(path)), ...rest])].slice(0, limit)
  }
  const terms = query.split(/\s+/)
  return entries
    .map((entry) => ({ entry, score: score(entry, query, terms) }))
    .filter((found) => found.score !== null)
    .sort((a, b) => a.score! - b.score! || a.entry.name.length - b.entry.name.length || (a.entry.path < b.entry.path ? -1 : 1))
    .slice(0, limit)
    .map(({ entry }) => entry.path)
}
