/** Mudanças num canvas. Cada função devolve um canvas novo, ou o mesmo se nada mudou. */
import type { CanvasData, CanvasEdge, CanvasNode, Side } from './json-canvas'

export interface Point {
  x: number
  y: number
}
export interface Box extends Point {
  width: number
  height: number
}
export type Ids = ReadonlySet<string>
export type Items = Pick<CanvasData, 'nodes' | 'edges'>

export const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, '0')).join('')

export const addItems = (data: CanvasData, { nodes = [], edges = [] }: Partial<Items>): CanvasData =>
  nodes.length || edges.length ? { ...data, nodes: [...data.nodes, ...nodes], edges: [...data.edges, ...edges] } : data

/** Muda só os campos dados. Um campo com undefined é tirado do arquivo. */
function patch<T extends { id: string }>(list: T[], fieldsOf: (item: T) => Partial<T> | undefined): T[] {
  let changed = false
  const next = list.map((item) => {
    const fields = fieldsOf(item)
    if (!fields || Object.entries(fields).every(([key, value]) => item[key as keyof T] === value)) return item
    changed = true
    return Object.fromEntries(Object.entries({ ...item, ...fields }).filter(([, value]) => value !== undefined)) as T
  })
  return changed ? next : list
}

export function patchNodes(data: CanvasData, fieldsOf: (node: CanvasNode) => Partial<CanvasNode> | undefined): CanvasData {
  const nodes = patch(data.nodes, fieldsOf)
  return nodes === data.nodes ? data : { ...data, nodes }
}

export function patchEdges(data: CanvasData, fieldsOf: (edge: CanvasEdge) => Partial<CanvasEdge> | undefined): CanvasData {
  const edges = patch(data.edges, fieldsOf)
  return edges === data.edges ? data : { ...data, edges }
}

/** Tira os itens e as setas que ficariam soltas. */
export function removeItems(data: CanvasData, ids: Ids): CanvasData {
  const nodes = data.nodes.filter((node) => !ids.has(node.id))
  const edges = data.edges.filter((edge) => !ids.has(edge.id) && !ids.has(edge.fromNode) && !ids.has(edge.toNode))
  return nodes.length === data.nodes.length && edges.length === data.edges.length ? data : { ...data, nodes, edges }
}

export function boundsOf(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x))
  const y = Math.min(...boxes.map((box) => box.y))
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y
  }
}

const inside = (box: Box, outer: Box) =>
  box.x >= outer.x && box.y >= outer.y && box.x + box.width <= outer.x + outer.width && box.y + box.height <= outer.y + outer.height

/** Os itens e tudo o que está dentro dos grupos entre eles. No arquivo, um grupo não diz o que contém: vale a posição. */
export function withContents(data: CanvasData, ids: Ids): Set<string> {
  const groups = data.nodes.filter((node) => node.type === 'group' && ids.has(node.id))
  return new Set([...ids, ...data.nodes.filter((node) => groups.some((group) => inside(node, group))).map((node) => node.id)])
}

export const moveBy = (data: CanvasData, ids: Ids, { x, y }: Point): CanvasData =>
  patchNodes(data, (node) => (ids.has(node.id) ? { x: Math.round(node.x + x), y: Math.round(node.y + y) } : undefined))

const GROUP_MARGIN = 20

/** Um grupo em volta dos itens. Vem antes deles no arquivo, para outros programas o desenharem atrás. */
export function groupItems(data: CanvasData, ids: Ids, id: string): CanvasData {
  const nodes = data.nodes.filter((node) => ids.has(node.id))
  if (!nodes.length) return data
  const { x, y, width, height } = boundsOf(nodes)
  const group: CanvasNode = {
    id,
    type: 'group',
    x: x - GROUP_MARGIN,
    y: y - GROUP_MARGIN,
    width: width + 2 * GROUP_MARGIN,
    height: height + 2 * GROUP_MARGIN,
    label: 'Grupo'
  }
  return { ...data, nodes: [group, ...data.nodes] }
}

export const ALIGNMENTS = {
  left: 'Alinhar à esquerda',
  center: 'Alinhar ao centro',
  right: 'Alinhar à direita',
  top: 'Alinhar em cima',
  middle: 'Alinhar no meio',
  bottom: 'Alinhar embaixo'
}
export type Alignment = keyof typeof ALIGNMENTS

/** Os itens que se movem por conta própria: o que está dentro de um grupo escolhido vai junto com ele. */
export function outermost(data: CanvasData, ids: Ids): CanvasNode[] {
  const groups = data.nodes.filter((node) => node.type === 'group' && ids.has(node.id))
  return data.nodes.filter((node) => ids.has(node.id) && !groups.some((group) => group !== node && inside(node, group)))
}

/** O que está dentro de um grupo, sem ele. */
export function contentsOf(data: CanvasData, id: string): Set<string> {
  const all = withContents(data, new Set([id]))
  all.delete(id)
  return all
}

/** Leva cada item, com o conteúdo dele, para um lugar. */
function place(data: CanvasData, nodes: CanvasNode[], to: (node: CanvasNode) => Partial<Point>): CanvasData {
  // Os conteúdos são vistos antes de mover, para um item não entrar em outro grupo no caminho.
  const steps = nodes.map((node) => {
    const { x = node.x, y = node.y } = to(node)
    return { ids: withContents(data, new Set([node.id])), by: { x: x - node.x, y: y - node.y } }
  })
  return steps.reduce((next, step) => moveBy(next, step.ids, step.by), data)
}

