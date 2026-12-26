/** Arrastar um bloco pela alça: a sombra segue o mouse, e uma linha mostra onde ele vai ficar. */
import { BlockType, type EditorView } from '@codemirror/view'
import { type Block, blockOf, blocksBetween, gapAt, moveBlock, slotOf } from './move-block'

/** Menos que isto é um clique. */
const SLACK = 4
/** Perto da borda, a nota rola sozinha. */
const EDGE = 48
const GHOST_LINES = 12

/** O bloco da linha ou, se ela faz parte da seleção, todos os selecionados. */
export function draggedBlock(view: EditorView, number: number): Block | null {
  const { state } = view
  const own = blockOf(state, number)
  const { main } = state.selection
  if (!own || main.empty) return own
  const [from, to] = [state.doc.lineAt(main.from).number, state.doc.lineAt(main.to)]
  // Uma seleção que acaba no começo da linha seguinte não a inclui.
  const last = main.to === to.from ? to.number - 1 : to.number
  return number >= from && number <= last ? blocksBetween(state, from, last) : own
}

function ghostOf(view: EditorView, block: Block): HTMLElement {
  const ghost = document.createElement('div')
  ghost.className = 'drag-ghost'
  const { font } = getComputedStyle(view.contentDOM)
  Object.assign(ghost.style, { font, width: `${view.contentDOM.querySelector('.cm-line')?.clientWidth ?? 400}px` })
  const seen = new Set<Element>()
  for (let n = block.first; n <= Math.min(block.last, block.first + GHOST_LINES - 1); n++) {
    const { node } = view.domAtPos(view.state.doc.line(n).from)
    const line = (node instanceof Element ? node : node.parentElement)?.closest('.cm-line')
    if (!line || seen.has(line)) continue
    seen.add(line)
    ghost.append(line.cloneNode(true))
  }
  return ghost
}

/** Só a linha, sem o título da página, que fica preso na primeira. */
function textBlock(view: EditorView, pos: number) {
  const block = view.lineBlockAt(pos)
  return Array.isArray(block.type) ? (block.type.find(({ type }) => type === BlockType.Text) ?? block) : block
}

/** Devolve como cancelar. */
export function startDrag(view: EditorView, down: PointerEvent, grip: HTMLElement, block: Block, onEnd: () => void): () => void {
  const { state, scrollDOM: scroller } = view
  const mark = document.createElement('div')
  mark.className = 'drop-line'
  let ghost: HTMLElement | null = null
  let [x, y] = [down.clientX, down.clientY]
  let target: { after: number; indent: string } | null = null
  let frame = 0

  /** Acha o espaço mais perto do mouse e o desenha. */
  const aim = () => {
    target = null
    const box = scroller.getBoundingClientRect()
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
      const { doc } = state
      const height = Math.max(0, Math.min(view.contentHeight - 1, y - view.documentTop))
      const number = doc.lineAt(view.lineBlockAtHeight(height).from).number
      const slot = slotOf(state, number, block.item)
      const top = textBlock(view, doc.line(slot.first).from).top
      const bottom = textBlock(view, doc.line(slot.last).from).bottom
      const below = height > (top + bottom) / 2
      const { after, indents } = gapAt(state, block, below ? slot.last : slot.first - 1)
      // Como no Notion, levar o mouse para a direita põe o item dentro do de cima.
      const content = view.contentDOM.getBoundingClientRect()
      const padding = parseFloat(getComputedStyle(view.contentDOM).paddingLeft)
      const lefts = indents.map(({ pos }) => (pos < 0 ? null : view.coordsAtPos(pos, 1)?.left) ?? content.left + padding)
      let level = 0
      lefts.forEach((left, i) => left <= x && (level = i))
      const indent = indents[level].text
      if (moveBlock(state, block, { after, indent })) target = { after, indent }
      const left = Math.max(lefts[level], content.left + padding)
      Object.assign(mark.style, {
        top: `${view.documentTop + (below ? bottom : top) - box.top + scroller.scrollTop}px`,
        left: `${left - box.left}px`,
        width: `${content.right - padding - left}px`
      })
    }
    mark.hidden = !target
  }
  const follow = () => {
    ghost!.style.transform = `translate(${x + 12}px, ${y - 12}px)`
    aim()
  }
  const roll = () => {
    const { top, bottom } = scroller.getBoundingClientRect()
    const speed = y < top + EDGE ? y - top - EDGE : y > bottom - EDGE ? y - bottom + EDGE : 0
    if (speed) {
      const before = scroller.scrollTop
      scroller.scrollTop += Math.max(-24, Math.min(24, speed / 3))
      if (scroller.scrollTop !== before) aim()
    }
    frame = requestAnimationFrame(roll)
  }
  const move = (event: PointerEvent) => {
    ;[x, y] = [event.clientX, event.clientY]
    if (!ghost) {
      if (Math.hypot(x - down.clientX, y - down.clientY) < SLACK) return
      ghost = ghostOf(view, block)
      view.dom.append(ghost)
      scroller.append(mark)
      frame = requestAnimationFrame(roll)
    }
    follow()
  }
  const end = () => {
    cancelAnimationFrame(frame)
    ghost?.remove()
    mark.remove()
    grip.removeEventListener('pointermove', move)
    grip.removeEventListener('pointerup', up)
    grip.removeEventListener('pointercancel', end)
    window.removeEventListener('keydown', escape, true)
    onEnd()
  }
  const up = () => {
    const [dragged, to] = [!!ghost, target]
    end()
    const { doc } = state
    if (!dragged) view.dispatch({ selection: { anchor: doc.line(block.first).from, head: doc.line(block.last).to }, userEvent: 'select' })
    else if (to) {
      const moved = moveBlock(state, block, to)!
      view.dispatch({ changes: moved.changes, selection: { anchor: moved.to }, scrollIntoView: true, userEvent: 'move.drop' })
    }
    view.focus()
  }
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    end()
  }
  grip.setPointerCapture(down.pointerId)
  grip.addEventListener('pointermove', move)
  grip.addEventListener('pointerup', up)
  grip.addEventListener('pointercancel', end)
  window.addEventListener('keydown', escape, true)
  return end
}
