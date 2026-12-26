/** As páginas do cofre com as propriedades delas, sempre em dia. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { type PageInfo, platform } from '../platform'
import { splitNote } from '../vault/cover'
import { movedPath } from '../vault/names'

export type Pages = ReadonlyMap<string, PageInfo>

/** Acima disso, pedir tudo de uma vez é mais rápido. */
const MANY = 500
const byPath = (list: PageInfo[]) => new Map(list.map((page) => [page.path, page]))

/** known: as páginas da última vez, para a tabela aparecer antes de ler tudo de novo. */
export function usePages(known: Pages | null, onMoved: (from: string, to: string) => void, onError: (error: unknown) => void) {
  const [pages, setPages] = useState(known)
  const latest = useRef(pages)
  const calls = useRef({ onMoved, onError })
  calls.current = { onMoved, onError }

  const show = useCallback((next: Pages) => {
    latest.current = next
    setPages(next)
  }, [])
  /** Sem caminhos, lê todas. */
  const load = useCallback(
    async (paths?: string[]) => {
      try {
        const found = byPath(await platform.pages(paths))
        if (!paths) return show(found)
        const next = new Map(latest.current)
        for (const path of paths) {
          const page = found.get(path)
          if (page) next.set(path, page)
          else next.delete(path)
        }
        show(next)
      } catch (error) {
        calls.current.onError(error)
      }
    },
    [show]
  )
  /** Mostra já o que acabou de ser gravado numa página. */
  const wrote = useCallback(
    (path: string, text: string) => {
      const page = latest.current?.get(path)
      if (page) show(new Map(latest.current).set(path, { ...page, props: splitNote(text).items }))
      return load([path])
    },
    [show, load]
  )

  useEffect(() => {
    void load()
    return platform.onVaultEvent((event) => {
      if (event.type === 'changed') void load(event.paths)
      else if (event.type === 'ready') void load()
      else if (event.type === 'moved') {
        const { from, to } = event
        show(new Map([...(latest.current ?? [])].map(([path, page]) => [movedPath(path, from, to), { ...page, path: movedPath(path, from, to) }])))
        calls.current.onMoved(from, to)
      } else if (event.type === 'files') {
        const now = latest.current ?? new Map()
        const stale = event.files.filter(({ path, size, mtime }) => now.get(path)?.mtime !== mtime || now.get(path)?.size !== size).map(({ path }) => path)
        if (stale.length > MANY) return void load()
        const left = new Set(event.files.map(({ path }) => path))
        if ([...now.keys()].some((path) => !left.has(path))) show(new Map([...now].filter(([path]) => left.has(path))))
        if (stale.length) void load(stale)
      }
    })
  }, [load, show])

  return { pages, load, wrote }
}
