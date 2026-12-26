/** O que aparece no quadro: cartões, grupos e setas. */
import {
  BaseEdge,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
  Handle,
  type Node,
  type NodeProps,
  NodeResizer,
  Position,
  type ResizeParams,
  useViewportStore
} from '@xyflow/react'
import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Editor } from '../editor/Editor'
import { platform } from '../platform'
import { isImage, isNote, titleOf as fileTitle } from '../vault/names'
import type { Editable } from '../vault/open-file'
import { BACKGROUND_STYLES, backgroundStyleOf, type CanvasEdge, type CanvasNode, colorOf, groupColors, isAutoWidth, lookOf, paperOf, type Side, TEXT_FONTS, textStyleOf } from './json-canvas'
import { Note, ToolsContext } from '../ui/NoteCard'
import { renderMarkdown } from '../ui/render-markdown'

export type CardNode = Node<{ card: CanvasNode }>
export type CardEdge = Edge<{ edge: CanvasEdge }>

const SIDES: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left
}
/** Abaixo deste zoom o texto não é legível: o cartão mostra só o título. */
export const DETAIL_ZOOM = 0.3

type Size = Pick<CanvasNode, 'width' | 'height'>
/** O tamanho que o texto ocupa. A largura só conta quando ela acompanha o texto. */
export const textSize = (card: CanvasNode, element: HTMLElement): Partial<Size> => ({
  height: element.offsetHeight,
  // Um ponto a mais, porque a medida vem arredondada.
  ...(isAutoWidth(card) && { width: element.offsetWidth + 1 })
})

export interface Actions {
  /** Começa a editar um item, ou termina com null. */
  edit(id: string | null): void
  /** O nome de um grupo ou o texto de uma seta. */
  setLabel(id: string, label: string): void
  resize(id: string, box: ResizeParams, fields?: Partial<CanvasNode>): void
  /** Acerta o tamanho de um texto livre, sem criar um passo no histórico. */
  fit(id: string, size: Partial<Size>): void
  textOf(id: string, sizeOf?: () => Partial<Size>): Editable
  borrow(path: string): Promise<Editable>
  giveBack(path: string): void
  readNote(path: string): Promise<string>
  /** Avisa quando um arquivo muda no disco. Devolve como parar. */
  watch(path: string, listener: () => void): () => void
  openFile(path: string, newTab?: boolean): void
  /** Escolhe outro arquivo para um cartão. */
  replaceFile(id: string): void
  edgeMenu(event: React.MouseEvent, id: string): void
  fail(error: unknown): void
}
export const ActionsContext = createContext<Actions | null>(null)

/** O que muda enquanto se usa o quadro. */
export const LiveContext = createContext<{ editing: string | null; missing: ReadonlySet<string> }>({ editing: null, missing: new Set() })

const titleOf = (card: CanvasNode) =>
  card.type === 'file' ? fileTitle(card.file ?? '') : (card.text ?? card.url ?? '').split('\n')[0].replace(/^#+\s*/, '')

/** Muda cada vez que o arquivo muda no disco. */
function useVersion(path: string) {
  const { watch } = useContext(ActionsContext)!
  const [version, setVersion] = useState(0)
  useEffect(() => watch(path, () => setVersion((n) => n + 1)), [watch, path])
  return version
}

function NoteContent({ path }: { path: string }) {
  const { readNote } = useContext(ActionsContext)!
  const version = useVersion(path)
  const [text, setText] = useState<string | null>('')
  useEffect(() => {
    let active = true
    readNote(path).then(
      (text) => active && setText(text),
      () => active && setText(null)
    )
    return () => {
      active = false
    }
  }, [readNote, path, version])
  if (text === null) return <div className="card-body">Não foi possível ler este arquivo.</div>
  return <Note path={path} text={text} />
}

function CardEditor({ file }: { file: Editable }) {
  const tools = useContext(ToolsContext)!
  const { edit } = useContext(ActionsContext)!
  return (
    <div className="card-editor nodrag nowheel nopan">
      <Editor file={file} {...tools} onLeave={() => edit(null)} />
    </div>
  )
}

function TextEditor({ card }: { card: CanvasNode }) {
  const { textOf } = useContext(ActionsContext)!
  const box = useRef<HTMLDivElement>(null)
  const size = useRef<Partial<Size>>({})
  const latest = useRef(card)
  latest.current = card
  const measure = () => {
    const element = box.current?.closest<HTMLElement>('.card')
    return element ? textSize(latest.current, element) : size.current
  }
  const [file] = useState(() => textOf(card.id, lookOf(card) && measure))
  // Guarda o tamanho ao sair: a última gravação acontece quando o editor já não está na tela.
  useLayoutEffect(() => {
    const element = box.current!.closest<HTMLElement>('.card')!
    return () => void (size.current = textSize(latest.current, element))
  }, [])
  return (
    <div ref={box} className="text-editor">
      <CardEditor file={file} />
    </div>
  )
}

/** Edita o próprio arquivo da nota, se as configurações do canvas permitirem. */
function NoteEditor({ path }: { path: string }) {
  const { borrow, giveBack, edit, fail } = useContext(ActionsContext)!
  const version = useVersion(path)
  const [file, setFile] = useState<Editable | null>(null)
  useEffect(() => () => giveBack(path), [giveBack, path])
  useEffect(() => {
    let active = true
    borrow(path).then(
      (file) => active && setFile(file),
      (error) => {
        if (!active) return
        fail(error)
        edit(null)
      }
    )
    return () => {
      active = false
    }
  }, [borrow, fail, edit, path, version])
  return file && <CardEditor file={file} />
}

function TextContent({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text])
  return <div className="card-body" dangerouslySetInnerHTML={{ __html: html }} />
}

