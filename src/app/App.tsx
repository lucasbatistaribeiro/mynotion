import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '../canvas/Canvas'
import { Editor } from '../editor/Editor'
import { type FileEntry, platform } from '../platform'
import { LinkResolver } from '../vault/links'
import { OpenFile, type SaveStatus } from '../vault/open-file'
import { baseOf, folderOf, joinPath, movedPath, titleOf } from '../vault/names'
import { MoveDialog, TrashDialog } from './dialogs'
import { FileTree, type Sort, SORTS, type TreeItem } from './FileTree'
import { CollapseIcon, MoreIcon, NewCanvasIcon, NewFolderIcon, NewNoteIcon, SortIcon, TrashIcon } from './icons'
import { Menu, type MenuState } from './Menu'
import { NameInput } from './NameInput'
import { SearchPanel } from './SearchPanel'

const vaultName = (path: string) => path.replace(/^.*[\\/]/, '')
const messageOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const TOAST_TIME = 8000

const SYNC_TEXT = { syncing: 'Sincronizando…', synced: 'Sincronizado', offline: 'Sem internet', error: 'Erro ao sincronizar' }

export function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [files, setFiles] = useState<FileEntry[]>([])
  const [folders, setFolders] = useState<string[]>([])
  const [openFolders, setOpenFolders] = useState<ReadonlySet<string>>(new Set())
  const [selected, setSelected] = useState<TreeItem | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState(false)
  const [sort, setSort] = useState<Sort>(() => {
    const saved = localStorage.getItem('ordem')
    return saved && saved in SORTS ? (saved as Sort) : 'name'
  })
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [moving, setMoving] = useState<TreeItem | null>(null)
  const [showTrash, setShowTrash] = useState(false)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const [openPathNow, setOpenPathNow] = useState<string | null>(null)
  const [panel, setPanel] = useState<'files' | 'search'>('files')
  const [index, setIndex] = useState<{ busy: boolean; text: string }>({ busy: true, text: '' })
  const [open, setOpen] = useState<OpenFile | null>(null)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [backlinks, setBacklinks] = useState<string[]>([])
  const [sync, setSync] = useState<{ text: string; detail?: string } | null>(null)
  const [error, setError] = useState('')
  const current = useRef<OpenFile | null>(null)
  const request = useRef(0)

  const show = useCallback((file: OpenFile | null) => {
    if (current.current) current.current.onStatus = () => {}
    current.current = file
    if (file) file.onStatus = setStatus
    setStatus('saved')
    setEditingTitle(false)
    setOpen(file)
    setOpenPathNow(file?.path ?? null)
  }, [])

  const load = useCallback(
    async (path: string) => {
      const id = ++request.current
      setError('')
      try {
        await current.current?.flush()
        // Uma edição que não pôde ser gravada não é descartada ao trocar de nota.
        if (current.current?.dirty) return
        const file = await OpenFile.open(path)
        if (id === request.current) show(file)
      } catch (e) {
        setError(messageOf(e))
      }
    },
    [show]
  )

  const openPath = useCallback(
    (path: string) => {
      if (path === current.current?.path) return
      if (/\.(md|canvas)$/i.test(path)) void load(path)
      else setError(`Ainda não dá para abrir ${titleOf(path)} no app.`)
    },
    [load]
  )

  const reload = useCallback(async () => {
    const file = current.current
    if (!file) return
    file.discard()
    await load(file.path)
  }, [load])

  useEffect(() => {
    const stop = platform.onVaultEvent((event) => {
      if (event.type === 'files') {
        setFiles(event.files)
        setFolders(event.folders)
      } else if (event.type === 'moved') {
        const { from, to } = event
        const file = current.current
        if (file) {
          file.path = movedPath(file.path, from, to)
          setOpenPathNow(file.path)
        }
        setOpenFolders((open) => new Set([...open].map((path) => movedPath(path, from, to))))
        setSelected((item) => item && { ...item, path: movedPath(item.path, from, to) })
      }
      else if (event.type === 'progress') setIndex({ busy: true, text: `Indexando ${event.done} de ${event.total}` })
      else if (event.type === 'ready')
        setIndex({ busy: false, text: `${event.total} arquivos, ${event.indexed} lidos em ${event.ms} ms` })
      else if (event.type === 'sync') {
        setSync({ text: SYNC_TEXT[event.state], detail: event.message })
        if (event.copies?.length) setError(`Duas versões mudaram o mesmo trecho. A outra foi salva em ${event.copies.map(titleOf).join(', ')}.`)
      } else if (event.type === 'error') setError(event.message)
      else if (event.type === 'changed') {
        const file = current.current
        if (!file || !event.paths.includes(file.path)) return
        file.changedOutside().then(
          (changed) => {
            if (!changed || current.current !== file) return
            // Com edição pendente, a gravação percebe a mudança e pergunta.
            if (file.dirty) void file.flush()
            else void reload()
          },
          () => current.current === file && setError(`${titleOf(file.path)} foi apagado ou movido fora do app.`)
        )
      }
    })
    platform.openInitialVault().then(setVault, (e) => setError(messageOf(e)))
    return stop
  }, [reload])

  useEffect(() => {
    const flush = () => void current.current?.flush()
    window.addEventListener('beforeunload', flush)
    window.addEventListener('blur', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('blur', flush)
    }
  }, [])

  useEffect(() => {
    setBacklinks([])
    if (!openPathNow || index.busy) return
    let active = true
    platform.backlinks(openPathNow).then((paths) => active && setBacklinks(paths), () => {})
    return () => {
      active = false
    }
  }, [openPathNow, index.busy, files])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_TIME)
    return () => clearTimeout(timer)
  }, [toast])

  /** Grava a nota aberta e então altera a pasta. Devolve o motivo se não deu certo. */
  const act = useCallback(async (task: () => Promise<void>): Promise<string | null> => {
    await current.current?.flush()
    if (current.current?.dirty) return 'A nota aberta ainda tem texto não salvo. Resolva isso antes.'
    try {
      await task()
      return null
    } catch (e) {
      return messageOf(e)
    }
  }, [])
  const run = useCallback(
    async (task: () => Promise<void>) => {
      setError('')
      const problem = await act(task)
      if (problem) setError(problem)
    },
    [act]
  )

  const reveal = useCallback((folder: string) => {
    setOpenFolders((open) => {
      const next = new Set(open)
      for (let path = folder; path; path = folderOf(path)) next.add(path)
      return next
    })
  }, [])

  /** Cria e abre, com o título pronto para ser escrito. */
  const create = useCallback(
    (path: string, nameIt = true) =>
      run(async () => {
        const created = await platform.createFile(path)
        reveal(folderOf(created))
        await load(created)
        setSelected({ path: created, folder: false })
        if (nameIt && current.current?.path === created) setEditingTitle(true)
      }),
    [run, reveal, load]
  )
  const folderHere = selected ? (selected.folder ? selected.path : folderOf(selected.path)) : folderOf(openPathNow ?? '')
  const createNote = (folder: string) => void create(joinPath(folder, 'Sem título.md'))
  const createCanvas = (folder: string) => void create(joinPath(folder, 'Sem título.canvas'))
  const createFolder = (folder: string) =>
    void run(async () => {
      const created = await platform.createFolder(folder)
      reveal(folder)
      setPanel('files')
      setSelected({ path: created, folder: true })
      setRenaming(created)
    })

  const moveTo = async (from: string, to: string) => {
    if (from === to) return
    const { updated, failed } = await platform.move(from, to)
    if (failed.length) setError(`Os links não puderam ser atualizados em: ${failed.map(titleOf).join(', ')}.`)
    if (updated) setToast({ text: `Links atualizados em ${plural(updated, 'arquivo', 'arquivos')}.` })
  }
  const rename = (item: TreeItem, name: string) => {
    // A extensão não aparece e não muda. Em arquivos que não são nota nem canvas, ela faz parte do nome.
    const extension = item.folder ? '' : baseOf(item.path).slice(titleOf(item.path).length)
    return act(() => moveTo(item.path, joinPath(folderOf(item.path), name + extension)))
  }
  const moveInto = (from: string, folder: string) =>
    void run(async () => {
      await moveTo(from, joinPath(folder, baseOf(from)))
      reveal(folder)
    })

  const restore = async (id: string) => {
    const path = await platform.restore(id)
    reveal(folderOf(path))
    setToast({ text: `${titleOf(path)} voltou para ${folderOf(path) || 'a raiz do cofre'}.` })
  }
  const trash = (item: TreeItem) =>
    void run(async () => {
      const id = await platform.trash(item.path)
      const file = current.current
      if (file && movedPath(file.path, item.path, '') !== file.path) show(null)
      setSelected(null)
      setToast({ text: `${titleOf(item.path)} foi para a lixeira.`, undo: () => void run(() => restore(id)) })
    })

  const itemMenu = (item: TreeItem, renameIt: () => void): MenuState['items'] => [
    ...(item.folder
      ? ([
          { label: 'Nova nota', run: () => createNote(item.path) },
          { label: 'Novo canvas', run: () => createCanvas(item.path) },
          { label: 'Nova pasta', run: () => createFolder(item.path) },
          'line'
        ] as const)
      : []),
    { label: 'Renomear', run: renameIt },
    { label: 'Mover para…', run: () => setMoving(item) },
    ...(item.folder ? [] : [{ label: 'Duplicar', run: () => void run(async () => void (await platform.duplicate(item.path))) }]),
    { label: 'Mostrar na pasta', run: () => void run(() => platform.showInFolder(item.path)) },
    'line',
    { label: 'Excluir', run: () => trash(item), danger: true }
  ]
  const treeMenu = (event: React.MouseEvent, item: TreeItem | null) => {
    event.preventDefault()
    event.stopPropagation()
    if (item) setSelected(item)
    const items = item
      ? itemMenu(item, () => setRenaming(item.path))
      : [
          { label: 'Nova nota', run: () => createNote('') },
          { label: 'Novo canvas', run: () => createCanvas('') },
          { label: 'Nova pasta', run: () => createFolder('') }
        ]
    setMenu({ x: event.clientX, y: event.clientY, items })
  }
  const below = (event: React.MouseEvent) => {
    const { left, bottom } = event.currentTarget.getBoundingClientRect()
    return { x: left, y: bottom + 4 }
  }
  const closeMenu = useCallback(() => setMenu(null), [])

  const onShortcut = (event: KeyboardEvent) => {
    if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'n') createNote(folderHere)
    else if (event.key === 'F2' && open) setEditingTitle(true)
    else return
    event.preventDefault()
  }
  const shortcut = useRef(onShortcut)
  shortcut.current = onShortcut
  useEffect(() => {
    if (!vault) return
    const listener = (event: KeyboardEvent) => shortcut.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [vault])

  const links = useMemo(() => new LinkResolver(files.map((file) => file.path)), [files])
  const preview = useMemo(
    () => ({
      imageUrl: (target: string) => {
        const path = links.resolve(target)
        return path && platform.assetUrl(path)
      },
      linkExists: (target: string) => links.resolve(target) !== null,
      openLink: (target: string) => {
        if (/^https?:\/\//i.test(target)) return void window.open(target)
        const path = links.resolve(target)
        if (path) openPath(path)
        else {
          const name = target.split('#')[0].trim().replace(/\.md$/i, '')
          if (/\.(png|jpe?g|gif|webp|svg|pdf|canvas)$/i.test(name)) setError(`${name} não está no cofre.`)
          else if (name) void create(`${name}.md`, false)
        }
      }
    }),
    [links, openPath, create]
  )

  const pick = async () => {
    try {
      await current.current?.flush()
      if (current.current?.dirty) return
      const path = await platform.pickVault()
      if (!path) return
      show(null)
      setError('')
      setOpenFolders(new Set())
      setSelected(null)
      setToast(null)
      setVault(path)
    } catch (e) {
      setError(messageOf(e))
    }
  }

  if (!vault) {
    return (
      <main className="welcome">
        <h1>mynotion</h1>
        <p>Escolha a pasta de um cofre.</p>
        <button className="primary" onClick={pick}>
          Abrir cofre
        </button>
        {error && <p role="alert">{error}</p>}
      </main>
    )
  }

  const statusText =
    status === 'saved' ? 'Salvo' : status === 'pending' ? 'Salvando…' : status === 'conflict' ? 'Não salvo' : status.error

  return (
    <div className="shell">
      <aside>
        <nav>
          <button aria-pressed={panel === 'files'} onClick={() => setPanel('files')}>
            Arquivos
          </button>
          <button aria-pressed={panel === 'search'} onClick={() => setPanel('search')}>
            Busca
          </button>
        </nav>
        {panel === 'files' ? (
          <>
            <div className="toolbar">
              <button className="icon" title="Nova nota (Ctrl+N)" aria-label="Nova nota" onClick={() => createNote(folderHere)}>
                <NewNoteIcon />
              </button>
              <button className="icon" title="Novo canvas" aria-label="Novo canvas" onClick={() => createCanvas(folderHere)}>
                <NewCanvasIcon />
              </button>
              <button className="icon" title="Nova pasta" aria-label="Nova pasta" onClick={() => createFolder(folderHere)}>
                <NewFolderIcon />
              </button>
              <button
                className="icon"
                title="Ordenar"
                aria-label="Ordenar"
                aria-haspopup="menu"
                onClick={(event) =>
                  setMenu({
                    ...below(event),
                    items: (Object.keys(SORTS) as Sort[]).map((key) => ({
                      label: SORTS[key],
                      checked: key === sort,
                      run: () => {
                        localStorage.setItem('ordem', key)
                        setSort(key)
                      }
                    }))
                  })
                }
              >
                <SortIcon />
              </button>
              <button className="icon" title="Recolher tudo" aria-label="Recolher tudo" onClick={() => setOpenFolders(new Set())}>
                <CollapseIcon />
              </button>
            </div>
            <FileTree
              files={files}
              folders={folders}
              sort={sort}
              open={openFolders}
              current={openPathNow ?? undefined}
              selected={selected?.path}
              renaming={renaming}
              onToggle={(path) =>
                setOpenFolders((open) => {
                  const next = new Set(open)
                  if (!next.delete(path)) next.add(path)
                  return next
                })
              }
              onSelect={setSelected}
              onOpen={openPath}
              onMenu={treeMenu}
              onRename={(item) => setRenaming(item?.path ?? null)}
              onSubmitName={rename}
              onTrash={trash}
              onMove={moveInto}
            />
          </>
        ) : (
          <SearchPanel indexing={index.busy} onOpen={openPath} />
        )}
        <div className="side-foot">
        <button className="vault ellipsis" onClick={pick} title={`${vault}\nTrocar de cofre`}>
          {vaultName(vault)}
        </button>
        <button className="icon" title="Lixeira" aria-label="Lixeira" onClick={() => setShowTrash(true)}>
          <TrashIcon />
        </button>
        </div>
      </aside>
      <main>
        <header>
          {open && openPathNow && editingTitle ? (
            <NameInput
              name={titleOf(openPathNow)}
              label="Título"
              onSubmit={(name) => rename({ path: openPathNow, folder: false }, name)}
              onClose={() => {
                setEditingTitle(false)
                document.querySelector<HTMLElement>('.cm-content')?.focus()
              }}
            />
          ) : (
            open &&
            openPathNow && (
              <button className="title ellipsis" title={`${openPathNow}\nRenomear (F2)`} onClick={() => setEditingTitle(true)}>
                {titleOf(openPathNow)}
              </button>
            )
          )}
          {open && openPathNow && (
            <span className="header-end">
              <span className="save-status">{statusText}</span>
              <button
                className="icon"
                title="Mais opções"
                aria-label="Mais opções"
                aria-haspopup="menu"
                onClick={(event) => setMenu({ ...below(event), items: itemMenu({ path: openPathNow, folder: false }, () => setEditingTitle(true)) })}
              >
                <MoreIcon />
              </button>
            </span>
          )}
        </header>
        {error && (
          <div className="notice" role="alert">
            <span>{error}</span>
            <button onClick={() => setError('')}>Fechar</button>
          </div>
        )}
        {status === 'conflict' && (
          <div className="notice" role="alert">
            <span>Este arquivo mudou fora do app enquanto você editava.</span>
            <button onClick={() => void open?.keepMine()}>Manter a minha versão</button>
            <button onClick={() => void reload()}>Usar a versão de fora</button>
          </div>
        )}
        <section className="content">
          {!open ? (
            <p className="empty">Abra uma nota ou um canvas.</p>
          ) : /\.canvas$/i.test(open.path) ? (
            <CanvasOrError key={fileKey(open)} file={open} openFile={openPath} />
          ) : (
            <Editor file={open} preview={preview} />
          )}
        </section>
        <footer>
          <span className="index-status">{index.text}</span>
          {sync && (
            <span className="sync-status" title={sync.detail}>
              {sync.text}
            </span>
          )}
          {open && <span title={backlinks.map(titleOf).join('\n')}>{backlinks.length} links inversos</span>}
        </footer>
      </main>
      {menu && <Menu {...menu} onClose={closeMenu} />}
      {moving && (
        <MoveDialog
          item={moving}
          folders={folders}
          onClose={() => setMoving(null)}
          onMove={(folder) => {
            setMoving(null)
            moveInto(moving.path, folder)
          }}
        />
      )}
      {showTrash && <TrashDialog onClose={() => setShowTrash(false)} onRestore={(item) => act(() => restore(item.id))} />}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              onClick={() => {
                setToast(null)
                toast.undo?.()
              }}
            >
              Desfazer
            </button>
          )}
          <button onClick={() => setToast(null)}>Fechar</button>
        </div>
      )}
    </div>
  )
}

const keys = new WeakMap<OpenFile, number>()
let nextKey = 0
function fileKey(file: OpenFile) {
  if (!keys.has(file)) keys.set(file, nextKey++)
  return keys.get(file)
}

function CanvasOrError({ file, openFile }: { file: OpenFile; openFile(path: string): void }) {
  const problem = useMemo(() => {
    try {
      JSON.parse(file.text || '{}')
      return ''
    } catch {
      return 'Este canvas tem um erro no arquivo e não pôde ser aberto. O arquivo não foi alterado.'
    }
  }, [file])
  return problem ? <p className="empty">{problem}</p> : <Canvas file={file} openFile={openFile} />
}
