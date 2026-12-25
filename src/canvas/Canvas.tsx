import { createContext, memo, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  Background,
  ConnectionMode,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  useNodesState,
  useViewportStore,
  type Viewport
} from '@xyflow/react'
import { platform } from '../platform'
import type { OpenFile } from '../vault/open-file'
import { type CanvasData, type CanvasNode, colorOf, parseCanvas, serializeCanvas, type Side } from './json-canvas'
import { renderMarkdown } from './render-markdown'

type CardNode = Node<{ card: CanvasNode }>

const SIDES: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left
}
/** Abaixo deste zoom o texto não é legível: o cartão mostra só o título. */
const DETAIL_ZOOM = 0.3

interface Actions {
  setText(id: string, text: string): void
  openFile(path: string): void
}
const ActionsContext = createContext<Actions | null>(null)

const isImage = (path: string) => /\.(png|jpe?g|gif|webp|svg)$/i.test(path)
const titleOf = (card: CanvasNode) =>
  card.type === 'file'
    ? (card.file ?? '').replace(/^.*\//, '').replace(/\.md$/i, '')
    : (card.text ?? card.url ?? '').split('\n')[0].replace(/^#+\s*/, '')

function NoteContent({ path }: { path: string }) {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    platform.readFile(path).then(
      ({ text }) => active && setHtml(renderMarkdown(text)),
      () => active && setHtml('<p>Arquivo não encontrado</p>')
    )
    return () => {
      active = false
    }
  }, [path])
  return <div className="card-body" dangerouslySetInnerHTML={{ __html: html ?? '' }} />
}

function TextContent({ card }: { card: CanvasNode }) {
  const actions = useContext(ActionsContext)!
  const [editing, setEditing] = useState(false)
  const html = useMemo(() => renderMarkdown(card.text ?? ''), [card.text])
  if (editing) {
    return (
      <textarea
        className="card-body nodrag nowheel"
        autoFocus
        defaultValue={card.text}
        onBlur={(event) => {
          setEditing(false)
          if (event.target.value !== card.text) actions.setText(card.id, event.target.value)
        }}
        onKeyDown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
      />
    )
  }
  return <div className="card-body" onDoubleClick={() => setEditing(true)} dangerouslySetInnerHTML={{ __html: html }} />
}

const Card = memo(function Card({ data: { card } }: NodeProps<CardNode>) {
  const actions = useContext(ActionsContext)!
  const detailed = useViewportStore((state) => state.transform[2] >= DETAIL_ZOOM)
  const color = colorOf(card.color)
  let content
  if (card.type === 'file' && isImage(card.file ?? '')) {
    content = <img className="card-image" src={platform.assetUrl(card.file!)} alt={titleOf(card)} draggable={false} />
  } else if (!detailed) {
    content = <div className="card-far">{titleOf(card)}</div>
  } else if (card.type === 'file') {
    content = (
      <>
        <div className="card-title" onDoubleClick={() => actions.openFile(card.file!)} title="Dois cliques abrem a nota">
          {titleOf(card)}
        </div>
        {/\.md$/i.test(card.file ?? '') && <NoteContent path={card.file!} />}
      </>
    )
  } else if (card.type === 'text') {
    content = <TextContent card={card} />
  } else {
    content = <div className="card-body">{card.url}</div>
  }
  return (
    <div className="card" style={color ? { borderColor: color } : undefined}>
      {content}
      {(Object.keys(SIDES) as Side[]).map((side) => (
        <Handle key={side} id={side} type="source" position={SIDES[side]} isConnectable={false} />
      ))}
    </div>
  )
})

function Group({ data: { card } }: NodeProps<CardNode>) {
  return (
    <div className="group" style={{ borderColor: colorOf(card.color) }}>
      <span>{card.label}</span>
    </div>
  )
}

const nodeTypes = { card: Card, group: Group }

const toNode = (card: CanvasNode): CardNode => ({
  id: card.id,
  type: card.type === 'group' ? 'group' : 'card',
  position: { x: card.x, y: card.y },
  width: card.width,
  height: card.height,
  zIndex: card.type === 'group' ? -1 : 0,
  data: { card }
})

export function Canvas({ file, openFile }: { file: OpenFile; openFile(path: string): void }) {
  const [data] = useState<CanvasData>(() => parseCanvas(file.text))
  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>(data.nodes.map(toNode))
  // Ao voltar para a aba, o quadro fica onde estava.
  const [place] = useState(() => file.memory.view as Viewport | undefined)
  const edges = useMemo<Edge[]>(
    () =>
      data.edges.map((edge) => ({
        id: edge.id,
        source: edge.fromNode,
        target: edge.toNode,
        sourceHandle: edge.fromSide ?? 'right',
        targetHandle: edge.toSide ?? 'left',
        label: edge.label,
        style: { stroke: colorOf(edge.color) },
        markerEnd: edge.toEnd === 'none' ? undefined : { type: MarkerType.ArrowClosed }
      })),
    [data]
  )

  const change = useCallback(
    (id: string, fields: Partial<CanvasNode>) => {
      const index = data.nodes.findIndex((node) => node.id === id)
      if (index < 0) return
      data.nodes[index] = { ...data.nodes[index], ...fields }
      const card = data.nodes[index]
      setNodes((all) => all.map((node) => (node.id === id ? { ...node, data: { card } } : node)))
      file.edit(() => serializeCanvas(data))
    },
    [data, file, setNodes]
  )
  const actions = useMemo<Actions>(
    () => ({ setText: (id, text) => change(id, { text }), openFile }),
    [change, openFile]
  )
  useEffect(() => () => void file.flush(), [file])

  return (
    <ActionsContext value={actions}>
      <ReactFlow
        className="canvas"
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_, __, moved) => {
          for (const { id, position } of moved) change(id, { x: Math.round(position.x), y: Math.round(position.y) })
        }}
        connectionMode={ConnectionMode.Loose}
        onlyRenderVisibleElements
        deleteKeyCode={null}
        panOnScroll
        zoomOnDoubleClick={false}
        onMoveEnd={(_, viewport) => (file.memory.view = viewport)}
        minZoom={0.05}
        maxZoom={4}
        defaultViewport={place}
        fitView={!place}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </ActionsContext>
  )
}