function Content({ card, editing, missing }: { card: CanvasNode; editing: boolean; missing: boolean }) {
  const { replaceFile } = useContext(ActionsContext)!
  const detailed = useViewportStore((state) => state.transform[2] >= DETAIL_ZOOM)
  if (missing) {
    return (
      <div className="card-missing">
        <p>Arquivo não encontrado</p>
        <small>{card.file}</small>
        <button className="nodrag" onClick={() => replaceFile(card.id)}>
          Escolher outro arquivo
        </button>
      </div>
    )
  }
  if (card.type === 'file' && isImage(card.file))
    return <img className="card-image" src={platform.assetUrl(card.file!)} alt={titleOf(card)} draggable={false} />
  if (!detailed && !editing && lookOf(card) !== 'free') return <div className="card-far">{titleOf(card)}</div>
  if (card.type === 'file') {
    if (isNote(card.file)) return editing ? <NoteEditor path={card.file!} /> : <NoteContent path={card.file!} />
    return (
      <div className="card-title card-file ellipsis" title="Dois cliques abrem o arquivo em outra aba">
        {titleOf(card)}
      </div>
    )
  }
  if (card.type === 'text') return editing ? <TextEditor card={card} /> : <TextContent text={card.text ?? ''} />
  return <div className="card-body">{card.url}</div>
}

interface FrameProps {
  id: string
  selected: boolean
  minWidth?: number
  minHeight?: number
  onResizeStart?(): void
  onResizeEnd?(box: ResizeParams): void
}

function Frame({ id, selected, minWidth = 100, minHeight = 60, onResizeStart, onResizeEnd }: FrameProps) {
  const { resize } = useContext(ActionsContext)!
  return (
    <>
      {selected && (
        <NodeResizer
          minWidth={minWidth}
          minHeight={minHeight}
          color="var(--accent)"
          onResizeStart={onResizeStart}
          onResizeEnd={(_, box) => (onResizeEnd ? onResizeEnd(box) : resize(id, box))}
        />
      )}
      {(Object.keys(SIDES) as Side[]).map((side) => (
        <Handle key={side} id={side} type="source" position={SIDES[side]} />
      ))}
    </>
  )
}

/** De longe não aparece: não daria para ler, e tomaria o clique do que está atrás. */
function NameAbove({ name }: { name: string }) {
  const detailed = useViewportStore((state) => state.transform[2] >= DETAIL_ZOOM)
  return (
    detailed && (
      <div className="card-name card-title ellipsis" title="Dois cliques abrem a nota em outra aba">
        {name}
      </div>
    )
  )
}

const letters = (card: CanvasNode) => {
  const { font, size, weight } = textStyleOf(card)
  return { fontFamily: TEXT_FONTS[font].css, fontSize: size, fontWeight: weight }
}

