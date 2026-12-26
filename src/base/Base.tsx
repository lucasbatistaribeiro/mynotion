/** As páginas do cofre numa tabela. Cada linha é uma página, e cada coluna é uma propriedade dela. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type FileEntry, type PageInfo, platform } from '../platform'
import { HistoryButtons } from '../ui/HistoryButtons'
import { EyeIcon, FilterIcon, FolderIcon, NewBaseIcon, PlusIcon, SortIcon, TagIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { Empty, Hint, Notice } from '../ui/messages'
import { NameInput } from '../ui/NameInput'
import { FilePicker } from '../ui/Picker'
import { PropertyIcon } from '../ui/PropertyInput'
import { VirtualList } from '../ui/VirtualList'
import { changeNote } from '../vault/cover'
import { baseOf, folderOf, isNote, joinPath, movedPath, plural, titleOf } from '../vault/names'
import type { OpenFile } from '../vault/open-file'
import { type Property, type PropertyType, type PropertyValue, putProperty, removeProperty, TYPES } from '../vault/properties'
import { BaseDoc, parseBase } from './base-doc'
import { CellEditor, CellValue, type Step } from './Cell'
import { FILE_FIELDS, GENERAL, keyOf, kindOfColumn, labelOf, NAME, sorted, typesOf, valueAt } from './columns'
import { type Column, FilterDialog, NewPropertyDialog, ShowDialog, SortDialog } from './dialogs'
import { isEmpty, type Scope, toText } from './expression'
import { demands, type Group, passes, sourceOf, withSource } from './filters'
import { type Pages, usePages } from './use-pages'

export interface BaseProps {
  file: OpenFile
  folders: string[]
  /** A pasta das notas novas, se a pessoa escolheu uma. */
  newNotes: string | null
  /** O caminho para onde um link leva. */
  resolve(target: string): string | null
  openLink(target: string, newTab: boolean): void
  loadTags(): Promise<string[]>
  editNote(path: string, change: (text: string) => string | null): Promise<string | null>
  openFile(path: string, newTab?: boolean): void
  /** Devolve o motivo se não deu certo. */
  onRename(path: string, name: string): Promise<string | null>
  onTrash(path: string): void
  showMenu(menu: MenuState): void
  onError(error: unknown): void
}

interface Memory {
  doc: BaseDoc
  pages: Pages | null
  view: number
}
interface Place {
  path: string
  id: string
}

const ROW = 36
const WIDTH = 180
const NAME_WIDTH = 280
const MIN_WIDTH = 60

const blank = (value: PropertyValue | undefined) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)

export function BaseOrError(props: BaseProps) {
  const { file } = props
  const problem = useMemo(() => {
    try {
      parseBase(file.text)
      return null
    } catch (error) {
      return (error as Error).message
    }
  }, [file])
  return problem ? <Empty>{problem} O arquivo não foi alterado.</Empty> : <Base {...props} />
}

