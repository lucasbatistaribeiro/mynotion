import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, type CanvasProps } from '../canvas/Canvas'
import { parseCanvas } from '../canvas/json-canvas'
import { TimelineOrError } from '../timeline/Timeline'
import type { Suggestions } from '../editor/complete'
import { Editor, type EditorHandle } from '../editor/Editor'
import { type FileEntry, platform, type UpdateState } from '../platform'
import { LinkResolver } from '../vault/links'
import { baseOf, folderOf, joinPath, movedPath, plain, titleOf } from '../vault/names'
import { toEditor } from '../vault/text'
import type { OpenFile } from '../vault/open-file'
import { DEFAULTS, FONTS, type VaultSettings, WIDTHS } from '../vault/vault-settings'
import { findPaths, toEntries } from '../vault/find'
import { countWords, type Heading, outline } from '../vault/outline'
import { Dialog, MoveDialog, TrashDialog } from './dialogs'
import { FileTree, type Sort, SORTS, type TreeItem } from './FileTree'
import {
  BackIcon,
  CollapseIcon,
  CommandIcon,
  ForwardIcon,
  LeftPanelIcon,
  MoreIcon,
  NewCanvasIcon,
  NewTimelineIcon,
  NewFolderIcon,
  NewNoteIcon,
  QuickIcon,
  RightPanelIcon,
  SettingsIcon,
  SortIcon,
  TrashIcon
} from './icons'
import { Menu, type MenuState } from './Menu'
import { NameInput } from './NameInput'
import { type Command, CommandPalette, QuickOpen } from './Picker'
import { RIGHT_VIEWS, RightPanel, type RightView } from './RightPanel'
import { SearchPanel } from './SearchPanel'
import { readSetting, saveSetting, useSetting } from './settings'
import { ThemeButton } from './ThemeButton'
import { SettingsDialog } from './SettingsDialog'
import { Splitter } from './Splitter'
import { TabBar } from './TabBar'
import * as tabs from './tabs'
import { messageOf, useWorkspace } from './use-workspace'
import { VaultList, vaultName } from './VaultList'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const TOAST_TIME = 8000
const TEXT_DELAY = 300
const RECENT = 50

/** 'Ctrl+Shift+T', como aparece na paleta. */
function shortcutOf(event: KeyboardEvent) {
  const names: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→' }
  const key = names[event.key] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key)
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', key].filter(Boolean).join('+')
}

const SYNC_TEXT = { syncing: 'Sincronizando…', synced: 'Sincronizado', offline: 'Sem internet', error: 'Erro ao sincronizar' }