/** Alinha os itens entre si. O conteúdo de um grupo vai junto com ele. */
export function align(data: CanvasData, ids: Ids, how: Alignment): CanvasData {
  const chosen = outermost(data, ids)
  if (chosen.length < 2) return data
  const all = boundsOf(chosen)
  const places: Record<Alignment, (box: Box) => Partial<Point>> = {
    left: () => ({ x: all.x }),
    center: (box) => ({ x: all.x + (all.width - box.width) / 2 }),
    right: (box) => ({ x: all.x + all.width - box.width }),
    top: () => ({ y: all.y }),
    middle: (box) => ({ y: all.y + (all.height - box.height) / 2 }),
    bottom: (box) => ({ y: all.y + all.height - box.height })
  }
  return place(data, chosen, places[how])
}

export const ARRANGEMENTS = { row: 'Organizar em linha', column: 'Organizar em coluna', grid: 'Organizar em grade' }
export type Arrangement = keyof typeof ARRANGEMENTS
/** Cabe o nome que aparece acima de um cartão de nota. */
const ARRANGE_GAP = 40

/** Põe os itens lado a lado, na ordem em que já estão, a partir do canto de cima à esquerda. */
export function arrange(data: CanvasData, ids: Ids, how: Arrangement): CanvasData {
  const nodes = outermost(data, ids)
  if (nodes.length < 2) return data
  const start = boundsOf(nodes)
  nodes.sort(how === 'row' ? (a, b) => a.x - b.x || a.y - b.y : (a, b) => a.y - b.y || a.x - b.x)
  const columns = how === 'row' ? nodes.length : how === 'column' ? 1 : Math.ceil(Math.sqrt(nodes.length))
  const widths: number[] = []
  const heights: number[] = []
  nodes.forEach(({ width, height }, i) => {
    const [row, column] = [Math.floor(i / columns), i % columns]
    widths[column] = Math.max(widths[column] ?? 0, width)
    heights[row] = Math.max(heights[row] ?? 0, height)
  })
  const before = (sizes: number[], count: number) => sizes.slice(0, count).reduce((sum, size) => sum + size + ARRANGE_GAP, 0)
  const spots = new Map(nodes.map(({ id }, i) => [id, { x: start.x + before(widths, i % columns), y: start.y + before(heights, Math.floor(i / columns)) }]))
  return place(data, nodes, ({ id }) => spots.get(id)!)
}

/** Aumenta um grupo, se for preciso, para os itens caberem nele. */
export function growAround(data: CanvasData, id: string, ids: Ids): CanvasData {
  const items = data.nodes.filter((node) => ids.has(node.id))
  if (!items.length) return data
  const { x, y, width, height } = boundsOf(items)
  return patchNodes(data, (node) =>
    node.id === id ? { width: Math.max(node.width, x + width + GROUP_MARGIN - node.x), height: Math.max(node.height, y + height + GROUP_MARGIN - node.y) } : undefined
  )
}

/** Os itens, o conteúdo dos grupos e as setas entre eles. */
export function pick(data: CanvasData, ids: Ids): Items {
  const all = withContents(data, ids)
  return {
    nodes: data.nodes.filter((node) => all.has(node.id)),
    edges: data.edges.filter((edge) => all.has(edge.fromNode) && all.has(edge.toNode))
  }
}

/** Cópia com identificadores novos, deslocada. */
export function cloneItems({ nodes, edges }: Items, by: Point): Items {
  const ids = new Map(nodes.map((node) => [node.id, newId()]))
  return {
    nodes: nodes.map((node) => ({ ...node, id: ids.get(node.id)!, x: Math.round(node.x + by.x), y: Math.round(node.y + by.y) })),
    edges: edges.map((edge) => ({ ...edge, id: newId(), fromNode: ids.get(edge.fromNode)!, toNode: ids.get(edge.toNode)! }))
  }
}

export const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

/** O lado do cartão mais perto de um ponto. */
export function nearestSide(box: Box, { x, y }: Point): Side {
  const distances: [Side, number][] = [
    ['top', Math.abs(y - box.y)],
    ['right', Math.abs(box.x + box.width - x)],
    ['bottom', Math.abs(box.y + box.height - y)],
    ['left', Math.abs(x - box.x)]
  ]
  return distances.sort((a, b) => a[1] - b[1])[0][0]
}

/** O lado de um cartão que está virado para o outro. */
export function facingSide(from: Box, to: Box): Side {
  const x = (to.x + to.width / 2 - from.x - from.width / 2) / (from.width + to.width)
  const y = (to.y + to.height / 2 - from.y - from.height / 2) / (from.height + to.height)
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? 'left' : 'right'
  return y < 0 ? 'top' : 'bottom'
}

/** Onde pôr um cartão para que o meio de um dos lados fique no ponto. */
export function placeBySide(side: Side, { x, y }: Point, width: number, height: number): Point {
  if (side === 'left') return { x, y: y - height / 2 }
  if (side === 'right') return { x: x - width, y: y - height / 2 }
  if (side === 'top') return { x: x - width / 2, y }
  return { x: x - width / 2, y: y - height }
}