function Base({ file, folders, newNotes, resolve, openLink, loadTags, editNote, openFile, onRename, onTrash, showMenu, onError }: BaseProps) {
  const [memory] = useState<Memory>(() => {
    const before = file.memory.view as Memory | undefined
    const now = { doc: BaseDoc.of(file, before?.doc), pages: before?.pages ?? null, view: before?.view ?? 0 }
    file.memory.view = now
    return now
  })
  const { doc } = memory
  const [data, setData] = useState(doc.data)
  const [, redraw] = useState(0)
  useEffect(() => {
    doc.onChange = () => {
      setData(doc.data)
      // Desfazer pode ter mudado só uma página.
      redraw((count) => count + 1)
    }
    return () => {
      doc.onChange = () => {}
      void file.flush()
    }
  }, [doc, file])
  doc.onError = onError

  const [viewAt, setViewAt] = useState(memory.view)
  const at = Math.min(viewAt, data.views.length - 1)
  memory.view = at
  const view = data.views[at]

  /** Páginas criadas agora ficam na tabela mesmo que os filtros não as deixem passar. */
  const [created, setCreated] = useState<string[]>([])
  const [active, setActive] = useState<Place | null>(null)
  const [editing, setEditing] = useState(false)
  const [naming, setNaming] = useState<string | null>(null)
  const { pages, load, wrote } = usePages(
    memory.pages,
    (from, to) => {
      setCreated((list) => list.map((path) => movedPath(path, from, to)))
      setActive((place) => place && { ...place, path: movedPath(place.path, from, to) })
    },
    onError
  )
  memory.pages = pages

  // Linhas
  const scopeOf = useMemo(() => {
    const self = pages?.get(file.path) ?? null
    return (page: PageInfo): Scope => ({ page, self, formulas: data.formulas, resolve, pageAt: (path) => pages?.get(path) })
  }, [pages, data, resolve, file])
  const { rows, inBase, problems } = useMemo(() => {
    const problems = new Map<string, string>()
    const scopes = [...(pages?.values() ?? [])].map(scopeOf)
    const inBase = scopes.filter((scope) => passes(data.filter, scope, problems))
    const kept = new Set(created)
    const passed = new Set(inBase.filter((scope) => passes(view.filter, scope, problems)))
    const rows = sorted(
      scopes.filter((scope) => passed.has(scope) || kept.has(scope.page.path)),
      view.sort
    )
    return { rows: view.limit ? rows.slice(0, view.limit) : rows, inBase, problems }
  }, [pages, scopeOf, data, view, created])
  const types = useMemo(() => typesOf(inBase.map(({ page }) => page), data), [inBase, data])
  const kindOf = (id: string) => kindOfColumn(id, types, () => rows)
  const source = useMemo(() => sourceOf(data.filter), [data])

  /** Todas as colunas que esta base pode ter. */
  const columns = useMemo(
    (): Column[] => [
      ...[...types.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((key) => ({ id: `note.${key}`, label: labelOf(`note.${key}`, data), type: types.get(key)! })),
      ...[...data.formulas.keys()].map((name) => ({ id: `formula.${name}`, label: labelOf(`formula.${name}`, data), type: 'text' as const })),
      ...Object.entries(FILE_FIELDS).map(([id, { type }]) => ({ id, label: labelOf(id, data), type }))
    ],
    [types, data]
  )
  /** Nas janelas, as da tabela vêm primeiro. */
  const rank = ({ id }: Column) => (view.columns.includes(id) ? 0 : GENERAL.includes(id) ? 1 : 2)
  const listed = [...columns].sort((a, b) => rank(a) - rank(b))
  /** As que a base usa: Nome, as da pessoa e as que toda página tem. As de outras páginas ficam de fora. */
  const known = [
    NAME,
    ...[...new Set([...data.types.keys(), ...data.labels.keys(), ...data.views.flatMap((view) => view.columns), ...[...data.formulas.keys()].map((name) => `formula.${name}`)].filter((id) => !GENERAL.includes(id)))].sort((a, b) => labelOf(a, data).localeCompare(labelOf(b, data), 'pt-BR')),
    ...GENERAL.slice(1)
  ].flatMap((id) => columns.filter((column) => column.id === id))
  const columnOf = (id: string): Column => columns.find((column) => column.id === id) ?? { id, label: labelOf(id, data), type: 'text' }
  const [sizing, setSizing] = useState<{ id: string; width: number } | null>(null)
  const widthOf = (id: string) => (sizing?.id === id ? sizing.width : (view.widths.get(id) ?? (id === NAME ? NAME_WIDTH : WIDTH)))
  const template = `${view.columns.map((id) => `${widthOf(id)}px`).join(' ')} ${ROW}px`

  // Mudanças nas páginas, uma por vez
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const changePage = (path: string, change: (yaml: string) => string | null) => {
    const result = queue.current.then(async () => {
      const text = await editNote(path, (text) => changeNote(text, change))
      if (text === null) throw new Error(`As propriedades de ${titleOf(path)} têm um erro ou um formato que o app não muda. Abra a página para ver.`)
      void wrote(path, text)
    })
    queue.current = result.catch(() => {})
    return result
  }
  const itemOf = (page: PageInfo, key: string) => page.props?.find((item) => item.key === key)
  /** A propriedade como ela é editada nesta página, ou null se aqui não dá. */
  const editable = (page: PageInfo, id: string): Property | null => {
    const key = keyOf(id)
    if (key === null || !isNote(page.path) || !page.props) return null
    const own = itemOf(page, key)
    if (own && (own.type === 'other' || !blank(own.value))) return own.type === 'other' ? null : own
    const type = types.get(key) ?? 'text'
    return { key, type, value: type === 'list' ? [] : type === 'check' ? false : null }
  }
  const setValue = async (page: PageInfo, { key, type }: Property, value: PropertyValue) => {
    if (type === 'other') return
    const before = itemOf(page, key)
    if ((blank(before?.value) && blank(value)) || JSON.stringify(before?.value) === JSON.stringify(value)) return
    await doc.perform({
      undo: () => changePage(page.path, (yaml) => (before ? putProperty(yaml, key, before.value, before.type as PropertyType) : (removeProperty(yaml, key) ?? yaml))),
      redo: () => changePage(page.path, (yaml) => putProperty(yaml, key, value, type))
    })
  }

  // Andar e editar
  const box = useRef<HTMLDivElement>(null)
  /** A linha que a lista traz para a tela. */
  const [show, setShow] = useState(-1)
  const rowAt = (path?: string) => rows.findIndex(({ page }) => page.path === path)
  const select = (place: Place | null, edit = false) => {
    setActive(place)
    setEditing(edit)
  }
  const move = (down: number, right: number) => {
    if (!active) return
    const row = Math.max(0, Math.min(rows.length - 1, rowAt(active.path) + down))
    const column = Math.max(0, Math.min(view.columns.length - 1, view.columns.indexOf(active.id) + right))
    if (!rows[row]) return
    select({ path: rows[row].page.path, id: view.columns[column] })
    setShow(row)
  }
  /** Enter ou um clique: marca, edita ou abre. */
  const enter = (page: PageInfo, id: string) => {
    const item = editable(page, id)
    select({ path: page.path, id }, item !== null && item.type !== 'check')
    if (item?.type === 'check') void setValue(page, item, item.value !== true)
  }
  const done = (page: PageInfo, item: Property, value: PropertyValue | undefined, step: Step) => {
    setEditing(false)
    if (value !== undefined) void setValue(page, item, value)
    if (step) move(step === 'down' ? 1 : 0, step === 'right' ? 1 : step === 'left' ? -1 : 0)
  }
  useLayoutEffect(() => {
    if (!active || editing || naming) return
    const { activeElement } = document
    if (activeElement !== document.body && !box.current!.contains(activeElement)) return
    const cell = box.current!.querySelector<HTMLElement>('[data-active]')
    cell?.focus({ preventScroll: true })
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, editing, naming, show])

  const onKey = (event: KeyboardEvent) => {
    const { key, ctrlKey, shiftKey, altKey, metaKey } = event
    const target = event.target as HTMLElement
    if (altKey || metaKey) return
    if (ctrlKey && key.toLowerCase() === 'z') void (shiftKey ? doc.redo() : doc.undo())
    else if (ctrlKey && key.toLowerCase() === 'y') void doc.redo()
    else if (ctrlKey || !active || (target !== document.body && !target.closest('[role=gridcell]'))) return
    else {
      const page = rows[rowAt(active.path)]?.page
      if (!page) return
      const item = editable(page, active.id)
      const steps: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], PageDown: [10, 0], PageUp: [-10, 0], Home: [-Infinity, 0], End: [Infinity, 0] }
      if (key in steps) move(...steps[key])
      else if (key === 'Enter') active.id === NAME ? openFile(page.path) : enter(page, active.id)
      else if (key === ' ' && item?.type === 'check') enter(page, active.id)
      else if (key === 'F2') setNaming(page.path)
      else if ((key === 'Delete' || key === 'Backspace') && item) void setValue(page, item, item.type === 'list' ? [] : item.type === 'check' ? false : null)
      else if (key === 'Escape') {
        select(null)
        ;(document.activeElement as HTMLElement | null)?.blur()
      } else return
    }
    event.preventDefault()
  }
  const root = useRef<HTMLDivElement>(null)
  const listener = useRef(onKey)
  listener.current = onKey
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (document.querySelector('dialog[open], .menu') || target instanceof HTMLInputElement) return
      if (target === document.body || root.current!.contains(target)) listener.current(event)
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  // Páginas novas
  const busy = useRef(false)
  const newPage = async () => {
    if (busy.current) return
    busy.current = true
    try {
      const wanted = demands(data.filter, view.filter)
      const folder = wanted.find(({ op }) => op === 'in')?.value.replace(/^\/+|\/+$/g, '')
      const path = await platform.createFile(joinPath(folder ?? newNotes ?? folderOf(file.path), 'Sem título.md'))
      const values = new Map<string, { type: PropertyType; value: PropertyValue }>()
      for (const { id, op, value } of wanted) {
        const key = id === 'file.tags' ? 'tags' : keyOf(id)
        if (key === null) continue
        const type = key === 'tags' ? 'list' : (types.get(key) ?? 'text')
        const before = values.get(key)?.value
        const next = op === 'on' ? true : type === 'list' ? [...(Array.isArray(before) ? before : []), value] : type === 'number' ? Number(value) : value
        values.set(key, { type: op === 'on' ? 'check' : type, value: next })
      }
      if (values.size) await changePage(path, (yaml) => [...values].reduce<string | null>((yaml, [key, { type, value }]) => (yaml === null ? null : putProperty(yaml, key, value, type)), yaml))
      await load([path])
      setCreated((list) => [...list, path])
      select({ path, id: view.columns.includes(NAME) ? NAME : view.columns[0] })
      setNaming(path)
    } catch (error) {
      onError(error)
    } finally {
      busy.current = false
    }
  }
  // A linha nova pode ter ficado longe do que está na tela.
  useEffect(() => {
    if (naming) setShow(rowAt(naming))
  }, [naming])

  // Janelas e menus
  const [open, setOpen] = useState<'filter' | 'sort' | 'show' | 'folder' | 'tag' | null>(null)
  const [tags, setTags] = useState<string[]>([])
  /** A coluna que está mudando de nome. */
  const [labeling, setLabeling] = useState<string | null>(null)
  const asFiles = (paths: string[]): FileEntry[] => paths.map((path) => ({ path, size: 0, mtime: 0 }))
  const setSource = (from: { folder?: string; tag?: string }) => doc.setFilter(null, withSource(data.filter, from))
  const sourceMenu = (): MenuItem[] => [
    { label: 'Todo o cofre', checked: !source.folders.length && !source.tags.length, run: () => setSource({}) },
    { label: 'Escolher uma pasta…', checked: source.folders.length > 0, run: () => setOpen('folder') },
    {
      label: 'Escolher uma tag…',
      checked: source.tags.length > 0,
      run: () =>
        void loadTags().then((tags) => {
          setTags(tags)
          setOpen('tag')
        }, onError)
    }
  ]
  /** O tipo da propriedade que está sendo criada. */
  const [adding, setAdding] = useState<PropertyType | null>(null)
  const typeMenu = (): MenuItem[] => (Object.keys(TYPES) as PropertyType[]).map((type) => ({ label: TYPES[type], run: () => setAdding(type) }))
  const addProperty = (key: string, type: PropertyType) => {
    doc.addColumn(at, `note.${key}`, type)
    // A coluna nova é a última, e pode estar fora da tela.
    requestAnimationFrame(() => box.current?.querySelector('.list')?.scrollBy({ left: 1e6 }))
  }
  const hide = (id: string) => doc.hideColumn(at, id, columnOf(id).type)
  const headMenu = (id: string): MenuItem[] => {
    const place = view.columns.indexOf(id)
    const now = view.sort.length === 1 && view.sort[0].id === id ? view.sort[0] : null
    const shift = (by: number) => {
      const next = view.columns.toSpliced(place, 1)
      doc.setColumns(at, next.toSpliced(place + by, 0, id))
    }
    return [
      { label: 'Ordem crescente', checked: now?.down === false, run: () => doc.setSort(at, [{ id, down: false }]) },
      { label: 'Ordem decrescente', checked: now?.down === true, run: () => doc.setSort(at, [{ id, down: true }]) },
      ...(view.sort.some((item) => item.id === id) ? [{ label: 'Tirar a ordem', run: () => doc.setSort(at, view.sort.filter((item) => item.id !== id)) }] : []),
      'line',
      { label: 'Mudar o nome', run: () => setLabeling(id) },
      ...(place > 0 ? [{ label: 'Mover para a esquerda', run: () => shift(-1) }] : []),
      ...(place < view.columns.length - 1 ? [{ label: 'Mover para a direita', run: () => shift(1) }] : []),
      ...(view.columns.length > 1 ? [{ label: 'Ocultar coluna', run: () => hide(id) }] : []),
      ...(keyOf(id) !== null && !GENERAL.includes(id) ? [{ label: 'Tirar da base', run: () => doc.dropColumn(id) }] : [])
    ]
  }
  const rowMenu = (event: React.MouseEvent, path: string, id: string) => {
    event.preventDefault()
    select({ path, id })
    showMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: 'Abrir', run: () => openFile(path) },
        { label: 'Abrir em outra aba', run: () => openFile(path, true) },
        ...(view.columns.includes(NAME) ? [{ label: 'Renomear', shortcut: 'F2', run: () => setNaming(path) }] : []),
        'line',
        { label: 'Excluir', danger: true, run: () => onTrash(path) }
      ]
    })
  }
  /** Os valores de uma coluna, dos mais usados para os menos. */
  const valuesOf = (id: string) => {
    if (id === 'file.folder') return folders
    const counts = new Map<string, number>()
    for (const scope of inBase) {
      const value = valueAt(id, scope)
      if (value instanceof Error || isEmpty(value)) continue
      for (const item of Array.isArray(value) ? value : [value]) counts.set(toText(item), (counts.get(toText(item)) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([text]) => text)
  }
  const suggestFor = (key: string) => async () => {
    if (key === 'tags') return loadTags()
    // Como está na página, para um [[link]] continuar sendo um link.
    const texts = inBase.flatMap(({ page }) => itemOf(page, key)?.value ?? [])
    return [...new Set(texts.map(String))].filter(Boolean).slice(0, 200)
  }

  const shared: Group = data.filter.join === 'and' ? { join: 'and', items: source.rest } : data.filter
  const setShared = (group: Group) => {
    const kept = data.filter.join === 'and' ? data.filter.items.filter((item) => !source.rest.includes(item)) : []
    doc.setFilter(null, group.join === 'and' ? { join: 'and', items: [...kept, ...group.items] } : kept.length ? { join: 'and', items: [...kept, ...(group.items.length ? [group] : [])] } : group, 'filtro da base')
  }
  const from = [...source.folders.map((folder) => baseOf(folder) || 'Todo o cofre'), ...source.tags.map((tag) => `#${tag.replace(/^#/, '')}`)]
  const filters = view.filter.items.length + source.rest.length

  const cell = (scope: Scope, id: string) => {
    const { page } = scope
    const here = active?.path === page.path && active.id === id
    const item = editable(page, id)
    if (here && editing && item)
      return <CellEditor item={item} suggest={suggestFor(item.key)} onDone={(value, step) => done(page, item, value, step)} />
    if (id === NAME) {
      const name = titleOf(page.path)
      return naming === page.path ? (
        <NameInput
          name={name}
          label="Nome da página"
          onSubmit={(next) => onRename(page.path, next)}
          onClose={() => setNaming(null)}
        />
      ) : (
        <button
          className="base-name ellipsis"
          tabIndex={-1}
          title={page.path}
          onClick={(event) => {
            event.stopPropagation()
            openFile(page.path, event.ctrlKey)
          }}
        >
          {name}
        </button>
      )
    }
    if (item?.type === 'check') return <CellValue id={id} value={item.value === true} onOpen={openLink} />
    if (keyOf(id) !== null && itemOf(page, keyOf(id)!)?.type === 'other') return <span className="muted">Abra a página para ver</span>
    return <CellValue id={id} value={valueAt(id, scope)} onOpen={openLink} />
  }

  return (
    <div ref={root} className="base">
      <div className="base-bar" role="toolbar" aria-label="Base">
        {data.views.length > 1 && (
          <MenuButton className="labeled" showMenu={showMenu} items={() => data.views.map(({ name }, i) => ({ label: name, checked: i === at, run: () => setViewAt(i) }))}>
            <NewBaseIcon />
            {view.name}
          </MenuButton>
        )}
        <MenuButton className="labeled" showMenu={showMenu} items={sourceMenu}>
          {source.tags.length && !source.folders.length ? <TagIcon /> : <FolderIcon />}
          <span className="ellipsis">{from.join(', ') || 'Todo o cofre'}</span>
        </MenuButton>
        <span className="muted base-count" role="status">
          {pages && plural(rows.length, 'página', 'páginas')}
        </span>
        <button className="labeled" aria-pressed={filters > 0} onClick={() => setOpen('filter')}>
          <FilterIcon />
          {filters ? `Filtrar (${filters})` : 'Filtrar'}
        </button>
        <button className="labeled" aria-pressed={view.sort.length > 0} onClick={() => setOpen('sort')}>
          <SortIcon />
          Ordenar
        </button>
        <button className="labeled" onClick={() => setOpen('show')}>
          <EyeIcon />
          Exibir
        </button>
        <HistoryButtons doc={doc} />
        <button className="labeled base-new" onClick={() => void newPage()}>
          <PlusIcon />
          Nova página
        </button>
      </div>
      {view.missing.length > 0 && <Hint>Esta tabela também usa {view.missing.join(' e ')}. O app ainda não mostra isso, mas nada foi tirado do arquivo.</Hint>}
      {[...problems].slice(0, 3).map(([text, message]) => (
        <Notice key={text} text={`O filtro ${text} não valeu: ${message}.`}>
          <button onClick={() => setOpen('filter')}>Ver filtros</button>
        </Notice>
      ))}
      <div ref={box} className="base-table" role="grid" aria-label={titleOf(file.path)} aria-rowcount={rows.length + 1} aria-colcount={view.columns.length} style={{ '--columns': template, '--pinned': `${view.columns[0] === NAME ? widthOf(NAME) : 0}px` } as React.CSSProperties}>
        <VirtualList
          items={rows}
          rowHeight={ROW}
          show={show}
          header={
            <div className="base-row base-head" role="row">
              {view.columns.map((id) => {
                const { label, type } = columnOf(id)
                const order = view.sort.find((item) => item.id === id)
                return (
                  <div key={id} role="columnheader" className={id === NAME && id === view.columns[0] ? 'pinned' : undefined} aria-sort={order && (order.down ? 'descending' : 'ascending')} title={label === labelOf(id) ? undefined : `Nas páginas: ${labelOf(id)}`}>
                    {labeling === id ? (
                      <NameInput
                        name={label}
                        label="Nome da coluna"
                        placeholder={labelOf(id)}
                        check={() => null}
                        // Vazio, volta o nome de origem.
                        onSubmit={async (next) => {
                          doc.setLabel(id, next && next !== labelOf(id) ? next : null)
                          return null
                        }}
                        onClose={() => setLabeling(null)}
                      />
                    ) : (
                      <MenuButton className="labeled" showMenu={showMenu} items={() => headMenu(id)} onDoubleClick={() => setLabeling(id)}>
                        <PropertyIcon name={id.slice(id.indexOf('.') + 1)} type={type} />
                        <span className="ellipsis">{label}</span>
                        {order && <span aria-hidden>{order.down ? '↓' : '↑'}</span>}
                      </MenuButton>
                    )}
                    <span
                      className="base-grip"
                      title="Arraste para mudar a largura"
                      onPointerDown={(event) => {
                        event.currentTarget.setPointerCapture(event.pointerId)
                        setSizing({ id, width: widthOf(id) })
                      }}
                      onPointerMove={(event) => {
                        if (!sizing) return
                        const { left } = event.currentTarget.parentElement!.getBoundingClientRect()
                        setSizing({ id, width: Math.max(MIN_WIDTH, Math.round(event.clientX - left)) })
                      }}
                      onLostPointerCapture={() => {
                        if (sizing && sizing.width !== (view.widths.get(id) ?? (id === NAME ? NAME_WIDTH : WIDTH))) doc.setWidth(at, id, sizing.width)
                        setSizing(null)
                      }}
                    />
                  </div>
                )
              })}
              <span className="base-plus">
                <MenuButton label="Nova propriedade" showMenu={showMenu} items={typeMenu}>
                  <PlusIcon />
                </MenuButton>
              </span>
            </div>
          }
          render={(scope) => (
            <div key={scope.page.path} className="base-row" role="row">
              {view.columns.map((id) => {
                const { page } = scope
                const here = active?.path === page.path && active.id === id
                return (
                  <div
                    key={id}
                    role="gridcell"
                    tabIndex={here ? 0 : -1}
                    data-active={here || undefined}
                    className={id === NAME && id === view.columns[0] ? 'pinned' : undefined}
                    data-editable={editable(page, id) !== null || undefined}
                    onClick={() => (here && editing) || naming === page.path || enter(page, id)}
                    onContextMenu={(event) => rowMenu(event, page.path, id)}
                  >
                    {cell(scope, id)}
                  </div>
                )
              })}
            </div>
          )}
        />
        {pages && !rows.length && <Hint>{inBase.length ? 'Nenhuma página passa nos filtros.' : 'Ainda não há páginas aqui.'}</Hint>}
      </div>

      {open === 'filter' && (
        <FilterDialog
          // Aqui valem também as tags escritas no texto.
          columns={listed.filter(({ id }) => id !== 'note.tags')}
          kindOf={kindOf}
          valuesOf={valuesOf}
          own={view.filter}
          shared={shared}
          onOwn={(group) => doc.setFilter(at, group, 'filtro da tabela')}
          onShared={setShared}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'sort' && <SortDialog sort={view.sort} columns={listed.filter(({ id }) => id !== 'file.tags')} onChange={(sort) => doc.setSort(at, sort)} onClose={() => setOpen(null)} />}
      {open === 'show' && (
        <ShowDialog
          shown={view.columns}
          columns={known}
          onToggle={(id, show) => (show ? doc.setColumns(at, [...view.columns, id]) : hide(id))}
          onClose={() => setOpen(null)}
        />
      )}
      {adding && <NewPropertyDialog type={adding} shown={view.columns} columns={columns} onAdd={addProperty} onClose={() => setAdding(null)} />}
      {open === 'folder' && <FilePicker label="Escolha a pasta das páginas" files={asFiles(folders)} recent={[]} onPick={(folder) => setSource({ folder })} onClose={() => setOpen(null)} />}
      {open === 'tag' && <FilePicker label="Escolha a tag das páginas" files={asFiles(tags)} recent={[]} onPick={(tag) => setSource({ tag })} onClose={() => setOpen(null)} />}
    </div>
  )
}