export const Card = memo(function Card({ id, selected, data: { card } }: NodeProps<CardNode>) {
  const live = useContext(LiveContext)
  const editing = live.editing === id
  const color = colorOf(card.color)
  const look = lookOf(card)
  const box = useRef<HTMLDivElement>(null)
  const { resize, fit } = useContext(ActionsContext)!
  const [resizing, setResizing] = useState(false)
  // Um texto livre tem sempre a altura do que está escrito. Um post-it nunca fica menor que ela.
  const resizeText = (size: ResizeParams) => {
    const height = box.current!.offsetHeight
    // Puxar a lateral fixa a largura, e o texto passa a quebrar linha nela.
    const wrap = isAutoWidth(card) && Math.abs(size.width - card.width) > 1
    if (look === 'free') resize(id, { ...size, y: card.y, height }, wrap ? { mynotion: { ...(card.mynotion as object), wrap: true } } : undefined)
    else resize(id, { ...size, height })
    setResizing(false)
  }
  // A caixa de um texto criado antes, ou mudado por fora, é acertada quando ele é escolhido.
  useLayoutEffect(() => {
    if (look !== 'free' || !selected || editing || resizing) return
    const size = textSize(card, box.current!)
    if (size.height !== card.height || (size.width ?? card.width) !== card.width) fit(id, size)
  }, [look, selected, editing, resizing, card, id, fit])
  const style = look === 'sticky' ? { background: paperOf(card.color), ...letters(card) } : look === 'free' ? { color, ...letters(card) } : color ? { borderColor: color, borderWidth: 2 } : undefined
  return (
    <>
      {isNote(card.file) && <NameAbove name={titleOf(card)} />}
      {/* A roda do mouse rola o texto de um cartão escolhido e move o quadro nos outros. */}
      <div ref={box} className={`card ${look ?? ''} ${isAutoWidth(card) && !resizing ? 'auto' : ''} ${selected && !editing && !look ? 'nowheel' : ''}`} style={style as React.CSSProperties}>
        <Content card={card} editing={editing} missing={card.type === 'file' && live.missing.has(card.file ?? '')} />
      </div>
      <Frame id={id} selected={!!selected && !editing} minWidth={look === 'free' ? 20 : 60} minHeight={look === 'free' ? 20 : 40} onResizeStart={() => setResizing(true)} onResizeEnd={look ? resizeText : (size) => { setResizing(false); resize(id, size) }} />
    </>
  )
})

/** Enter ou sair do campo grava. Esc desiste. */
function LabelInput({ id, value, label }: { id: string; value: string; label: string }) {
  const { edit, setLabel } = useContext(ActionsContext)!
  const box = useRef<HTMLInputElement>(null)
  const cancelled = useRef(false)
  // Grava ao sair da tela, seja como for: Enter, clique fora ou troca de aba.
  useLayoutEffect(() => {
    const input = box.current!
    input.focus()
    input.select()
    return () => {
      if (!cancelled.current) setLabel(id, input.value.trim())
    }
  }, [id, setLabel])
  return (
    <input
      ref={box}
      className="label-input nodrag nopan"
      aria-label={label}
      defaultValue={value}
      onBlur={() => edit(null)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        cancelled.current = event.key === 'Escape'
        if (event.key === 'Enter' || cancelled.current) edit(null)
      }}
    />
  )
}

export const Group = memo(function Group({ id, selected, data: { card } }: NodeProps<CardNode>) {
  const editing = useContext(LiveContext).editing === id
  return (
    <>
      <div className="group" style={groupColors(card.color)}>
        {typeof card.background === 'string' && isImage(card.background) && (
          <div className="group-image" style={{ background: `url("${platform.assetUrl(card.background)}") ${BACKGROUND_STYLES[backgroundStyleOf(card)].css}` }} />
        )}
        {editing ? <LabelInput id={id} value={card.label ?? ''} label="Nome do grupo" /> : card.label && <span>{card.label}</span>}
      </div>
      <Frame id={id} selected={!!selected} />
    </>
  )
})

export const Arrow = memo(function Arrow(props: EdgeProps<CardEdge>) {
  const { id, data, selected, markerStart, markerEnd } = props
  const { edit, edgeMenu } = useContext(ActionsContext)!
  const editing = useContext(LiveContext).editing === id
  const { label, color } = data!.edge
  const [path, x, y] = getBezierPath(props)
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerStart={markerStart}
        markerEnd={markerEnd}
        interactionWidth={24}
        style={{ stroke: colorOf(color), strokeWidth: selected ? 4 : 2 }}
      />
      {(editing || label) && (
        <EdgeLabelRenderer>
          <div
            className="edge-label nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
            onDoubleClick={() => edit(id)}
            onContextMenu={(event) => edgeMenu(event, id)}
          >
            {editing ? <LabelInput id={id} value={label ?? ''} label="Texto da seta" /> : label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
})
