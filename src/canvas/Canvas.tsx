import {
  Background,
  type Connection,
  ConnectionMode,
  type EdgeMarker,
  type FinalConnectionState,
  MarkerType,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  useViewportStore,
  type Viewport
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Bar } from '../ui/Bar'
import { Dialog } from '../ui/Dialog'
import { DRAG } from '../ui/drag'
import { HistoryButtons } from '../ui/HistoryButtons'
import { FitIcon, HelpIcon, MinusIcon, PlusIcon, SettingsIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { FilePicker } from '../ui/Picker'
import { IconButton } from '../ui/IconButton'
import { Empty, Hint } from '../ui/messages'
import { type EditorTools, ToolsContext } from '../ui/NoteCard'
import { CheckSetting } from '../ui/Setting'
import { pickFiles } from '../editor/attachments'
import { type FileEntry, platform } from '../platform'
import { folderOf, isImage, isNote, joinPath, nameProblem } from '../vault/names'
import type { OpenFile } from '../vault/open-file'
import { CanvasDoc } from './canvas-doc'
import {
  type Actions,
  ActionsContext,
  Arrow,
  Card,
  type CardEdge,
  type CardNode,
  DETAIL_ZOOM,
  Group,
  LiveContext,
  textSize,
} from './cards'
import { GroupBar } from './GroupBar'
import { type BackgroundStyle, BACKGROUND_STYLES, backgroundStyleOf, type CanvasData, type CanvasEdge, type CanvasNode, COLORS, colorOf, isAutoWidth, lookOf, PAPERS, parseCanvas, type Side, type TextStyle, withLook, withTextStyle } from './json-canvas'
import {
  addItems,
  align,
  type Alignment,
  ALIGNMENTS,
  arrange,
  type Arrangement,
  ARRANGEMENTS,
  boundsOf,
  cloneItems,
  contentsOf,
  facingSide,
  groupItems,
  growAround,
  type Ids,
  type Items,
  moveBy,
  nearestSide,
  newId,
  OPPOSITE,
  outermost,
  patchEdges,
  patchNodes,
  pick,
  placeBySide,
  type Point,
  removeItems,
  withContents
} from './operations'
import { TextStyleBar } from './TextStyle'
import { type Tool, TOOL_KEYS, Toolbar } from './Toolbar'

// A biblioteca dá um estilo próprio ao tipo "group".
const nodeTypes = { card: Card, area: Group }
const edgeTypes = { arrow: Arrow }

const TEXT_SIZE = { width: 260, height: 120 }
const FREE_SIZE = { width: 260, height: 40 }
const STICKY_SIZE = { width: 200, height: 200 }
const YELLOW = '3'
const FILE_SIZE = { width: 400, height: 400 }
const TITLE_SIZE = { width: 300, height: 60 }
const IMAGE_SIDE = 400
const GAP = 20
const GROUP_SIZE = { width: 500, height: 400 }
const COPY_SHIFT = { x: 30, y: 30 }
const CLIPBOARD = 'application/x-mynotion-canvas'

function toNodes(data: CanvasData, old: CardNode[], select?: Ids): CardNode[] {
  const known = new Map(old.map((node) => [node.id, node]))
  // O grupo menor fica na frente do maior, para dar para clicar num que está dentro de outro.
  const area = (card: CanvasNode) => card.width * card.height
  const groups = data.nodes.filter((card) => card.type === 'group').sort((a, b) => area(b) - area(a))
  const depth = new Map(groups.map((card, i) => [card.id, i - groups.length]))
  return data.nodes.map((card) => {
    const before = known.get(card.id)
    const zIndex = depth.get(card.id) ?? 0
    const selected = select ? select.has(card.id) : !!before?.selected
    if (before && before.data.card === card && before.zIndex === zIndex && !!before.selected === selected) return before
    return {
      id: card.id,
      type: card.type === 'group' ? 'area' : 'card',
      position: { x: card.x, y: card.y },
      width: card.width,
      height: card.height,
      measured: { width: card.width, height: card.height },
      zIndex,
      selected,
      data: { card }
    }
  })
}

function toEdges(data: CanvasData, old: CardEdge[], select?: Ids): CardEdge[] {
  const known = new Map(old.map((edge) => [edge.id, edge]))
  return data.edges.map((edge) => {
    const before = known.get(edge.id)
    const selected = select ? select.has(edge.id) : !!before?.selected
    if (before && before.data!.edge === edge && !!before.selected === selected) return before
    const marker: EdgeMarker = { type: MarkerType.ArrowClosed, color: colorOf(edge.color) ?? 'var(--edge)' }
    return {
      id: edge.id,
      type: 'arrow',
      source: edge.fromNode,
      target: edge.toNode,
      sourceHandle: edge.fromSide ?? 'right',
      targetHandle: edge.toSide ?? 'left',
      markerStart: edge.fromEnd === 'arrow' ? marker : undefined,
      markerEnd: edge.toEnd === 'none' ? undefined : marker,
      selected,
      data: { edge }
    }
  })
}

const selectedIds = (items: { id: string; selected?: boolean }[]) => new Set(items.filter((item) => item.selected).map((item) => item.id))

/** As figuras entram no tamanho delas, até um limite. */
async function sizeOf(path: string) {
  if (isNote(path)) return FILE_SIZE
  if (!isImage(path)) return TITLE_SIZE
  const image = new Image()
  image.src = platform.assetUrl(path)
  await image.decode().catch(() => {})
  const { naturalWidth: width, naturalHeight: height } = image
  if (!width || !height) return FILE_SIZE
  const scale = Math.min(1, IMAGE_SIDE / Math.max(width, height))
  return { width: Math.max(60, Math.round(width * scale)), height: Math.max(40, Math.round(height * scale)) }
}

const HELP: [string, string][] = [
  ['Criar um cartão', 'Dois cliques no quadro'],
  ['Escrever solto no quadro', 'T, e clique'],
  ['Mudar cor, fonte, tamanho e peso', 'Barra acima do texto solto ou do post-it'],
  ['Criar um post-it', 'S, e clique'],
  ['Desenhar um grupo ou uma seta', 'F ou L, e arraste no quadro'],
  ['Adicionar uma página ou uma imagem', 'P ou I'],
  ['Abrir uma página em outra aba', 'Dois cliques no cartão'],
  ['Editar uma página no cartão', 'Enter, se estiver ligado nas configurações do canvas'],
  ['Editar um texto, um grupo ou uma seta', 'Dois cliques, ou Enter'],
  ['Terminar de editar', 'Esc, ou clique fora'],
  ['Ligar cartões', 'Arraste da borda de um cartão até outro, ou até o vazio'],
  ['Escolher vários', 'Arraste no vazio, ou Shift + clique'],
  ['Cores, alinhar, transformar em nota', 'Botão direito'],
  ['Agrupar', 'Ctrl+G'],
  ['Cor, nome, alinhamento e fundo de um grupo', 'Barra acima do grupo escolhido'],
  ['Copiar, recortar, colar e duplicar', 'Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D'],
  ['Mover os escolhidos', 'Setas do teclado; com Shift, mais longe'],
  ['Remover do canvas', 'Delete'],
  ['Desfazer e refazer', 'Ctrl+Z, Ctrl+Y'],
  ['Mover o quadro', 'Roda do mouse, botão do meio ou Espaço + arrastar'],
  ['Zoom', 'Ctrl + roda do mouse'],
  ['Ver tudo, ou só os escolhidos', 'Shift+1, Shift+2']
]

export interface CanvasProps extends EditorTools {
  file: OpenFile
  files: FileEntry[]
  recent: string[]
  openFile(path: string, newTab?: boolean): void
  borrow: Actions['borrow']
  giveBack: Actions['giveBack']
  readNote: Actions['readNote']
  /** Guarda um arquivo na pasta de anexos e devolve o caminho, ou null se não deu certo. */
  store(file: File): Promise<string | null>
  showMenu(menu: MenuState): void
  onError(error: unknown): void
}

interface Memory {
  doc: CanvasDoc
  viewport?: Viewport
}

export function CanvasOrError(props: CanvasProps) {
  const { file } = props
  const problem = useMemo(() => {
    try {
      parseCanvas(file.text)
      return ''
    } catch {
      return 'Este canvas tem um erro no arquivo e não pôde ser aberto. O arquivo não foi alterado.'
    }
  }, [file])
  return problem ? <Empty>{problem}</Empty> : <Canvas {...props} />
}

function Canvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Board {...props} />
    </ReactFlowProvider>
  )
}

