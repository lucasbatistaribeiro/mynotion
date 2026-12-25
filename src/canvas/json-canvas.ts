/** Formato JSON Canvas 1.0 (https://jsoncanvas.org). Campos desconhecidos são mantidos. */
import { FONTS } from '../vault/vault-settings'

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
  /** A imagem de fundo de um grupo, e como ela ocupa o espaço. */
  background?: string
  backgroundStyle?: string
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

/** Um texto livre tem a largura do que está escrito, até alguém puxar a lateral. */
export const isAutoWidth = (card: CanvasNode) => lookOf(card) === 'free' && (card.mynotion as { wrap?: unknown }).wrap !== true

export const TEXT_FONTS = { ...FONTS, manuscrita: { label: 'Manuscrita', css: "'Segoe Print', 'Comic Sans MS', cursive" } }
export interface TextStyle {
  font: keyof typeof TEXT_FONTS
  size: number
  weight: number
}
const defaultStyle = (card: CanvasNode): TextStyle => ({ font: 'padrao', size: lookOf(card) === 'sticky' ? 16 : 14, weight: 400 })

/** O estilo de um texto livre ou de um post-it. Um valor estranho no arquivo vira o padrão. */
export function textStyleOf(card: CanvasNode): TextStyle {
  const { mynotion } = card
  const other = defaultStyle(card)
  const { font, size, weight } = (typeof mynotion === 'object' && mynotion !== null ? mynotion : {}) as Record<string, unknown>
  const number = (value: unknown, min: number, max: number, other: number) => (typeof value === 'number' && value >= min && value <= max ? value : other)
  return {
    font: typeof font === 'string' && Object.hasOwn(TEXT_FONTS, font) ? (font as TextStyle['font']) : other.font,
    size: number(size, 8, 400, other.size),
    weight: number(weight, 100, 900, other.weight)
  }
}

/** Muda o estilo. Num texto livre de largura fixa, ela acompanha o tamanho da letra, para as linhas quebrarem no mesmo lugar. */
export function withTextStyle(card: CanvasNode, change: Partial<TextStyle>): Partial<CanvasNode> {
  const before = textStyleOf(card)
  const next = { ...before, ...change }
  const normal = defaultStyle(card)
  const own = Object.fromEntries(Object.entries(next).filter(([name, value]) => value !== normal[name as keyof TextStyle]))
  const { font: _, size: __, weight: ___, ...others } = card.mynotion as Record<string, unknown>
  const width = lookOf(card) === 'free' && !isAutoWidth(card) ? Math.round((card.width * next.size) / before.size) : card.width
  return { width, mynotion: { ...others, ...own } }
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

/**
 * As cores dos post-its: a do tema claro e a do escuro, mais apagada. O texto é sempre escuro.
 * As que existem no formato guardam o número dele, e as outras, a cor clara.
 */
const paper = (value: string, label: string, light: string, dark: string) => ({ value, label, css: `light-dark(${light}, ${dark})` })
export const PAPERS = [
  paper('3', 'Amarelo', '#ffe08a', '#d6c07e'),
  paper('2', 'Laranja', '#ffc68f', '#d3a985'),
  paper('1', 'Coral', '#ffb3a6', '#cb978d'),
  paper('#ffbad9', 'Rosa', '#ffbad9', '#caa0b3'),
  paper('6', 'Lilás', '#dcc6ff', '#b1a4c9'),
  paper('#b9d4ff', 'Azul', '#b9d4ff', '#9aaec9'),
  paper('5', 'Ciano', '#b0e6ee', '#95b9bf'),
  paper('4', 'Verde', '#b5e6b8', '#9aba9c'),
  paper('#dbeca2', 'Lima', '#dbeca2', '#b7c191'),
  paper('#ebdfca', 'Areia', '#ebdfca', '#beb5a4'),
  paper('#dcdcdc', 'Cinza', '#dcdcdc', '#a6a6a6'),
  paper('#ffffff', 'Branco', '#ffffff', '#d9d9d9')
]
/** Uma cor escolhida em outro programa também é suavizada. */
export function paperOf(color?: string) {
  const known = PAPERS.find(({ value }) => value === (color ?? '#ffffff').toLowerCase())
  const other = colorOf(color) ?? '#ffffff'
  return known?.css ?? `light-dark(color-mix(in srgb, ${other} 45%, white), color-mix(in srgb, ${other} 30%, #b4b4b4))`
}

/** Um grupo usa as mesmas cores, com o fundo quase transparente. No tema claro, a borda é mais forte, para aparecer no branco. */
export function groupColors(color?: string) {
  if (!colorOf(color)) return undefined
  const paper = paperOf(color)
  return { borderColor: `color-mix(in srgb, ${paper} 82%, light-dark(#000, transparent))`, backgroundColor: `color-mix(in srgb, ${paper} 20%, transparent)` }
}

/** Os modos do formato. Sem o campo, a imagem preenche o grupo. */
export const BACKGROUND_STYLES = {
  cover: { label: 'Preencher o grupo', css: 'center / cover no-repeat' },
  ratio: { label: 'Mostrar a imagem inteira', css: 'center / contain no-repeat' },
  repeat: { label: 'Repetir a imagem', css: '0 0 / auto repeat' }
}
export type BackgroundStyle = keyof typeof BACKGROUND_STYLES
export const backgroundStyleOf = ({ backgroundStyle }: CanvasNode): BackgroundStyle =>
  typeof backgroundStyle === 'string' && Object.hasOwn(BACKGROUND_STYLES, backgroundStyle) ? (backgroundStyle as BackgroundStyle) : 'cover'

export const colorOf = (color?: string) =>
  color && (COLORS.find(({ value }) => value === color)?.css ?? (/^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined))
