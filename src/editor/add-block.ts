/** Ao lado da linha, o + abre a lista do menu / numa linha nova, e a alça arrasta o bloco. E a dica na linha vazia. */
import { completionStatus, startCompletion } from '@codemirror/autocomplete'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorState, Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { draggedBlock, startDrag } from './drag-block'
import { frontmatterEnd } from './live-preview'
import { blockOf } from './move-block'

const blank = (text: string) => !text.trim()

/** Do começo ao fim do que não pode ser cortado: uma tabela, um código, uma citação, um item com os filhos. Num parágrafo, só a linha. */
function blockAt(state: EditorState, pos: number): { from: number; to: number } {
  const line = state.doc.lineAt(pos)
  const start = line.from + line.text.search(/\S/)
  const tree = ensureSyntaxTree(state, line.to, 50) ?? syntaxTree(state)
  for (let node = tree.resolveInner(start, 1); node.parent; node = node.parent) {
    if (node.name !== 'ListItem' && node.parent.parent) continue
    if (node.name === 'Paragraph') break
    return { from: state.doc.lineAt(node.from).from, to: state.doc.lineAt(node.to).to }
  }
  return line
}

/** Abre espaço para um bloco, com uma linha vazia de cada lado, e escreve a / que chama a lista. */
function newBlock(state: EditorState, pos: number, above: boolean): { from: number; to: number; insert: string; slash: number } {
  const { doc } = state
  const line = doc.lineAt(pos)
  if (blank(line.text)) return { from: line.from, to: line.to, insert: '/', slash: line.from }
  const block = blockAt(state, pos)
  if (above) {
    const { number } = doc.lineAt(block.from)
    const before = number > 1 && block.from - 1 > frontmatterEnd(state) && !blank(doc.line(number - 1).text) ? '\n' : ''
    return { from: block.from, to: block.from, insert: `${before}/\n\n`, slash: block.from + before.length }
  }
  const { number } = doc.lineAt(block.to)
  const next = number < doc.lines ? doc.line(number + 1) : null
  // A linha vazia do fim da nota já serve de espaço.
  if (next && blank(next.text) && next.number === doc.lines) return { from: next.to, to: next.to, insert: '\n/', slash: next.to + 1 }
  return { from: block.to, to: block.to, insert: next && !blank(next.text) ? '\n\n/\n' : '\n\n/', slash: block.to + 2 }
}

