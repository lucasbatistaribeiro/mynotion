import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CanvasOrError } from '../canvas/Canvas'
import { BaseOrError } from '../base/Base'
import { ImageView } from '../image/ImageView'
import { TimelineOrError } from '../timeline/Timeline'
import type { Suggestions } from '../editor/complete'
import { Editor, type EditorHandle } from '../editor/Editor'
import { type FileEntry, platform, type UpdateState } from '../platform'
import { LinkResolver } from '../vault/links'
import { baseOf, canOpen, folderOf, isBase, isImage, joinPath, kindOf, movedPath, opensInApp, plain, plural, titleOf } from '../vault/names'
import { toEditor } from '../vault/text'
import type { OpenFile } from '../vault/open-file'
import { DEFAULTS, FONTS, type VaultSettings, WIDTHS } from '../vault/vault-settings'
import { findPaths, toEntries } from '../vault/find'
import { countWords, type Heading, outline } from '../vault/outline'
import { MoveDialog, TrashDialog } from './dialogs'
import { FileTree, type Sort, SORTS, type TreeItem } from './FileTree'
import { RightPanelIcon } from '../ui/icons'
import { Dialog } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import { Menu, type MenuState } from '../ui/Menu'
import { Empty, Notice, Problem, Toast } from '../ui/messages'
import { type Command, CommandPalette, QuickOpen } from '../ui/Picker'
import { RIGHT_VIEWS, RightPanel, type RightView } from './RightPanel'
import { SearchPanel } from './SearchPanel'
import { readSetting, saveSetting, useSetting } from '../ui/settings'
import { FileToolbar, Sidebar } from './Sidebar'
import { PathBar } from './PathBar'
import { Ribbon } from './Ribbon'
import { StatusBar } from './StatusBar'
import { ThemeButton } from './ThemeButton'
import { SettingsDialog } from './SettingsDialog'
import { Splitter } from '../ui/Splitter'
import { TabBar } from './TabBar'
import * as tabs from './tabs'
import { messageOf, useWorkspace } from './use-workspace'
import { VaultList } from './VaultList'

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
  const { ws, file, status, shown, go, reload, moved, borrow, giveBack, readNote, editNote, flushAll, settle, restart } = useWorkspace(setError)
  const path = tabs.activeTab(ws).path
  const editingTitle = file !== null && titleOfFile === file
  /** O nome de uma página é escrito no topo dela. */
  const isPage = /\.md$/i.test(file?.path ?? '')
  const editTitle = useCallback(() => setTitleOfFile(shown.current), [shown])
  const editor = useRef<EditorHandle | null>(null)

  const openPath = useCallback(
    (path: string, newTab = false) => {
      setError('')
      if (canOpen(path)) return go((ws) => tabs.openPath(ws, path, newTab))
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
  const createBase = (folder: string) => void create(joinPath(folder, 'Sem título.base'))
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
          { label: 'Nova base', run: () => createBase(item.path) },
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
          { label: 'Nova base', run: () => createBase('') },
          { label: 'Nova pasta', run: () => createFolder('') }
        ]
    setMenu({ x: event.clientX, y: event.clientY, items })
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
    { label: 'Nova base', run: () => createBase(folderHere) },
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
    // Na árvore e numa base, F2 renomeia o item em foco.
    if (shortcut === 'F2' && target.closest('.row, [role=gridcell]')) return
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
  const resolveLink = useCallback((target: string) => links.resolve(target.split('#')[0]), [links])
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
          if (isImage(note) || /\.pdf$/i.test(note) || kindOf(note)) setError(`${note} não está no cofre.`)
          else if (note) void create(joinPath(note.includes('/') ? '' : (settings.newNotesFolder ?? ''), `${note}.md`), false, newTab)
        }
      }
    }),
    [links, openPath, create, shown, goToHeading, settings.newNotesFolder]
  )

  const notes = useMemo(() => toEntries(files.filter(({ path }) => opensInApp(path))), [files])
  const embeds = useMemo(() => toEntries(files.filter(({ path }) => !opensInApp(path))), [files])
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
        {error && <Problem>{error}</Problem>}
      </main>
    )
  }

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
      <Ribbon
        open={leftOpen}
        onToggle={() => setLeftOpen(!leftOpen)}
        onOpen={() => setPicker('quick')}
        onCanvas={() => createCanvas(folderHere)}
        onTimeline={() => createTimeline(folderHere)}
        onBase={() => createBase(folderHere)}
        onCommands={() => setPicker('commands')}
      />
      {leftOpen && (
        <Sidebar
          width={leftWidth}
          onWidth={setLeftWidth}
          panel={panel}
          onPanel={setPanel}
          vault={vault}
          onVaults={() => setPicker('vaults')}
          onTrash={() => setShowTrash(true)}
          onSettings={() => setPicker('settings')}
        >
          {panel === 'files' ? (
            <>
              <FileToolbar
                sort={sort}
                onSort={(key) => {
                  localStorage.setItem('ordem', key)
                  setSort(key)
                }}
                onNote={() => createNote(newNotes)}
                onCanvas={() => createCanvas(folderHere)}
                onFolder={() => createFolder(folderHere)}
                onCollapse={() => setOpenFolders(new Set())}
                showMenu={setMenu}
              />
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
        </Sidebar>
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
          <IconButton label="Painel direito" aria-pressed={rightOpen} onClick={() => setRightOpen(!rightOpen)}>
            <RightPanelIcon />
          </IconButton>
        </div>
        <PathBar
          path={file && path}
          status={status}
          back={tabs.activeTab(ws).back.length > 0 && (() => navigate(tabs.goBack))}
          forward={tabs.activeTab(ws).forward.length > 0 && (() => navigate(tabs.goForward))}
          editing={editingTitle && !isPage}
          onEdit={editTitle}
          onRename={(name) => rename({ path: path!, folder: false }, name)}
          onDone={() => {
            setTitleOfFile(null)
            document.querySelector<HTMLElement>('.cm-content')?.focus()
          }}
          menu={() => [...pageMenu, ...itemMenu({ path: path!, folder: false }, editTitle)]}
          showMenu={setMenu}
        />
        {error && (
          <Notice text={error}>
            <button onClick={() => setError('')}>Fechar</button>
          </Notice>
        )}
        {status === 'conflict' && (
          <Notice text="Este arquivo mudou fora do app enquanto você editava.">
            <button onClick={() => void file?.keepMine()}>Manter a minha versão</button>
            <button onClick={() => file && void reload(file)}>Usar a versão de fora</button>
          </Notice>
        )}
        <section className="content">
          {!file ? (
            <Empty>
              <p>Abra uma nota, um canvas, uma timeline ou uma base.</p>
              <button onClick={() => createNote(newNotes)}>
                Criar uma nota <kbd>Ctrl+N</kbd>
              </button>
              <button onClick={() => setPicker('quick')}>
                Procurar pelo nome <kbd>Ctrl+O</kbd>
              </button>
              <button onClick={() => setPicker('commands')}>
                Ver os comandos <kbd>Ctrl+P</kbd>
              </button>
            </Empty>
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
          ) : isBase(file.path) ? (
            <BaseOrError
              key={fileKey(file)}
              file={file}
              folders={folders}
              newNotes={settings.newNotesFolder}
              resolve={resolveLink}
              openLink={preview.openLink}
              loadTags={suggest.tags}
              editNote={editNote}
              openFile={openPath}
              onRename={(path, name) => rename({ path, folder: false }, name)}
              onTrash={(path) => trash({ path, folder: false })}
              showMenu={setMenu}
              onError={showError}
            />
          ) : isImage(file.path) ? (
            <ImageView key={fileKey(file)} src={platform.assetUrl(file.path, file.version)} name={titleOf(file.path)} />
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
        <StatusBar
          index={index.text}
          sync={sync}
          update={update}
          onInstall={installUpdate}
          size={file && size}
          links={file && backlinks.length}
          onLinks={() => showRight('links')}
        />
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
        <Toast text={toast.text}>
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
        </Toast>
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