function ZoomLabel() {
  return `${useViewportStore((state) => Math.round(state.transform[2] * 100))}%`
}

function Board({ file, files, recent, openFile, borrow, giveBack, readNote, store, showMenu, onError, preview, suggest, attach }: CanvasProps) {
  const [memory] = useState<Memory>(() => {
    const before = file.memory.view as Memory | undefined
    // Ao voltar para a aba, o quadro e o histórico ficam como estavam.
    const now = { doc: CanvasDoc.of(file, before?.doc), viewport: before?.viewport }
    file.memory.view = now
    return now
  })
  const { doc } = memory
  const [place] = useState(memory.viewport)
  const [nodes, setNodes] = useState(() => toNodes(doc.data, []))
  const [edges, setEdges] = useState(() => toEdges(doc.data, []))
  const [editing, setEditing] = useState<string | null>(null)
  const [help, setHelp] = useState(false)
  const [settings, setSettings] = useState(false)
  /** O que fazer com o arquivo escolhido na lista. */
  const [picking, setPicking] = useState<{ label: string; files?: FileEntry[]; run(path: string): void } | null>(null)
  const [tool, setTool] = useState<Tool | null>(null)
  /** O que está sendo desenhado com uma ferramenta, em pontos da tela. */
  const drawing = useRef<{ from: Point; card?: CanvasNode } | null>(null)
  const sketch = useRef<SVGSVGElement>(null)
  const drawn = useRef(false)
  const flow = useReactFlow<CardNode, CardEdge>()
  const box = useRef<HTMLDivElement>(null)
  /** O mouse, se estiver sobre o quadro. */
  const pointer = useRef<Point | null>(null)
  const latest = useRef({ nodes, edges, editing, openFile, onError })
  latest.current = { nodes, edges, editing, openFile, onError }

  useEffect(() => {
    doc.onChange = (select) => {
      setNodes((old) => toNodes(doc.data, old, select))
      setEdges((old) => toEdges(doc.data, old, select))
    }
    return () => {
      doc.onChange = () => {}
      void file.flush()
    }
  }, [doc, file])

  const cardOf = useCallback((id: string) => doc.data.nodes.find((node) => node.id === id), [doc])
  const chosenNodes = () => selectedIds(latest.current.nodes)
  const chosen = () => new Set([...chosenNodes(), ...selectedIds(latest.current.edges)])
  const select = (ids: Ids) => {
    setNodes((all) => toNodes(doc.data, all, ids))
    setEdges((all) => toEdges(doc.data, all, ids))
  }

  const edit = useCallback(
    (id: string | null) => {
      setEditing(id)
      // De longe não daria para ler o que se escreve.
      if (id && flow.getZoom() < DETAIL_ZOOM && doc.data.nodes.some((node) => node.id === id))
        void flow.fitView({ nodes: [{ id }], maxZoom: 1, duration: 200 })
    },
    [flow, doc]
  )

  // Um texto livre vazio não aparece no quadro: ao sair dele, some.
  const wasEditing = useRef<string | null>(null)
  useEffect(() => {
    const left = wasEditing.current
    wasEditing.current = editing
    const card = left && left !== editing && cardOf(left)
    if (card && lookOf(card) === 'free' && !card.text?.trim()) doc.dropEmpty(card.id)
  }, [editing, doc, cardOf])

  const watchers = useRef(new Map<string, Set<() => void>>())
  useEffect(
    () =>
      platform.onVaultEvent((event) => {
        if (event.type === 'changed') for (const path of event.paths) watchers.current.get(path)?.forEach((listener) => listener())
      }),
    []
  )

  const edgeMenu = (event: React.MouseEvent, id: string) => {
    event.preventDefault()
    const edge = doc.data.edges.find((edge) => edge.id === id)
    if (!edge) return
    select(new Set([id]))
    const set = (fields: Partial<CanvasEdge>) => doc.apply((data) => patchEdges(data, (item) => (item.id === id ? fields : undefined)))
    const start = edge.fromEnd === 'arrow'
    const end = edge.toEnd !== 'none'
    showMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: edge.label ? 'Editar texto' : 'Escrever texto', run: () => edit(id) },
        'line',
        { label: 'Cor da seta', colors: COLORS, current: edge.color, choose: (color) => set({ color }) },
        'line',
        { label: 'Sem ponta', checked: !start && !end, run: () => set({ fromEnd: undefined, toEnd: 'none' }) },
        { label: 'Ponta no fim', checked: !start && end, run: () => set({ fromEnd: undefined, toEnd: undefined }) },
        { label: 'Ponta no começo', checked: start && !end, run: () => set({ fromEnd: 'arrow', toEnd: 'none' }) },
        { label: 'Ponta nos dois lados', checked: start && end, run: () => set({ fromEnd: 'arrow', toEnd: undefined }) },
        'line',
        { label: 'Remover seta', danger: true, run: () => doc.apply((data) => removeItems(data, new Set([id]))) }
      ]
    })
  }
  const showEdgeMenu = useRef(edgeMenu)
  showEdgeMenu.current = edgeMenu

  const replaceFile = useCallback(
    (id: string) =>
      setPicking({
        label: 'Escolha outro arquivo',
        run: (path) => doc.apply((data) => patchNodes(data, (node) => (node.id === id ? { file: path } : undefined)))
      }),
    [doc]
  )

  const actions = useMemo<Actions>(
    () => ({
      edit,
      setLabel: (id, text) =>
        doc.apply((data) => {
          const label = text || undefined
          return patchEdges(patchNodes(data, (node) => (node.id === id ? { label } : undefined)), (edge) => (edge.id === id ? { label } : undefined))
        }),
      resize: (id, { x, y, width, height }, fields) =>
        doc.apply((data) =>
          patchNodes(data, (node) =>
            node.id === id ? { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), ...fields } : undefined
          )
        ),
      textOf: (id, sizeOf) => doc.textOf(id, sizeOf),
      fit: (id, size) => doc.amend((data) => patchNodes(data, (node) => (node.id === id ? size : undefined))),
      borrow,
      giveBack,
      readNote,
      watch(path, listener) {
        const all = watchers.current
        all.set(path, (all.get(path) ?? new Set()).add(listener))
        return () => {
          all.get(path)?.delete(listener)
          if (!all.get(path)?.size) all.delete(path)
        }
      },
      openFile: (path, newTab) => latest.current.openFile(path, newTab),
      replaceFile,
      edgeMenu: (event, id) => showEdgeMenu.current(event, id),
      fail: (error) => latest.current.onError(error)
    }),
    [doc, edit, borrow, giveBack, readNote, replaceFile]
  )

  // Só muda quando um cartão perde ou reencontra o arquivo, e não a cada gravação no cofre.
  const paths = useMemo(() => new Set(files.map(({ path }) => path.toLowerCase())), [files])
  const lost = paths.size ? doc.data.nodes.flatMap((node) => (node.type === 'file' && !paths.has((node.file ?? '').toLowerCase()) ? [node.file ?? ''] : [])) : []
  const lostKey = lost.join('\n')
  const live = useMemo(() => ({ editing, missing: new Set(lostKey ? lostKey.split('\n') : []) }), [editing, lostKey])
  const tools = useMemo(() => ({ preview, suggest, attach }), [preview, suggest, attach])

  /** O meio do quadro, desviando de um cartão que já esteja ali. */
  const middle = (): Point => {
    const { left, top, width, height } = box.current!.getBoundingClientRect()
    const point = flow.screenToFlowPosition({ x: left + width / 2, y: top + height / 2 })
    const taken = () => doc.data.nodes.some((node) => Math.hypot(node.x + node.width / 2 - point.x, node.y + node.height / 2 - point.y) < 10)
    while (taken()) {
      point.x += COPY_SHIFT.x
      point.y += COPY_SHIFT.y
    }
    return point
  }
  const here = () => (pointer.current ? flow.screenToFlowPosition(pointer.current) : middle())

  const newCard = ({ x, y }: Point, fields: Partial<CanvasNode> & { type: string }, size = TEXT_SIZE): CanvasNode => ({
    id: newId(),
    x: Math.round(x - size.width / 2),
    y: Math.round(y - size.height / 2),
    ...size,
    ...fields
  })
  const addText = (at: Point, text = '', size = TEXT_SIZE, fields: Partial<CanvasNode> = {}) => {
    const card = newCard(at, { type: 'text', text, ...fields }, size)
    doc.apply((data) => addItems(data, { nodes: [card] }), { select: new Set([card.id]) })
    if (!text) edit(card.id)
  }
  /** Lado a lado, com o primeiro no ponto. */
  const addPaths = async (list: string[], at: Point) => {
    const cards: CanvasNode[] = []
    let left: number | null = null
    for (const path of list) {
      const size = await sizeOf(path)
      const card = newCard(at, { type: 'file', file: path }, size)
      if (left !== null) card.x = left
      left = card.x + card.width + GAP
      cards.push(card)
    }
    doc.apply((data) => addItems(data, { nodes: cards }), { select: new Set(cards.map((card) => card.id)) })
  }
  const addFiles = async (list: File[], at: Point) => {
    const stored: string[] = []
    for (const item of list) {
      const path = await store(item)
      if (path) stored.push(path)
    }
    if (stored.length) await addPaths(stored, at)
  }
  const pickNote = () => {
    const at = middle()
    setPicking({ label: 'Escolha uma nota ou um arquivo do cofre', run: (path) => void addPaths([path], at) })
  }
  const pickVaultFile = () => {
    const at = middle()
    const others = files.filter(({ path }) => !/\.(md|canvas|timeline)$/i.test(path))
    setPicking({ label: 'Escolha uma imagem ou um arquivo do cofre', files: others, run: (path) => void addPaths([path], at) })
  }
  const pickImage = () => pickFiles((list) => void addFiles(list, middle()))
  const newPage = async () => {
    try {
      await addPaths([await platform.createFile(joinPath(folderOf(file.path), 'Sem título.md'))], middle())
    } catch (error) {
      onError(error)
    }
  }
  const addGroup = (at: Point, size = GROUP_SIZE) => {
    const card = newCard(at, { type: 'group', label: 'Grupo' }, size)
    doc.apply((data) => addItems(data, { nodes: [card] }), { select: new Set([card.id]) })
    edit(card.id)
  }

  const remove = (ids: Ids) => doc.apply((data) => removeItems(data, ids))
  const paint = (ids: Ids, color: string | undefined) => {
    const fields = (item: { id: string }) => (ids.has(item.id) ? { color } : undefined)
    doc.apply((data) => patchEdges(patchNodes(data, fields), fields))
  }
  const insert = (items: Items, by: Point) => {
    const copy = cloneItems(items, by)
    doc.apply((data) => addItems(data, copy), { select: new Set(copy.nodes.map((node) => node.id)) })
  }
  const duplicate = (ids: Ids) => insert(pick(doc.data, ids), COPY_SHIFT)
  const group = (ids: Ids) => {
    const id = newId()
    doc.apply((data) => groupItems(data, ids, id), { select: new Set([id]) })
    if (cardOf(id)) edit(id)
  }
  const fit = (ids?: Ids) => void flow.fitView({ nodes: ids && [...ids].map((id) => ({ id })), padding: 0.1, maxZoom: 1, duration: 200 })

  const toNote = async (id: string) => {
    const text = cardOf(id)?.text ?? ''
    const first = text.split('\n').find((line) => line.trim()) ?? ''
    const clean = first.replace(/[\\/:*?"<>|#^[\]\0-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/^[.\s]+|[.\s]+$/g, '')
    try {
      const path = await platform.createFile(joinPath(folderOf(file.path), `${nameProblem(clean) ? 'Sem título' : clean}.md`))
      const { hash } = await platform.readFile(path)
      if (!(await platform.writeFile(path, text, hash)).ok) throw new Error('A nota nova mudou antes de receber o texto. O cartão continua como estava.')
      doc.apply((data) => patchNodes(data, (node) => (node.id === id ? { type: 'file', file: path, text: undefined, mynotion: undefined, ...(lookOf(node) && FILE_SIZE) } : undefined)))
    } catch (error) {
      onError(error)
    }
  }

  /** Devolve o foco, para continuar escrevendo ou usar o teclado no quadro. */
  const focusBack = () => (box.current!.querySelector<HTMLElement>('.card-editor .cm-content') ?? box.current!).focus()
  const colorItems = (ids: Ids): MenuItem[] => {
    const cards = doc.data.nodes.filter((node) => ids.has(node.id))
    const all = [...cards, ...doc.data.edges.filter((edge) => ids.has(edge.id))]
    const colors = new Set(all.map((item) => item.color))
    const groups = all.length > 0 && all.length === cards.length && cards.every((card) => card.type === 'group')
    const papers = groups || (all.length === cards.length && cards.every((card) => lookOf(card) === 'sticky'))
    const current = colors.size === 1 ? [...colors][0] : null
    const choose = (color: string | undefined) => {
      paint(ids, color)
      if (editing) focusBack()
    }
    const list: MenuItem = { label: 'Cor', colors: papers ? PAPERS : COLORS, required: papers, current, choose }
    return groups ? [list, { label: 'Sem cor', checked: current === undefined, run: () => choose(undefined) }] : [list]
  }
  /** Um grupo alinha o que tem dentro. Vários itens são alinhados entre si. */
  const alignItems = (ids: Ids): MenuItem[] => {
    const [first] = ids
    const group = ids.size === 1 && cardOf(first)?.type === 'group' ? first : null
    const inner = group ? contentsOf(doc.data, group) : ids
    if (outermost(doc.data, inner).length < 2) return []
    return [
      ...(Object.keys(ALIGNMENTS) as Alignment[]).map((how) => ({ label: ALIGNMENTS[how], run: () => doc.apply((data) => align(data, inner, how)) })),
      'line',
      ...(Object.keys(ARRANGEMENTS) as Arrangement[]).map((how) => ({
        label: ARRANGEMENTS[how],
        run: () =>
          doc.apply((data) => {
            const next = arrange(data, inner, how)
            return group ? growAround(next, group, inner) : next
          })
      }))
    ]
  }
  const backgroundItems = (ids: Ids): MenuItem[] => {
    const set = (fields: Partial<CanvasNode>) => doc.apply((data) => patchNodes(data, (node) => (ids.has(node.id) ? fields : undefined)))
    const own = doc.data.nodes.filter((node) => ids.has(node.id) && node.background)
    const items: MenuItem[] = [
      { label: 'Imagem do computador', run: () => pickFiles(([image]) => void (image && store(image).then((path) => path && set({ background: path })).catch(onError)), true) },
      {
        label: 'Imagem do cofre',
        run: () => setPicking({ label: 'Escolha uma imagem do cofre', files: files.filter(({ path }) => isImage(path)), run: (path) => set({ background: path }) })
      }
    ]
    if (own.length)
      items.push(
        'line',
        ...(Object.keys(BACKGROUND_STYLES) as BackgroundStyle[]).map((style) => ({
          label: BACKGROUND_STYLES[style].label,
          checked: own.every((node) => backgroundStyleOf(node) === style),
          run: () => set({ backgroundStyle: style })
        })),
        'line',
        { label: 'Tirar a imagem', danger: true, run: () => set({ background: undefined, backgroundStyle: undefined }) }
      )
    return items
  }
  const itemsFor = (ids: Ids, at: Point): MenuItem[] => {
    const cards = doc.data.nodes.filter((node) => ids.has(node.id))
    const own: MenuItem[] = []
    if (cards.length === 1) {
      const [{ id, type, file: path = '', url = '' }] = cards
      const exists = !live.missing.has(path)
      if (type === 'text') own.push({ label: 'Editar', run: () => edit(id) }, { label: 'Transformar em nota', run: () => void toNote(id) })
      if (lookOf(cards[0]) === 'free' && !isAutoWidth(cards[0]))
        own.push({
          label: 'Ajustar a largura ao texto',
          run: () => doc.apply((data) => patchNodes(data, (node) => (node.id === id ? { mynotion: { ...(node.mynotion as object), wrap: undefined } } : undefined)))
        })
      if (type === 'group') {
        const alignments = alignItems(ids)
        own.push({ label: 'Mudar o nome', run: () => edit(id) })
        if (alignments.length) own.push({ label: 'Alinhar o conteúdo…', run: () => showMenu({ ...at, items: alignments }) })
        own.push({ label: 'Imagem de fundo…', run: () => showMenu({ ...at, items: backgroundItems(ids) }) }, { label: 'Aproximar do grupo', run: () => fit(ids) })
      }
      if (type === 'link' && /^https?:\/\//i.test(url)) own.push({ label: 'Abrir no navegador', run: () => void window.open(url) })
      if (type === 'file') {
        if (exists && isNote(path) && doc.settings.editNotes) own.push({ label: 'Editar', run: () => edit(id) })
        if (exists && /\.(md|canvas|timeline)$/i.test(path))
          own.push({ label: 'Abrir', run: () => openFile(path) }, { label: 'Abrir em outra aba', run: () => openFile(path, true) })
        if (exists) own.push({ label: 'Mostrar na pasta', run: () => void platform.showInFolder(path).catch(onError) })
        own.push({ label: 'Trocar o arquivo', run: () => replaceFile(id) })
      }
    } else own.push(...alignItems(ids))
    return [
      ...own,
      ...(own.length ? ['line' as const] : []),
      ...colorItems(ids),
      'line',
      { label: 'Agrupar', run: () => group(ids) },
      { label: 'Duplicar', run: () => duplicate(ids) },
      'line',
      { label: 'Remover do canvas', danger: true, run: () => remove(ids) }
    ]
  }
  const nodeMenu = (event: React.MouseEvent, id?: string) => {
    event.preventDefault()
    let ids = chosen()
    if (id && !ids.has(id)) select((ids = new Set([id])))
    const at = { x: event.clientX, y: event.clientY }
    if (ids.size) showMenu({ ...at, items: itemsFor(ids, at) })
  }
  const paneMenu = (event: React.MouseEvent | MouseEvent) => {
    event.preventDefault()
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    showMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: 'Novo cartão', run: () => addText(at) },
        { label: 'Adicionar nota do cofre', run: () => setPicking({ label: 'Escolha uma nota ou um arquivo do cofre', run: (path) => void addPaths([path], at) }) },
        { label: 'Adicionar imagem ou arquivo', run: () => pickFiles((list) => void addFiles(list, at)) },
        {
          label: 'Novo grupo',
          run: () => addGroup(at)
        },
        'line',
        { label: 'Ver tudo', run: () => fit() }
      ]
    })
  }

  // Arrastar um grupo leva o que está dentro dele.
  const drag = useRef<{ start: Map<string, Point>; moved: Ids; carried: Ids } | null>(null)
  const dragStart = (moved: CardNode[]) => {
    const ids = new Set(moved.map((node) => node.id))
    const all = withContents(doc.data, ids)
    drag.current = {
      start: new Map(doc.data.nodes.filter((node) => all.has(node.id)).map(({ id, x, y }) => [id, { x, y }])),
      moved: ids,
      carried: new Set([...all].filter((id) => !ids.has(id)))
    }
  }
  const dragShift = ([node]: CardNode[]): Point | null => {
    const from = node && drag.current?.start.get(node.id)
    return from ? { x: node.position.x - from.x, y: node.position.y - from.y } : null
  }
  const dragMove = (moved: CardNode[]) => {
    const by = dragShift(moved)
    const now = drag.current
    if (!by || !now?.carried.size) return
    setNodes((all) =>
      all.map((node) => {
        const from = now.carried.has(node.id) && now.start.get(node.id)
        return from ? { ...node, position: { x: from.x + by.x, y: from.y + by.y } } : node
      })
    )
  }
  const dragStop = (moved: CardNode[]) => {
    const by = dragShift(moved)
    const now = drag.current
    drag.current = null
    if (by && now) doc.apply((data) => moveBy(data, new Set([...now.moved, ...now.carried]), by))
  }

  const connect = ({ source, target, sourceHandle, targetHandle }: Connection) => {
    const edge = { id: newId(), fromNode: source, fromSide: sourceHandle as Side, toNode: target, toSide: targetHandle as Side }
    doc.apply((data) => addItems(data, { edges: [edge] }))
  }
  /** Soltar no meio de um cartão liga ao lado mais perto. Soltar no vazio cria um cartão já ligado. */
  const connectEnd = (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (state.isValid || !state.fromNode || !('clientX' in event)) return
    const under = document.elementFromPoint(event.clientX, event.clientY)
    if (!under || !box.current!.contains(under) || under.closest('.react-flow__panel')) return
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    const from = { fromNode: state.fromNode.id, fromSide: state.fromHandle?.id as Side }
    const target = cardOf(under.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '')
    if (target?.id === from.fromNode && target.type !== 'group') return
    if (target && target.type !== 'group') {
      doc.apply((data) => addItems(data, { edges: [{ id: newId(), ...from, toNode: target.id, toSide: nearestSide(target, at) }] }))
      return
    }
    connectNew(from, at)
  }
  /** Um cartão novo no fim da seta. */
  const connectNew = (from: { fromNode: string; fromSide: Side }, at: Point) => {
    const side = OPPOSITE[from.fromSide]
    const { x, y } = placeBySide(side, at, TEXT_SIZE.width, TEXT_SIZE.height)
    const card: CanvasNode = { id: newId(), type: 'text', text: '', x: Math.round(x), y: Math.round(y), ...TEXT_SIZE }
    doc.apply((data) => addItems(data, { nodes: [card], edges: [{ id: newId(), ...from, toNode: card.id, toSide: side }] }), { select: new Set([card.id]) })
    edit(card.id)
  }

  // Texto, grupo e seta são desenhados no quadro. A biblioteca não recebe esses cliques.
  const cardUnder = (target: Element | null) => cardOf(target?.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '')
  const drawStart = (event: React.PointerEvent) => {
    const target = event.target as HTMLElement
    drawn.current = false
    if (!tool || event.button !== 0 || target.closest('.react-flow__panel, .bar')) return
    event.stopPropagation()
    drawn.current = true
    box.current!.focus()
    const card = cardUnder(target)
    if (tool === 'arrow' && !card) return
    drawing.current = { from: { x: event.clientX, y: event.clientY }, card }
    box.current!.setPointerCapture(event.pointerId)
  }
  const drawMove = (event: React.PointerEvent) => {
    if (!drawing.current) return
    const { from } = drawing.current
    const { left, top } = box.current!.getBoundingClientRect()
    const [line, area] = sketch.current!.children
    const set = (shape: Element, values: Record<string, number>) => Object.entries(values).forEach(([name, value]) => shape.setAttribute(name, String(value)))
    if (tool === 'arrow') set(line, { x1: from.x - left, y1: from.y - top, x2: event.clientX - left, y2: event.clientY - top })
    else
      set(area, {
        x: Math.min(from.x, event.clientX) - left,
        y: Math.min(from.y, event.clientY) - top,
        width: Math.abs(event.clientX - from.x),
        height: Math.abs(event.clientY - from.y)
      })
    sketch.current!.dataset.shape = tool!
  }
  const drawCancel = () => {
    drawing.current = null
    delete sketch.current?.dataset.shape
  }
  const drawEnd = (event: React.PointerEvent) => {
    const now = drawing.current
    // O clique que vem logo depois ainda é deste desenho.
    if (drawn.current) setTimeout(() => (drawn.current = false))
    if (!now) return
    drawCancel()
    const to = { x: event.clientX, y: event.clientY }
    const [start, end] = [flow.screenToFlowPosition(now.from), flow.screenToFlowPosition(to)]
    if (tool === 'arrow') {
      const under = document.elementFromPoint(to.x, to.y)
      if (!now.card || !under || !box.current!.contains(under) || under.closest('.react-flow__panel')) return
      const target = cardUnder(under)
      if (target?.id === now.card.id && target.type !== 'group') return
      if (target && target.id !== now.card.id) {
        const edge = { id: newId(), fromNode: now.card.id, fromSide: facingSide(now.card, target), toNode: target.id, toSide: facingSide(target, now.card) }
        doc.apply((data) => addItems(data, { edges: [edge] }), { select: new Set([edge.id]) })
      } else if (Math.hypot(to.x - now.from.x, to.y - now.from.y) < 5) return
      else connectNew({ fromNode: now.card.id, fromSide: facingSide(now.card, { ...end, width: 0, height: 0 }) }, end)
    } else {
      // Um clique usa o tamanho padrão. Arrastando, vale o que foi desenhado.
      const dragged = Math.hypot(to.x - now.from.x, to.y - now.from.y) >= 5
      const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
      const size = dragged ? { width: Math.max(120, Math.round(Math.abs(end.x - start.x))), height: Math.max(60, Math.round(Math.abs(end.y - start.y))) } : undefined
      if (tool === 'sticky') addText(middle, '', size ?? STICKY_SIZE, { color: YELLOW, ...withLook('sticky') })
      else if (tool === 'text') {
        // O texto começa onde foi o clique, e a altura vem do que for escrito.
        const width = size?.width ?? FREE_SIZE.width
        const [left, top] = [Math.min(start.x, end.x), Math.min(start.y, end.y)]
        addText({ x: left + width / 2, y: top + (dragged ? FREE_SIZE.height / 2 : 0) }, '', { ...FREE_SIZE, width }, { mynotion: { look: 'free', ...(dragged && { wrap: true }) } })
      }
      else addGroup(middle, size)
    }
    setTool(null)
  }

  const doubleClick = (event: React.MouseEvent) => {
    if (tool) return
    const target = event.target as HTMLElement
    if (target.closest('.card-editor, .edge-label, .bar, .react-flow__panel, .react-flow__handle, button, input')) return
    const card = cardOf(target.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? '')
    if (!card) {
      if (target.closest('.react-flow__pane')) addText(flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }))
    } else if (card.type === 'group') {
      if (target.closest('.group > span')) edit(card.id)
      else addText(flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }))
    } else openOrEdit(card, true)
  }
  /** Uma nota abre em outra aba. Com Enter, é editada no cartão se este canvas permitir. */
  const openOrEdit = (card: CanvasNode, open = false) => {
    const path = card.file ?? ''
    if (card.type === 'text') edit(card.id)
    else if (card.type === 'link') /^https?:\/\//i.test(card.url ?? '') && window.open(card.url)
    else if (card.type === 'file' && !live.missing.has(path)) {
      if (isNote(path) && !open && doc.settings.editNotes) edit(card.id)
      else if (/\.(md|canvas|timeline)$/i.test(path)) openFile(path, true)
    }
  }

  const onKey = (event: KeyboardEvent) => {
    const { key, code, ctrlKey: ctrl, shiftKey: shift, altKey, metaKey } = event
    if (altKey || metaKey) return
    const ids = chosen()
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]
    const letter = ctrl ? key.toLowerCase() : ''
    if (letter === 'z') shift ? doc.redo() : doc.undo()
    else if (letter === 'y') doc.redo()
    else if (letter === 'a') select(new Set([...doc.data.nodes, ...doc.data.edges].map((item) => item.id)))
    else if (letter === 'g') group(ids)
    else if (letter === 'd') duplicate(ids)
    else if (ctrl) return
    else if (key === 'Delete' || key === 'Backspace') remove(ids)
    else if (key === 'Escape') {
      if (!tool) select(new Set())
      drawCancel()
      setTool(null)
    } else if (!shift && key.toLowerCase() in TOOL_KEYS) {
      drawCancel()
      setTool(TOOL_KEYS[key.toLowerCase()])
    } else if (!shift && key.toLowerCase() === 'p') pickNote()
    else if (!shift && key.toLowerCase() === 'i') pickImage()
    else if (shift && code === 'Digit1') fit()
    else if (shift && code === 'Digit2') chosenNodes().size && fit(chosenNodes())
    else if (arrow && ids.size) {
      const step = shift ? 50 : 10
      doc.apply((data) => moveBy(data, withContents(data, ids), { x: arrow[0] * step, y: arrow[1] * step }), { tag: 'setas' })
    } else if (key === 'Enter') {
      const focused = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node')?.dataset.id
      if (focused && !ids.has(focused)) select(new Set([focused]))
      else if (ids.size === 1) {
        const [id] = ids
        const card = cardOf(id)
        if (card && card.type !== 'group') openOrEdit(card)
        else edit(id)
      }
    } else return
    event.preventDefault()
  }
  const onCopy = (event: ClipboardEvent, cut: boolean) => {
    const ids = chosenNodes()
    if (!ids.size || !event.clipboardData) return
    // Um trecho marcado com o mouse vale mais que os cartões.
    if (String(getSelection())) return
    const items = pick(doc.data, ids)
    event.preventDefault()
    event.clipboardData.setData(CLIPBOARD, JSON.stringify(items))
    const texts = items.nodes.map((node) => node.text ?? node.url ?? (node.file ? `[[${node.file.replace(/\.md$/i, '')}]]` : ''))
    event.clipboardData.setData('text/plain', texts.filter(Boolean).join('\n\n'))
    if (cut) remove(new Set(items.nodes.map((node) => node.id)))
  }
  const onPaste = (event: ClipboardEvent) => {
    const data = event.clipboardData
    if (!data) return
    const at = here()
    const items = data.getData(CLIPBOARD)
    const text = data.getData('text/plain')
    if (items) {
      const copied = JSON.parse(items) as Items
      const { x, y, width, height } = boundsOf(copied.nodes)
      insert(copied, { x: at.x - x - width / 2, y: at.y - y - height / 2 })
    } else if (data.files.length && !text) void addFiles([...data.files], at)
    else if (/^https?:\/\/\S+$/i.test(text.trim())) {
      const card = newCard(at, { type: 'link', url: text.trim() }, TITLE_SIZE)
      doc.apply((data) => addItems(data, { nodes: [card] }), { select: new Set([card.id]) })
    } else if (text.trim()) addText(at, text.replace(/\r\n?/g, '\n'))
    else return
    event.preventDefault()
  }

  const listeners = useRef({ onKey, onCopy, onPaste })
  listeners.current = { onKey, onCopy, onPaste }
  useEffect(() => {
    // Depois de fechar um menu ou clicar no vazio, o foco fica na página, e não no quadro.
    const mine = (event: Event) => {
      const target = event.target as HTMLElement
      if (document.querySelector('dialog[open], .menu')) return false
      return target === document.body || (box.current!.contains(target) && !target.closest('input, textarea, select, .cm-editor'))
    }
    const key = (event: KeyboardEvent) => {
      // Enter num botão é um clique nele.
      if (event.key === 'Enter' && (event.target as HTMLElement).closest('button')) return
      if (mine(event)) listeners.current.onKey(event)
    }
    const copy = (event: ClipboardEvent) => mine(event) && listeners.current.onCopy(event, event.type === 'cut')
    const paste = (event: ClipboardEvent) => mine(event) && listeners.current.onPaste(event)
    window.addEventListener('keydown', key)
    window.addEventListener('copy', copy)
    window.addEventListener('cut', copy)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('copy', copy)
      window.removeEventListener('cut', copy)
      window.removeEventListener('paste', paste)
    }
  }, [])

  // Os textos livres e post-its escolhidos, ou o que está sendo escrito. Misturado com outros itens, a barra não aparece.
  const chosenCards = editing ? [cardOf(editing)] : nodes.filter((node) => node.selected).map((node) => cardOf(node.id))
  const looseTexts = chosenCards.every((card) => card && lookOf(card)) ? (chosenCards as CanvasNode[]) : []
  const groups = chosenCards.every((card) => card?.type === 'group') ? (chosenCards as CanvasNode[]) : []
  const groupIds = new Set(groups.map((card) => card.id))
  const styleTexts = (style: Partial<TextStyle>) => {
    const ids = new Set(looseTexts.map((card) => card.id))
    doc.apply((data) => patchNodes(data, (node) => (ids.has(node.id) ? withTextStyle(node, style) : undefined)))
    focusBack()
    // O tamanho novo entra na tela de uma vez, antes de a biblioteca medir os cartões.
    const elementOf = (id: string) => box.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"] .card`)
    requestAnimationFrame(() =>
      flushSync(() =>
        doc.amend((data) =>
          patchNodes(data, (node) => {
            const element = ids.has(node.id) && elementOf(node.id)
            return element ? textSize(node, element) : undefined
          })
        )
      )
    )
  }

  return (
    <ActionsContext value={actions}>
      <LiveContext value={live}>
        <ToolsContext value={tools}>
          <div
            className="board"
            data-status-bar={doc.settings.statusBar}
            data-tool={tool ?? undefined}
            ref={box}
            tabIndex={-1}
            onPointerMove={(event) => (pointer.current = { x: event.clientX, y: event.clientY })}
            onPointerLeave={() => (pointer.current = null)}
            onPointerDownCapture={(event) => {
              if (editing && !(event.target as HTMLElement).closest('.label-input, .card-editor, .bar')) edit(null)
              drawStart(event)
            }}
            onPointerMoveCapture={drawMove}
            onPointerUpCapture={drawEnd}
            onPointerCancel={drawCancel}
            onMouseDownCapture={(event) => {
              if (!drawn.current) return
              event.preventDefault()
              event.stopPropagation()
            }}
            onClickCapture={(event) => drawn.current && event.stopPropagation()}
            onDoubleClick={doubleClick}
            onClick={(event) => {
              const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('.card-body a[href]')
              if (!link) return
              event.preventDefault()
              if (/^https?:/i.test(link.href)) window.open(link.href)
            }}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(DRAG) && !event.dataTransfer.types.includes('Files')) return
              // Dentro de um cartão em edição, quem recebe é o editor.
              if ((event.target as HTMLElement).closest('.card-editor')) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'copy'
            }}
            onDrop={(event) => {
              if ((event.target as HTMLElement).closest('.card-editor')) return
              const path = event.dataTransfer.getData(DRAG)
              const dropped = [...event.dataTransfer.files]
              if (!path && !dropped.length) return
              event.preventDefault()
              const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
              if (dropped.length) void addFiles(dropped, at)
              else if (files.some((item) => item.path === path)) void addPaths([path], at)
            }}
          >
            <ReactFlow
              className="canvas"
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={(changes) => setNodes((all) => changes.applyTo(all))}
              onEdgesChange={(changes) => setEdges((all) => changes.applyTo(all))}
              onNodeDragStart={(_, __, moved) => dragStart(moved)}
              onNodeDrag={(_, __, moved) => dragMove(moved)}
              onNodeDragStop={(_, __, moved) => dragStop(moved)}
              onSelectionDragStart={(_, moved) => dragStart(moved)}
              onSelectionDrag={(_, moved) => dragMove(moved)}
              onSelectionDragStop={(_, moved) => dragStop(moved)}
              onNodeContextMenu={(event, node) => nodeMenu(event, node.id)}
              onSelectionContextMenu={(event) => nodeMenu(event)}
              onEdgeContextMenu={(event, edge) => edgeMenu(event, edge.id)}
              onEdgeDoubleClick={(_, edge) => edit(edge.id)}
              onPaneContextMenu={paneMenu}
              onConnect={connect}
              onConnectEnd={connectEnd}
              onReconnect={(edge, { source, target, sourceHandle, targetHandle }) =>
                doc.apply((data) =>
                  patchEdges(data, (item) =>
                    item.id === edge.id ? { fromNode: source, fromSide: sourceHandle as Side, toNode: target, toSide: targetHandle as Side } : undefined
                  )
                )
              }
              isValidConnection={({ source, target }) => source !== target}
              connectionMode={ConnectionMode.Loose}
              connectOnClick={false}
              zIndexMode="manual"
              onlyRenderVisibleElements
              // O teclado é tratado aqui, para tudo entrar no histórico.
              disableKeyboardA11y
              deleteKeyCode={null}
              selectionKeyCode={null}
              multiSelectionKeyCode={['Shift', 'Control']}
              selectionOnDrag
              selectionMode={SelectionMode.Partial}
              panOnDrag={[1]}
              panOnScroll
              zoomOnDoubleClick={false}
              onMoveEnd={(_, viewport) => (memory.viewport = viewport)}
              minZoom={0.05}
              maxZoom={4}
              defaultViewport={place}
              fitView={!place}
              fitViewOptions={{ maxZoom: 1 }}
            >
              <Background />
              {looseTexts.length > 0 && <TextStyleBar cards={looseTexts} onChange={styleTexts} colors={colorItems(new Set(looseTexts.map((card) => card.id)))} showMenu={showMenu} />}
              {groups.length > 0 && (
                <GroupBar
                  groups={groups}
                  colors={colorItems(groupIds)}
                  alignments={alignItems(groupIds)}
                  backgrounds={backgroundItems(groupIds)}
                  onRemove={() => remove(groupIds)}
                  onZoom={() => fit(groupIds)}
                  onRename={() => edit(groups[0].id)}
                  showMenu={showMenu}
                />
              )}
              <Panel position="bottom-center">
                <Toolbar
                  tool={tool}
                  onTool={setTool}
                  pickPage={pickNote}
                  newPage={() => void newPage()}
                  pickImage={pickImage}
                  pickVaultFile={pickVaultFile}
                  showMenu={showMenu}
                />
              </Panel>
              <Panel position="top-right">
                <Bar label="Zoom e histórico" vertical>
                  <IconButton label="Aproximar" onClick={() => void flow.zoomIn({ duration: 150 })}>
                    <PlusIcon />
                  </IconButton>
                  <button className="zoom" title="Voltar a 100%" aria-label="Voltar a 100%" onClick={() => void flow.zoomTo(1, { duration: 150 })}>
                    <ZoomLabel />
                  </button>
                  <IconButton label="Afastar" onClick={() => void flow.zoomOut({ duration: 150 })}>
                    <MinusIcon />
                  </IconButton>
                  <IconButton label="Ver tudo" shortcut="Shift+1" onClick={() => fit()}>
                    <FitIcon />
                  </IconButton>
                  <hr />
                  <HistoryButtons doc={doc} />
                  <hr />
                  <IconButton label="Configurações do canvas" onClick={() => setSettings(true)}>
                    <SettingsIcon />
                  </IconButton>
                  <IconButton label="Ajuda do canvas" onClick={() => setHelp(true)}>
                    <HelpIcon />
                  </IconButton>
                </Bar>
              </Panel>
              {!nodes.length && <Panel position="top-center" className="canvas-hint">Dê dois cliques no quadro para criar um cartão.</Panel>}
            </ReactFlow>
            <svg className="sketch" ref={sketch} aria-hidden="true">
              <line />
              <rect rx="8" />
            </svg>
          </div>
          {picking && (
            <FilePicker label={picking.label} files={picking.files ?? files} recent={recent} onPick={picking.run} onClose={() => setPicking(null)} />
          )}
          {settings && (
            <Dialog title="Configurações do canvas" onClose={() => setSettings(false)}>
              <div className="settings">
                <CheckSetting
                  label="Editar páginas nos cartões"
                  hint="Selecione o cartão e aperte Enter, ou use Editar no botão direito. Dois cliques continuam abrindo a página."
                  checked={doc.settings.editNotes}
                  onChange={(editNotes) => doc.setSettings({ ...doc.settings, editNotes })}
                />
                <CheckSetting
                  label="Barra de status"
                  hint="Mostra os arquivos do cofre, os links inversos e o aviso de versão nova."
                  checked={doc.settings.statusBar}
                  onChange={(statusBar) => doc.setSettings({ ...doc.settings, statusBar })}
                />
                <Hint>Vale só para este canvas.</Hint>
              </div>
            </Dialog>
          )}
          {help && (
            <Dialog title="Como usar o canvas" onClose={() => setHelp(false)}>
              <dl className="help">
                {HELP.map(([what, how]) => (
                  <div key={what}>
                    <dt>{what}</dt>
                    <dd>{how}</dd>
                  </div>
                ))}
              </dl>
            </Dialog>
          )}
        </ToolsContext>
      </LiveContext>
    </ActionsContext>
  )
}