export function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [starting, setStarting] = useState(true)
  const [files, setFiles] = useState<FileEntry[]>([])
  const [folders, setFolders] = useState<string[]>([])
  const [openFolders, setOpenFolders] = useState<ReadonlySet<string>>(new Set())
  const [selected, setSelected] = useState<TreeItem | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [titleOfFile, setTitleOfFile] = useState<OpenFile | null>(null)
  const [sort, setSort] = useState<Sort>(() => {
    const saved = localStorage.getItem('ordem')
    return saved && saved in SORTS ? (saved as Sort) : 'name'
  })
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [moving, setMoving] = useState<TreeItem | null>(null)
  const [showTrash, setShowTrash] = useState(false)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const [panel, setPanel] = useState<'files' | 'search'>('files')
  const [query, setQuery] = useState('')
  const [coversHidden, setCoversHidden] = useSetting<boolean>('capas-ocultas', false)
  const [leftOpen, setLeftOpen] = useSetting<boolean>('painel-esquerdo', true)
  const [leftWidth, setLeftWidth] = useSetting<number>('largura-esquerda', 280)
  const [rightOpen, setRightOpen] = useSetting<boolean>('painel-direito', false)
  const [rightWidth, setRightWidth] = useSetting<number>('largura-direita', 280)
  const [savedView, setRightView] = useSetting<string>('vista-direita', 'links')
  const rightView: RightView = savedView in RIGHT_VIEWS ? (savedView as RightView) : 'links'
  const [picker, setPicker] = useState<'quick' | 'commands' | 'vaults' | 'settings' | null>(null)
  const [update, setUpdate] = useState<UpdateState>({ step: 'idle' })
  const [settings, setSettings] = useState<VaultSettings>(DEFAULTS)
  const [recent, setRecent] = useState<string[]>([])
  const [headings, setHeadings] = useState<Heading[]>([])
  const [size, setSize] = useState<{ words: number; characters: number } | null>(null)
  const [index, setIndex] = useState<{ busy: boolean; text: string }>({ busy: true, text: '' })
  const [backlinks, setBacklinks] = useState<string[]>([])
  const [sync, setSync] = useState<{ text: string; detail?: string } | null>(null)
  const [error, setError] = useState('')
  const { ws, file, status, shown, go, reload, moved, borrow, giveBack, readNote, flushAll, settle, restart } = useWorkspace(setError)
  const path = tabs.activeTab(ws).path
  const editingTitle = file !== null && titleOfFile === file
  /** O nome de uma página é escrito no topo dela. */
  const isPage = /\.md$/i.test(file?.path ?? '')
  const editTitle = useCallback(() => setTitleOfFile(shown.current), [shown])
  const editor = useRef<EditorHandle | null>(null)

  const openPath = useCallback(
    (path: string, newTab = false) => {
      setError('')
      if (/\.(md|canvas|timeline)$/i.test(path)) return go((ws) => tabs.openPath(ws, path, newTab))
      else setError(`Ainda não dá para abrir ${titleOf(path)} no app.`)
      return Promise.resolve(false)
    },
    [go]
  )
  const showError = useCallback((error: unknown) => setError(messageOf(error)), [])
  const navigate = (change: (ws: tabs.Workspace) => tabs.Workspace) => {
    setError('')
    void go(change)
  }

  /** Mostra um cofre recém-aberto, com as abas de antes. */
  const enter = useCallback(
    (root: string) => {
      const saved = (readSetting(`cofre:${root}`) ?? {}) as { workspace?: unknown; recent?: unknown }
      setVault(root)
      setRecent(Array.isArray(saved.recent) ? saved.recent.filter((path) => typeof path === 'string') : [])
      setIndex({ busy: true, text: '' })
      setError('')
      setOpenFolders(new Set())
      setSelected(null)
      setRenaming(null)
      setToast(null)
      setQuery('')
      setPicker(null)
      setSync(null)
      setSettings(DEFAULTS)
      platform.vaultSettings().then(setSettings, showError)
      void restart(tabs.readWorkspace(saved.workspace))
    },
    [restart, showError]
  )
  useEffect(() => {
    if (vault) saveSetting(`cofre:${vault}`, { workspace: tabs.saveWorkspace(ws), recent })
  }, [vault, ws, recent])
  useEffect(() => {
    if (!file) return
    setRecent((list) => [file.path, ...list.filter((path) => path !== file.path)].slice(0, RECENT))
    setSelected({ path: file.path, folder: false })
  }, [file])

  useEffect(() => {
    const stop = platform.onVaultEvent((event) => {
      if (event.type === 'files') {
        setFiles(event.files)
        setFolders(event.folders)
      } else if (event.type === 'moved') {
        const { from, to } = event
        moved(from, to)
        setRecent((list) => list.map((path) => movedPath(path, from, to)))
        setOpenFolders((open) => new Set([...open].map((path) => movedPath(path, from, to))))
        setSelected((item) => item && { ...item, path: movedPath(item.path, from, to) })
        platform.vaultSettings().then(setSettings, () => {})
      }
      else if (event.type === 'progress') setIndex({ busy: true, text: `Indexando ${event.done} de ${event.total}` })
      else if (event.type === 'ready')
        setIndex({ busy: false, text: `${event.total} arquivos, ${event.indexed} lidos em ${event.ms} ms` })
      else if (event.type === 'sync') {
        setSync({ text: SYNC_TEXT[event.state], detail: event.message })
        if (event.copies?.length) setError(`Duas versões mudaram o mesmo trecho. A outra foi salva em ${event.copies.map(titleOf).join(', ')}.`)
      } else if (event.type === 'error') setError(event.message)
      else if (event.type === 'changed') {
        const file = shown.current
        if (!file || !event.paths.includes(file.path)) return
        file.changedOutside().then(
          (changed) => {
            if (!changed || shown.current !== file) return
            // Com edição pendente, a gravação percebe a mudança e pergunta.
            if (file.dirty) void file.flush()
            else void reload(file)
          },
          () => shown.current === file && setError(`${titleOf(file.path)} foi apagado ou movido fora do app.`)
        )
      }
    })
    platform
      .openInitialVault()
      .then((path) => path && enter(path))
      .catch((e) => setError(messageOf(e)))
      .finally(() => setStarting(false))
    return stop
  }, [reload, moved, shown, enter])

  useEffect(() => {
    let live = false
    const stop = platform.onUpdate((state) => {
      live = true
      setUpdate(state)
    })
    void platform.updateState().then((state) => live || setUpdate(state), () => {})
    return stop
  }, [])

  useEffect(() => {
    const flush = () => void flushAll()
    window.addEventListener('beforeunload', flush)
    window.addEventListener('blur', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('blur', flush)
    }
  }, [flushAll])

  useEffect(() => {
    setBacklinks([])
    if (!path || index.busy) return
    let active = true
    platform.backlinks(path).then((paths) => active && setBacklinks(paths), () => {})
    return () => {
      active = false
    }
  }, [path, index.busy, files])

  const showsOutline = rightOpen && rightView === 'outline'
  const readText = useCallback(() => {
    const text = editor.current?.text()
    setSize(text === undefined ? null : countWords(text))
    setHeadings(text !== undefined && showsOutline ? outline(text) : [])
  }, [showsOutline])
  useEffect(readText, [file, readText])
  const textTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const onEdit = useCallback(() => {
    clearTimeout(textTimer.current)
    textTimer.current = setTimeout(readText, TEXT_DELAY)
  }, [readText])

  /** Um link para um título espera a nota aparecer na tela. */
  const wantedHeading = useRef<{ path: string; heading: string } | null>(null)
  const goToHeading = useCallback(() => {
    const wanted = wantedHeading.current
    const view = editor.current
    if (!wanted || !view || view.file.path !== wanted.path) return
    wantedHeading.current = null
    const same = (text: string) => plain(text).replace(/[[\]|#^\s]+/g, ' ').trim()
    const found = outline(view.text()).find(({ text }) => same(text) === same(wanted.heading))
    if (found) view.goTo(found.pos)
  }, [])
  useEffect(goToHeading, [file, goToHeading])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_TIME)
    return () => clearTimeout(timer)
  }, [toast])

  /** Grava as notas abertas e então altera a pasta. Devolve o motivo se não deu certo. */
  const act = useCallback(async (task: () => Promise<void>): Promise<string | null> => {
    const unsaved = await settle()
    if (unsaved) return unsaved
    try {
      await task()
      return null
    } catch (e) {
      return messageOf(e)
    }
  }, [settle])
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
    (path: string, nameIt = true, newTab = false) =>
      run(async () => {
        const created = await platform.createFile(path)
        reveal(folderOf(created))
        const opened = await go((ws) => tabs.openPath(ws, created, newTab))
        setSelected({ path: created, folder: false })
        if (nameIt && opened) editTitle()
      }),
    [run, reveal, go, editTitle]
  )
  const folderHere = selected ? (selected.folder ? selected.path : folderOf(selected.path)) : folderOf(path ?? '')
  const newNotes = settings.newNotesFolder ?? folderHere
  const createNote = (folder: string) => void create(joinPath(folder, 'Sem título.md'))
  const createCanvas = (folder: string) => void create(joinPath(folder, 'Sem título.canvas'))
  const createTimeline = (folder: string) => void create(joinPath(folder, 'Sem título.timeline'))
  const showLeft = (view: 'files' | 'search') => {
    setLeftOpen(true)
    setPanel(view)
  }
  const createFolder = (folder: string) =>
    void run(async () => {
      const created = await platform.createFolder(folder)
      reveal(folder)
      showLeft('files')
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
      await go((ws) => tabs.pathRemoved(ws, item.path))
      setSelected(null)
      setToast({ text: `${titleOf(item.path)} foi para a lixeira.`, undo: () => void run(() => restore(id)) })
    })

  const itemMenu = (item: TreeItem, renameIt: () => void): MenuState['items'] => [
    ...(item.folder
      ? ([
          { label: 'Nova nota', run: () => createNote(item.path) },
          { label: 'Novo canvas', run: () => createCanvas(item.path) },
          { label: 'Nova timeline', run: () => createTimeline(item.path) },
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
  /** Vale para todas as páginas abertas. Os cartões do canvas e da timeline continuam com a capa. */
  const coversLabel = coversHidden ? 'Mostrar capas em todas as páginas' : 'Ocultar capas em todas as páginas'
  /** Só no menu da nota aberta. */
  const pageMenu: MenuState['items'] = /\.md$/i.test(path ?? '')
    ? [
        { label: 'Adicionar ou trocar a capa', run: () => editor.current?.addCover() },
        { label: coversLabel, run: () => setCoversHidden(!coversHidden) },
        { label: 'Adicionar propriedade', run: () => editor.current?.addProperty() },
        'line'
      ]
    : []
  const treeMenu = (event: React.MouseEvent, item: TreeItem | null) => {
    event.preventDefault()
    event.stopPropagation()
    if (item) setSelected(item)
    const items = item
      ? itemMenu(item, () => setRenaming(item.path))
      : [
          { label: 'Nova nota', run: () => createNote('') },
          { label: 'Novo canvas', run: () => createCanvas('') },
          { label: 'Nova timeline', run: () => createTimeline('') },
          { label: 'Nova pasta', run: () => createFolder('') }
        ]
    setMenu({ x: event.clientX, y: event.clientY, items })
  }
  const below = (event: React.MouseEvent) => {
    const { left, bottom } = event.currentTarget.getBoundingClientRect()
    return { x: left, y: bottom + 4 }
  }
  // Um comando da paleta pode já ter aberto outra janela.
  const closePicker = useCallback(() => setPicker((now) => (now === picker ? null : now)), [picker])
  const closeMenu = useCallback(() => setMenu(null), [])

  const showInTree = (path: string) => {
    reveal(folderOf(path))
    showLeft('files')
    setSelected({ path, folder: false })
  }
  const showRight = (view: RightView) => {
    setRightView(view)
    setRightOpen(true)
  }
  const openItem: TreeItem | null = file && path ? { path, folder: false } : null
  const commands: Command[] = [
    { label: 'Nova nota', shortcut: 'Ctrl+N', run: () => createNote(newNotes) },
    { label: 'Novo canvas', run: () => createCanvas(folderHere) },
    { label: 'Nova timeline', run: () => createTimeline(folderHere) },
    { label: 'Nova pasta', run: () => createFolder(folderHere) },
    { label: 'Abrir nota', shortcut: 'Ctrl+O', run: () => setPicker('quick') },
    { label: 'Paleta de comandos', shortcut: 'Ctrl+P', run: () => setPicker('commands') },
    {
      label: 'Buscar no cofre',
      shortcut: 'Ctrl+Shift+F',
      run: () => {
        showLeft('search')
        document.querySelector<HTMLInputElement>('.search input')?.select()
      }
    },
    { label: 'Nova aba', shortcut: 'Ctrl+T', run: () => navigate((ws) => tabs.openTab(ws)) },
    { label: 'Fechar aba', shortcut: 'Ctrl+W', run: () => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id === ws.active)) },
    { label: 'Fechar outras abas', run: () => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id !== ws.active)) },
    { label: 'Reabrir aba fechada', shortcut: 'Ctrl+Shift+T', run: () => navigate(tabs.reopenTab) },
    { label: 'Próxima aba', shortcut: 'Ctrl+Tab', run: () => navigate((ws) => tabs.stepTab(ws, 1)) },
    { label: 'Aba anterior', shortcut: 'Ctrl+Shift+Tab', run: () => navigate((ws) => tabs.stepTab(ws, -1)) },
    { label: 'Voltar', shortcut: 'Alt+←', run: () => navigate(tabs.goBack) },
    { label: 'Avançar', shortcut: 'Alt+→', run: () => navigate(tabs.goForward) },
    ...(openItem
      ? [
          { label: 'Renomear', shortcut: 'F2', run: editTitle },
          { label: 'Mover para…', run: () => setMoving(openItem) },
          { label: 'Duplicar', run: () => void run(async () => void (await platform.duplicate(openItem.path))) },
          ...(/\.md$/i.test(openItem.path)
            ? [
                { label: 'Adicionar propriedade', shortcut: 'Ctrl+;', run: () => editor.current?.addProperty() },
                { label: 'Adicionar ou trocar a capa', run: () => editor.current?.addCover() }
              ]
            : []),
          { label: 'Mostrar na árvore', run: () => showInTree(openItem.path) },
          { label: 'Mostrar na pasta', run: () => void run(() => platform.showInFolder(openItem.path)) },
          { label: 'Excluir', run: () => trash(openItem) }
        ]
      : []),
    { label: coversLabel, run: () => setCoversHidden(!coversHidden) },
    { label: 'Mostrar ou esconder o painel esquerdo', run: () => setLeftOpen(!leftOpen) },
    { label: 'Mostrar ou esconder o painel direito', run: () => setRightOpen(!rightOpen) },
    { label: 'Mostrar links inversos', run: () => showRight('links') },
    { label: 'Mostrar sumário', run: () => showRight('outline') },
    { label: 'Mostrar tags', run: () => showRight('tags') },
    { label: 'Abrir a lixeira', run: () => setShowTrash(true) },
    { label: 'Trocar de cofre', run: () => setPicker('vaults') },
    { label: 'Configurações', shortcut: 'Ctrl+,', run: () => setPicker('settings') }
  ]

  const onShortcut = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement
    if (target.closest('dialog, .name-input, .menu')) return
    const shortcut = shortcutOf(event)
    // Na árvore, F2 renomeia o item em foco.
    if (shortcut === 'F2' && target.closest('.row')) return
    const command = commands.find((command) => command.shortcut === shortcut)
    if (!command) return
    event.preventDefault()
    event.stopPropagation()
    command.run()
  }
  const listeners = useRef({ onShortcut, navigate })
  listeners.current = { onShortcut, navigate }
  useEffect(() => {
    if (!vault) return
    const key = (event: KeyboardEvent) => listeners.current.onShortcut(event)
    // Os botões laterais do mouse.
    const mouse = (event: MouseEvent) => {
      if (event.button === 3) listeners.current.navigate(tabs.goBack)
      if (event.button === 4) listeners.current.navigate(tabs.goForward)
    }
    // Antes do editor, que usa alguns desses atalhos para mover o cursor.
    window.addEventListener('keydown', key, true)
    window.addEventListener('mouseup', mouse)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('mouseup', mouse)
    }
  }, [vault])

  const links = useMemo(() => new LinkResolver(files.map((file) => file.path)), [files])
  const preview = useMemo(
    () => ({
      imageUrl: (target: string) => {
        const path = links.resolve(target)
        return path && platform.assetUrl(path)
      },
      linkExists: (target: string) => target.trim().startsWith('#') || links.resolve(target) !== null,
      openLink: (target: string, newTab: boolean) => {
        if (/^https?:\/\//i.test(target)) return void window.open(target)
        const [name, heading] = [target.split('#')[0], target.split('#').at(-1)!.trim()]
        const path = name.trim() ? links.resolve(name) : shown.current?.path
        if (path) {
          wantedHeading.current = target.includes('#') ? { path, heading } : null
          void openPath(path, newTab).then(goToHeading)
        }
        else {
          const note = name.trim().replace(/\.md$/i, '')
          if (/\.(png|jpe?g|gif|webp|svg|pdf|canvas|timeline)$/i.test(note)) setError(`${note} não está no cofre.`)
          else if (note) void create(joinPath(note.includes('/') ? '' : (settings.newNotesFolder ?? ''), `${note}.md`), false, newTab)
        }
      }
    }),
    [links, openPath, create, shown, goToHeading, settings.newNotesFolder]
  )

  const notes = useMemo(() => toEntries(files.filter(({ path }) => /\.(md|canvas|timeline)$/i.test(path))), [files])
  const embeds = useMemo(() => toEntries(files.filter(({ path }) => !/\.(md|canvas|timeline)$/i.test(path))), [files])
  const suggest: Suggestions = {
    paths: (text, embed) => findPaths(embed ? [...embeds, ...notes] : notes, recent, text, 50),
    linkTo: (path) => {
      const full = path.replace(/\.md$/i, '')
      const name = baseOf(full)
      return links.resolve(name) === path ? name : full
    },
    headings: async (target) => {
      const path = target.trim() ? links.resolve(target) : null
      if (target.trim() && !path) return []
      const text = path && path !== shown.current?.path ? toEditor((await platform.readFile(path)).text) : (editor.current?.text() ?? '')
      return outline(text).map((heading) => heading.text)
    },
    tags: async () => (await platform.tags()).sort((a, b) => b.count - a.count).map(({ tag }) => tag)
  }
  /** Guarda um arquivo na pasta de anexos. Devolve o caminho. */
  const store = async (item: File) => {
    try {
      // O que vem de uma captura de tela se chama sempre image.png.
      const pasted = item.name === 'image.png'
      const now = new Date()
      const stamp = `${new Intl.DateTimeFormat('sv-SE').format(now)} ${now.toTimeString().slice(0, 8).replaceAll(':', '')}`
      return await platform.attach(pasted ? `Imagem ${stamp}.png` : item.name, await item.arrayBuffer())
    } catch (e) {
      setError(`${item.name}: ${messageOf(e)}`)
      return null
    }
  }
  const attach = async (item: File) => {
    const path = await store(item)
    if (!path) return null
    // O nome basta se nenhum outro arquivo do cofre tiver o mesmo.
    const name = baseOf(path)
    const known = links.resolve(name)
    const link = !known || known === path ? name : path
    return /\.(png|jpe?g|gif|webp|svg)$/i.test(name) ? `![[${link}]]` : `[[${link}]]`
  }

  /** Abre outro cofre. Com o que está aberto gravado antes. */
  const change = async (open: () => Promise<string | null>) => {
    try {
      const unsaved = vault && (await settle())
      if (unsaved) return setError(unsaved)
      const next = await open()
      if (next) enter(next)
      return next
    } catch (e) {
      setPicker(null)
      setError(messageOf(e))
    }
  }
  const installUpdate = () => {
    setPicker(null)
    void run(() => platform.installUpdate())
  }
  const vaultList = (
    <VaultList
      current={vault ?? undefined}
      onOpen={(path) => (path === vault ? setPicker(null) : void change(() => platform.openVault(path)))}
      onPick={async (instead) => {
        const next = await change(platform.pickVault)
        if (next && instead && next !== instead) await platform.forgetVault(instead)
      }}
    />
  )

  if (starting) return null
  if (!vault) {
    return (
      <main className="welcome">
        <div className="window-bar" />
        <h1>mynotion</h1>
        <p>Escolha um cofre ou abra a pasta das suas notas.</p>
        {vaultList}
        {error && <p role="alert">{error}</p>}
      </main>
    )
  }

  const statusText =
    status === 'saved' ? 'Salvo' : status === 'pending' ? 'Salvando…' : status === 'conflict' ? 'Não salvo' : status.error

  return (
    <div
      className="shell"
      spellCheck={false}
      style={
        {
          gridTemplateColumns: `44px ${leftOpen ? `${leftWidth}px` : ''} minmax(0, 1fr) ${rightOpen ? `${rightWidth}px` : ''}`,
          '--note-font': FONTS[settings.font].css,
          '--note-width': WIDTHS[settings.lineWidth].css
        } as React.CSSProperties
      }
    >
      <div className="ribbon" role="toolbar" aria-label="Ações" aria-orientation="vertical">
        <button className="icon" title="Painel esquerdo" aria-label="Painel esquerdo" aria-pressed={leftOpen} onClick={() => setLeftOpen(!leftOpen)}>
          <LeftPanelIcon />
        </button>
        <button className="icon" title="Abrir nota (Ctrl+O)" aria-label="Abrir nota" onClick={() => setPicker('quick')}>
          <QuickIcon />
        </button>
        <button className="icon" title="Novo canvas" aria-label="Criar canvas" onClick={() => createCanvas(folderHere)}>
          <NewCanvasIcon />
        </button>
        <button className="icon" title="Nova timeline" aria-label="Criar timeline" onClick={() => createTimeline(folderHere)}>
          <NewTimelineIcon />
        </button>
        <button className="icon" title="Paleta de comandos (Ctrl+P)" aria-label="Paleta de comandos" onClick={() => setPicker('commands')}>
          <CommandIcon />
        </button>
      </div>
      {leftOpen && (
        <aside>
          <Splitter side="left" width={leftWidth} onChange={setLeftWidth} />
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
                <button className="icon" title="Nova nota (Ctrl+N)" aria-label="Nova nota" onClick={() => createNote(newNotes)}>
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
                current={path ?? undefined}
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
            <SearchPanel query={query} onQuery={setQuery} indexing={index.busy} onOpen={openPath} />
          )}
          <div className="side-foot">
          <button className="vault ellipsis" onClick={() => setPicker('vaults')} title={`${vault}\nTrocar de cofre`}>
            {vaultName(vault)}
          </button>
          <button className="icon" title="Lixeira" aria-label="Lixeira" onClick={() => setShowTrash(true)}>
            <TrashIcon />
          </button>
          <button className="icon" title="Configurações (Ctrl+,)" aria-label="Configurações" onClick={() => setPicker('settings')}>
            <SettingsIcon />
          </button>
          </div>
        </aside>
      )}
      <main>
        <div className="tab-row">
          <TabBar
            tabs={ws.tabs}
            active={ws.active}
            onSelect={(id) => navigate((ws) => tabs.selectTab(ws, id))}
            onClose={(id) => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id === id))}
            onNew={() => navigate((ws) => tabs.openTab(ws))}
            onMove={(id, before) => navigate((ws) => tabs.moveTab(ws, id, before))}
            onMenu={(event, id) => {
              event.preventDefault()
              setMenu({
                x: event.clientX,
                y: event.clientY,
                items: [
                  { label: 'Fechar aba', run: () => navigate((ws) => tabs.closeTabs(ws, (tab) => tab.id === id)) },
                  { label: 'Fechar outras abas', run: () => navigate((ws) => tabs.closeTabs(tabs.selectTab(ws, id), (tab) => tab.id !== id)) },
                  { label: 'Reabrir aba fechada', run: () => navigate(tabs.reopenTab) }
                ]
              })
            }}
          />
          <ThemeButton onError={showError} />
          <button className="icon" title="Painel direito" aria-label="Painel direito" aria-pressed={rightOpen} onClick={() => setRightOpen(!rightOpen)}>
            <RightPanelIcon />
          </button>
        </div>
        <header>
          <button className="icon" title="Voltar (Alt+←)" aria-label="Voltar" disabled={!tabs.activeTab(ws).back.length} onClick={() => navigate(tabs.goBack)}>
            <BackIcon />
          </button>
          <button className="icon" title="Avançar (Alt+→)" aria-label="Avançar" disabled={!tabs.activeTab(ws).forward.length} onClick={() => navigate(tabs.goForward)}>
            <ForwardIcon />
          </button>
          {file && path && folderOf(path) && <span className="crumbs ellipsis">{folderOf(path).replaceAll('/', ' / ')} /</span>}
          {file && path && editingTitle && !isPage ? (
            <NameInput
              name={titleOf(path)}
              label="Título"
              onSubmit={(name) => rename({ path: path, folder: false }, name)}
              onClose={() => {
                setTitleOfFile(null)
                document.querySelector<HTMLElement>('.cm-content')?.focus()
              }}
            />
          ) : (
            file &&
            path && (
              <button className="title ellipsis" title={`${path}\nRenomear (F2)`} onClick={editTitle}>
                {titleOf(path)}
              </button>
            )
          )}
          {file && path && (
            <span className="header-end">
              <span className="save-status">{statusText}</span>
              <button
                className="icon"
                title="Mais opções"
                aria-label="Mais opções"
                aria-haspopup="menu"
                onClick={(event) => setMenu({ ...below(event), items: [...pageMenu, ...itemMenu({ path, folder: false }, editTitle)] })}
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
            <button onClick={() => void file?.keepMine()}>Manter a minha versão</button>
            <button onClick={() => file && void reload(file)}>Usar a versão de fora</button>
          </div>
        )}
        <section className="content">
          {!file ? (
            <div className="empty">
              <p>Abra uma nota, um canvas ou uma timeline.</p>
              <button onClick={() => createNote(newNotes)}>
                Criar uma nota <kbd>Ctrl+N</kbd>
              </button>
              <button onClick={() => setPicker('quick')}>
                Procurar pelo nome <kbd>Ctrl+O</kbd>
              </button>
              <button onClick={() => setPicker('commands')}>
                Ver os comandos <kbd>Ctrl+P</kbd>
              </button>
            </div>
          ) : /\.canvas$/i.test(file.path) ? (
            <CanvasOrError
              key={fileKey(file)}
              file={file}
              files={files}
              recent={recent}
              preview={preview}
              suggest={suggest}
              attach={attach}
              store={store}
              borrow={borrow}
              giveBack={giveBack}
              readNote={readNote}
              openFile={openPath}
              showMenu={setMenu}
              onError={showError}
            />
          ) : /\.timeline$/i.test(file.path) ? (
            <TimelineOrError
              key={fileKey(file)}
              file={file}
              files={files}
              recent={recent}
              preview={preview}
              suggest={suggest}
              attach={attach}
              readNote={readNote}
              openFile={openPath}
              showMenu={setMenu}
              onError={showError}
            />
          ) : (
            <Editor
              file={file}
              page={{
                name: titleOf(file.path),
                editing: editingTitle,
                onSubmit: (name) => rename({ path: file.path, folder: false }, name),
                onDone: () => setTitleOfFile(null),
                coversHidden,
                hideCovers: setCoversHidden
              }}
              preview={preview}
              suggest={suggest}
              attach={attach}
              onReady={(handle) => (editor.current = handle)}
              onEdit={onEdit}
            />
          )}
        </section>
        <footer>
          <span className="index-status">{index.text}</span>
          {sync && (
            <span className="sync-status" title={sync.detail}>
              {sync.text}
            </span>
          )}
          {update.step === 'ready' && (
            <button className="update" title="Grava tudo, fecha, instala e abre de novo" onClick={installUpdate}>
              Versão {update.version} pronta: reiniciar
            </button>
          )}
          {file && size && (
            <span className="size">
              {plural(size.words, 'palavra', 'palavras')}, {plural(size.characters, 'caractere', 'caracteres')}
            </span>
          )}
          {file && <button onClick={() => showRight('links')}>{plural(backlinks.length, 'link inverso', 'links inversos')}</button>}
        </footer>
      </main>
      {rightOpen && (
        <aside className="right">
          <div className="window-bar" />
          <Splitter side="right" width={rightWidth} onChange={setRightWidth} />
          <RightPanel
            view={rightView}
            onView={setRightView}
            path={file ? path : null}
            backlinks={backlinks}
            headings={headings}
            version={files}
            onOpen={openPath}
            onHeading={(heading) => editor.current?.goTo(heading.pos)}
            onTag={(tag) => {
              setQuery(`#${tag}`)
              showLeft('search')
            }}
          />
        </aside>
      )}
      {picker === 'quick' && (
        <QuickOpen
          files={files}
          recent={recent}
          onOpen={openPath}
          onCreate={(name) => void create(joinPath(newNotes, `${name}.md`), false)}
          onClose={closePicker}
        />
      )}
      {picker === 'commands' && <CommandPalette commands={commands} onClose={closePicker} />}
      {picker === 'vaults' && (
        <Dialog title="Cofres" onClose={closePicker}>
          {vaultList}
        </Dialog>
      )}
      {picker === 'settings' && (
        <SettingsDialog vault={vault} folders={folders} settings={settings} update={update} onInstall={installUpdate} onSettings={setSettings} onVaults={() => setPicker('vaults')} onClose={closePicker} />
      )}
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

function CanvasOrError(props: CanvasProps) {
  const { file } = props
  const problem = useMemo(() => {
    try {
      parseCanvas(file.text)
      return ''
    } catch {
      return 'Este canvas tem um erro no arquivo e não pôde ser aberto. O arquivo não foi alterado.'
    }
  }, [file])
  return problem ? <p className="empty">{problem}</p> : <Canvas {...props} />
}
