import { useMemo, useState } from 'react'
import type { FileEntry } from '../platform'
import { folderOf, kindOf, titleOf } from '../vault/names'
import { NameInput } from '../ui/NameInput'
import { DRAG } from '../ui/drag'
import { VirtualList } from '../ui/VirtualList'

interface Folder {
  name: string
  path: string
  folders: Map<string, Folder>
  files: FileEntry[]
}
export interface TreeItem {
  path: string
  folder: boolean
}
type Row = TreeItem & { name: string; depth: number; open: boolean }

export const SORTS = { name: 'Nome (A a Z)', nameDown: 'Nome (Z a A)', newest: 'Mais recentes', oldest: 'Mais antigos' }
export type Sort = keyof typeof SORTS

const order = new Intl.Collator('pt-BR', { numeric: true })
const byName = (a: string, b: string) => order.compare(titleOf(a), titleOf(b))
const COMPARE: Record<Sort, (a: FileEntry, b: FileEntry) => number> = {
  name: (a, b) => byName(a.path, b.path),
  nameDown: (a, b) => byName(b.path, a.path),
  newest: (a, b) => b.mtime - a.mtime,
  oldest: (a, b) => a.mtime - b.mtime
}

function buildTree(files: FileEntry[], folders: string[], sort: Sort) {
  const root: Folder = { name: '', path: '', folders: new Map(), files: [] }
  const all = new Map([['', root]])
  const folderAt = (path: string): Folder => {
    let folder = all.get(path)
    if (!folder) {
      const name = path.slice(path.lastIndexOf('/') + 1)
      folder = { name, path, folders: new Map(), files: [] }
      all.set(path, folder)
      folderAt(folderOf(path)).folders.set(name, folder)
    }
    return folder
  }
  for (const path of folders) folderAt(path)
  for (const file of files) folderAt(folderOf(file.path)).files.push(file)
  const direction = sort === 'nameDown' ? -1 : 1
  for (const folder of all.values()) {
    folder.files.sort(COMPARE[sort])
    folder.folders = new Map([...folder.folders].sort(([a], [b]) => direction * order.compare(a, b)))
  }
  return root
}

interface Props {
  files: FileEntry[]
  folders: string[]
  sort: Sort
  open: ReadonlySet<string>
  current?: string
  selected?: string
  renaming: string | null
  onToggle(path: string): void
  onSelect(item: TreeItem): void
  onOpen(path: string, newTab: boolean): void
  onMenu(event: React.MouseEvent, item: TreeItem | null): void
  onRename(item: TreeItem | null): void
  onSubmitName(item: TreeItem, name: string): Promise<string | null>
  onTrash(item: TreeItem): void
  onMove(from: string, folder: string): void
}

export function FileTree(props: Props) {
  const { files, folders, sort, open, current, selected, renaming } = props
  const [dropOn, setDropOn] = useState<string | null>(null)
  const tree = useMemo(() => buildTree(files, folders, sort), [files, folders, sort])
  const rows = useMemo(() => {
    const out: Row[] = []
    const add = (folder: Folder, depth: number) => {
      for (const child of folder.folders.values()) {
        const isOpen = open.has(child.path)
        out.push({ path: child.path, name: child.name, depth, folder: true, open: isOpen })
        if (isOpen) add(child, depth + 1)
      }
      for (const { path } of folder.files) out.push({ path, name: titleOf(path), depth, folder: false, open: false })
    }
    add(tree, 0)
    return out
  }, [tree, open])
  const show = useMemo(() => rows.findIndex((row) => row.path === (renaming ?? current)), [rows, renaming, current])

  /** Soltar numa pasta, ou num arquivo dela, move para lá. */
  const dropTarget = (folder: string) => ({
    onDragOver: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAG)) return
      event.preventDefault()
      event.stopPropagation()
      event.dataTransfer.dropEffect = 'move'
      setDropOn(folder)
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault()
      event.stopPropagation()
      setDropOn(null)
      const from = event.dataTransfer.getData(DRAG)
      if (from) props.onMove(from, folder)
    }
  })

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, row: Row) => {
    const { currentTarget: button, key } = event
    if (key === 'F2') props.onRename(row)
    else if (key === 'Delete') props.onTrash(row)
    else if (key === 'ArrowDown') (button.nextElementSibling as HTMLElement | null)?.focus()
    else if (key === 'ArrowUp') (button.previousElementSibling as HTMLElement | null)?.focus()
    else if ((key === 'ArrowRight' && row.folder && !row.open) || (key === 'ArrowLeft' && row.open)) props.onToggle(row.path)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div
      className={dropOn === '' ? 'tree drop' : 'tree'}
      onContextMenu={(event) => props.onMenu(event, null)}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && setDropOn(null)}
      {...dropTarget('')}
    >
      <VirtualList
        items={rows}
        rowHeight={28}
        show={show}
        render={(row) => {
          const style = { paddingLeft: 10 + row.depth * 16 }
          const chevron = <span className="chevron">{row.folder ? (row.open ? '▾' : '▸') : ''}</span>
          if (row.path === renaming) {
            return (
              <div key={row.path} className="row" style={style}>
                {chevron}
                <NameInput
                  name={row.name}
                  label="Novo nome"
                  onSubmit={(name) => props.onSubmitName(row, name)}
                  onClose={() => props.onRename(null)}
                />
              </div>
            )
          }
          const kind = !row.folder && kindOf(row.path)
          const target = row.folder ? row.path : folderOf(row.path)
          const classes = ['row', row.path === current && 'current', row.path === selected && 'selected', row.folder && dropOn === row.path && 'drop']
          return (
            <button
              key={row.path}
              className={classes.filter(Boolean).join(' ')}
              style={style}
              title={row.path}
              aria-expanded={row.folder ? row.open : undefined}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(DRAG, row.path)
                event.dataTransfer.effectAllowed = 'copyMove'
              }}
              onDragEnd={() => setDropOn(null)}
              {...dropTarget(target)}
              onClick={(event) => {
                props.onSelect(row)
                // No duplo clique, a pasta volta a como estava e o arquivo não abre de novo.
                if (row.folder) props.onToggle(row.path)
                else if (event.detail < 2) props.onOpen(row.path, event.ctrlKey)
              }}
              onDoubleClick={() => props.onRename(row)}
              onMouseDown={(event) => event.button === 1 && event.preventDefault()}
              onAuxClick={(event) => event.button === 1 && !row.folder && props.onOpen(row.path, true)}
              onContextMenu={(event) => props.onMenu(event, row)}
              onKeyDown={(event) => onKeyDown(event, row)}
            >
              {chevron}
              <span className="ellipsis">{row.name}</span>
              {kind && <span className="file-kind" data-kind={kind} />}
            </button>
          )
        }}
      />
    </div>
  )
}
