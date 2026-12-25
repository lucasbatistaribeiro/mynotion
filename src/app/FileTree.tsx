import { useMemo, useState } from 'react'
import type { FileEntry } from '../platform'
import { VirtualList } from './VirtualList'

interface Folder {
  name: string
  path: string
  folders: Map<string, Folder>
  files: { name: string; path: string }[]
}
type Row = { path: string; name: string; depth: number; folder: boolean; open: boolean }

const order = new Intl.Collator('pt-BR', { numeric: true })

function buildTree(files: FileEntry[]) {
  const root: Folder = { name: '', path: '', folders: new Map(), files: [] }
  for (const { path } of files) {
    const parts = path.split('/')
    const name = parts.pop()!
    let folder = root
    for (const part of parts) {
      let next = folder.folders.get(part)
      if (!next) {
        next = { name: part, path: folder.path ? `${folder.path}/${part}` : part, folders: new Map(), files: [] }
        folder.folders.set(part, next)
      }
      folder = next
    }
    folder.files.push({ name, path })
  }
  const sort = (folder: Folder) => {
    folder.files.sort((a, b) => order.compare(a.name, b.name))
    folder.folders = new Map([...folder.folders].sort(([a], [b]) => order.compare(a, b)))
    folder.folders.forEach(sort)
  }
  sort(root)
  return root
}

export function FileTree({ files, current, onOpen }: { files: FileEntry[]; current?: string; onOpen(path: string): void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const tree = useMemo(() => buildTree(files), [files])
  const rows = useMemo(() => {
    const out: Row[] = []
    const add = (folder: Folder, depth: number) => {
      for (const child of folder.folders.values()) {
        const isOpen = open.has(child.path)
        out.push({ path: child.path, name: child.name, depth, folder: true, open: isOpen })
        if (isOpen) add(child, depth + 1)
      }
      for (const file of folder.files) out.push({ ...file, depth, folder: false, open: false })
    }
    add(tree, 0)
    return out
  }, [tree, open])

  const toggle = (path: string) => {
    const next = new Set(open)
    if (!next.delete(path)) next.add(path)
    setOpen(next)
  }

  return (
    <VirtualList
      items={rows}
      rowHeight={28}
      render={(row) => (
        <button
          key={row.path}
          className={row.path === current ? 'row current' : 'row'}
          style={{ paddingLeft: 10 + row.depth * 16 }}
          aria-expanded={row.folder ? row.open : undefined}
          onClick={() => (row.folder ? toggle(row.path) : onOpen(row.path))}
        >
          <span className="chevron">{row.folder ? (row.open ? '▾' : '▸') : ''}</span>
          <span className="ellipsis">{row.name.replace(/\.md$/i, '')}</span>
        </button>
      )}
    />
  )
}
