/** Formato JSON Canvas 1.0 (https://jsoncanvas.org). Campos desconhecidos são mantidos. */
export type Side = 'top' | 'right' | 'bottom' | 'left'

export interface CanvasNode {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  color?: string
  text?: string
  file?: string
  url?: string
  label?: string
  [extra: string]: unknown
}

export interface CanvasEdge {
  id: string
  fromNode: string
  toNode: string
  fromSide?: Side
  toSide?: Side
  /** Sem o campo: nada no começo da seta e uma ponta no fim. */
  fromEnd?: 'none' | 'arrow'
  toEnd?: 'none' | 'arrow'
  color?: string
  label?: string
  [extra: string]: unknown
}

export interface CanvasData {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  [extra: string]: unknown
}

export function parseCanvas(text: string): CanvasData {
  const data = text.trim() ? JSON.parse(text) : {}
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('O arquivo não é um canvas')
  const nodes: CanvasNode[] = data.nodes ?? []
  const edges: CanvasEdge[] = data.edges ?? []
  const valid =
    Array.isArray(nodes) &&
    Array.isArray(edges) &&
    nodes.every((node) => typeof node?.id === 'string' && [node.x, node.y, node.width, node.height].every(Number.isFinite)) &&
    edges.every((edge) => typeof edge?.id === 'string')
  if (!valid) throw new Error('O arquivo não é um canvas')
  return { ...data, nodes, edges }
}

/** Como um texto aparece: solto no quadro ou num post-it. Sem o campo, é um cartão, como nos outros programas. */
export type Look = 'free' | 'sticky'
export const withLook = (look: Look) => ({ mynotion: { look } })
export function lookOf({ type, mynotion }: CanvasNode): Look | undefined {
  const look = type === 'text' ? (mynotion as { look?: unknown } | null | undefined)?.look : undefined
  return look === 'free' || look === 'sticky' ? look : undefined
}

/** Configurações deste canvas, guardadas no campo mynotion do arquivo. Outros programas ignoram o campo. */
export interface CanvasSettings {
  /** Permite editar as páginas dentro dos cartões. */
  editNotes: boolean
  /** Mostra a barra de baixo da janela. */
  statusBar: boolean
}
const SETTINGS = ['editNotes', 'statusBar'] as const

const saved = (data: CanvasData): Record<string, unknown> => {
  const value = data.mynotion
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
export const settingsOf = (data: CanvasData): CanvasSettings => ({
  editNotes: saved(data).editNotes === true,
  statusBar: saved(data).statusBar === true
})

/** Só o que está ligado vai para o arquivo. */
export function withSettings(data: CanvasData, settings: CanvasSettings): CanvasData {
  const next = { ...saved(data) }
  for (const name of SETTINGS) {
    if (settings[name]) next[name] = true
    else delete next[name]
  }
  const { mynotion: _, ...rest } = data
  return (Object.keys(next).length ? { ...rest, mynotion: next } : rest) as CanvasData
}

export const serializeCanvas = (data: CanvasData) => JSON.stringify(data, null, '\t')

/** As seis cores do formato. O arquivo guarda só o número. */
export const COLORS = [
  { value: '1', label: 'Vermelho', css: '#e5484d' },
  { value: '2', label: 'Laranja', css: '#f0883e' },
  { value: '3', label: 'Amarelo', css: '#e2b714' },
  { value: '4', label: 'Verde', css: '#46a758' },
  { value: '5', label: 'Ciano', css: '#3aa6b9' },
  { value: '6', label: 'Roxo', css: '#8e6cd9' }
]

export const colorOf = (color?: string) =>
  color && (COLORS.find(({ value }) => value === color)?.css ?? (/^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined))
