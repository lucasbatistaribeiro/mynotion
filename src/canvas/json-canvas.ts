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
  return { ...data, nodes: data.nodes ?? [], edges: data.edges ?? [] }
}

export const serializeCanvas = (data: CanvasData) => JSON.stringify(data, null, '\t')

const PALETTE: Record<string, string> = {
  '1': '#e5484d',
  '2': '#f0883e',
  '3': '#e2b714',
  '4': '#46a758',
  '5': '#3aa6b9',
  '6': '#8e6cd9'
}

export const colorOf = (color?: string) =>
  color && (PALETTE[color] ?? (/^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined))