/** O desenho tem 16 px de altura. */
const tool = (name: string, label: string, title: string, drawing: string) => {
  const dom = document.createElement('button')
  Object.assign(dom, { className: `${name} icon`, type: 'button', tabIndex: -1, title })
  dom.setAttribute('aria-label', label)
  dom.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${drawing}</svg>`
  return dom
}

const button = ViewPlugin.fromClass(
  class {
    readonly dom = document.createElement('div')
    private readonly grip = tool(
      'drag-block',
      'Arrastar bloco',
      'Arraste para mudar de lugar\nClique para selecionar',
      [3, 9, 15].map((y) => `<circle cx="6" cy="${y}" r="1.6"/><circle cx="12" cy="${y}" r="1.6"/>`).join('')
    )
    private cancelDrag: (() => void) | null = null
    /** Onde o mouse está. Fora do texto, vale a linha do cursor. */
    private mouse: { y: number; above: boolean } | null = null
    private line = -1
    /** Enquanto se escreve, o botão some: medir a tela a cada tecla custaria tempo. */
    private writing = false
    /** A / escrita pelo botão, enquanto a lista não é respondida. */
    private slash = -1
    private opened = false
    private readonly measure = { key: this, read: () => this.place(), write: (at: { top: number; left: number } | null) => this.show(at) }

    constructor(readonly view: EditorView) {
      this.dom.className = 'block-tools'
      const plus = tool('add-block', 'Adicionar bloco', 'Clique para adicionar abaixo\nAlt e clique para adicionar acima', '<path d="M9 1v16M1 9h16"/>')
      this.dom.append(plus, this.grip)
      // Sem isto, o clique tiraria o foco do texto.
      this.dom.onmousedown = (event) => event.preventDefault()
      plus.onclick = (event) => this.add(event.altKey)
      this.grip.onpointerdown = (event) => this.drag(event)
      this.show(null)
      view.scrollDOM.append(this.dom)
      view.scrollDOM.addEventListener('mousemove', this.move)
      view.scrollDOM.addEventListener('mouseleave', this.leave)
      view.scrollDOM.addEventListener('scroll', this.scroll)
      view.requestMeasure(this.measure)
    }
    private move = (event: MouseEvent) => {
      // Sobre o próprio botão, ele fica onde está.
      if (this.dom.contains(event.target as Node)) return
      this.mouse = { y: event.clientY, above: !!(event.target as HTMLElement).closest('.page-head') }
      this.writing = false
      this.view.requestMeasure(this.measure)
    }
    private leave = () => {
      this.mouse = null
      this.view.requestMeasure(this.measure)
    }
    private scroll = () => {
      if (!this.writing) this.view.requestMeasure(this.measure)
    }

    update(update: ViewUpdate) {
      // A nota mudou por fora no meio do arrasto: as linhas já não são as mesmas.
      if (update.docChanged) this.cancelDrag?.()
      if (update.docChanged && this.slash >= 0) this.slash = update.changes.mapPos(this.slash, -1)
      if (update.docChanged) {
        this.writing = true
        this.show(null)
      } else {
        if (update.selectionSet || update.focusChanged) this.writing = false
        if (!this.writing && (update.selectionSet || update.geometryChanged || update.focusChanged)) this.view.requestMeasure(this.measure)
      }
      if (this.slash < 0) return
      if (completionStatus(update.state) === 'active') this.opened = true
      else if (this.opened && completionStatus(update.state) === null) {
        const { slash } = this
        this.slash = -1
        // Desistiu da lista: a / não fica na nota.
        setTimeout(() => {
          const { doc } = this.view.state
          if (!this.view.dom.isConnected || slash > doc.length) return
          const line = doc.lineAt(slash)
          if (line.from === slash && line.text === '/') this.view.dispatch({ changes: { from: slash, to: slash + 1 }, userEvent: 'delete' })
        })
      }
    }

    private place() {
      const { view } = this
      const { state } = view
      this.line = -1
      if (this.writing || this.cancelDrag) return null
      let pos: number
      if (this.mouse) {
        const height = this.mouse.y - view.documentTop
        if (this.mouse.above || height < 0 || height > view.contentHeight) return null
        pos = view.lineBlockAtHeight(height).from
      } else if (view.hasFocus) pos = state.selection.main.head
      else return null
      const line = state.doc.lineAt(pos)
      const front = frontmatterEnd(state)
      if (front && line.from <= front) return null
      const at = view.coordsAtPos(line.from, 1)
      if (!at) return null
      this.line = line.from
      // Uma linha vazia não tem o que arrastar.
      this.grip.style.visibility = blockOf(state, line.number) ? '' : 'hidden'
      const scroller = view.scrollDOM.getBoundingClientRect()
      const content = view.contentDOM
      return {
        top: (at.top + at.bottom) / 2 - scroller.top + view.scrollDOM.scrollTop,
        left: content.getBoundingClientRect().left + parseFloat(getComputedStyle(content).paddingLeft) - scroller.left
      }
    }
    private show(at: { top: number; left: number } | null) {
      this.dom.hidden = !at
      if (at) Object.assign(this.dom.style, { top: `${at.top}px`, left: `${at.left}px` })
    }

    private drag(event: PointerEvent) {
      const { view } = this
      if (event.button !== 0 || this.cancelDrag || this.line < 0 || this.line > view.state.doc.length) return
      const block = draggedBlock(view, view.state.doc.lineAt(this.line).number)
      if (!block) return
      this.cancelDrag = startDrag(view, event, this.grip, block, () => {
        this.cancelDrag = null
        this.mouse = null
        view.requestMeasure(this.measure)
      })
    }

    private add(above: boolean) {
      const { view } = this
      if (this.line < 0 || this.line > view.state.doc.length) return
      const { slash, ...changes } = newBlock(view.state, this.line, above)
      this.slash = -1
      view.dispatch({ changes, selection: { anchor: slash + 1 }, scrollIntoView: true, userEvent: 'input' })
      // Ao lado de uma tabela entra mais uma linha, então vale onde o cursor ficou.
      this.slash = view.state.selection.main.head - 1
      this.opened = false
      view.focus()
      startCompletion(view)
    }

    destroy() {
      this.cancelDrag?.()
      this.dom.remove()
      this.view.scrollDOM.removeEventListener('mousemove', this.move)
      this.view.scrollDOM.removeEventListener('mouseleave', this.leave)
      this.view.scrollDOM.removeEventListener('scroll', this.scroll)
    }
  }
)

const hint = Decoration.line({ attributes: { 'data-hint': 'Pressione / para inserir blocos' } })
/** Vem do CSS, então nunca entra no texto da nota. */
const emptyLine = EditorView.decorations.of((view) => {
  const { main } = view.state.selection
  const line = view.state.doc.lineAt(main.head)
  if (!main.empty || line.length || line.from < frontmatterEnd(view.state)) return Decoration.none
  for (let node = syntaxTree(view.state).resolveInner(line.from, -1); node.parent; node = node.parent) if (/Code/.test(node.name)) return Decoration.none
  return Decoration.set(hint.range(line.from))
})

export const addBlock: Extension = [button, emptyLine]
