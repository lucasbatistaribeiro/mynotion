/**
 * Tabelas editadas direto nas células. Cada linha é desenhada à parte, então só as visíveis são montadas.
 * A célula em uso vira um editor pequeno, com a mesma formatação do texto. O que se escreve vai na hora para a nota.
 */
import { completionStatus } from '@codemirror/autocomplete'
import { defaultKeymap, redo, undo } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { syntaxTree } from '@codemirror/language'
import { Annotation, type ChangeSpec, EditorState, type Extension, Prec, StateField } from '@codemirror/state'
import { drawSelection, EditorView, keymap, tooltips, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view'
import type { SyntaxNode, Tree } from '@lezer/common'
import { cleanUrl } from './links'
import type { PreviewOptions } from './live-preview'
import { type Cell, cellsOf, changeTable, fromCell, setCell, type TableChange, toCell } from './table-text'
import { wikiLink } from './wiki-link'

/** Numa célula só há texto corrido: nada de títulos, listas ou outros blocos. */
const inline = markdown({
  base: markdownLanguage,
  addKeymap: false,
  completeHTMLTags: false,
  extensions: [
    wikiLink,
    { remove: ['LinkReference', 'IndentedCode', 'FencedCode', 'Blockquote', 'HorizontalRule', 'BulletList', 'OrderedList', 'ATXHeading', 'HTMLBlock', 'SetextHeading', 'Table', 'TaskList'] }
  ]
})

/** Mudanças feitas pela própria tabela. */
const fromTable = Annotation.define<boolean>()

export interface TableOptions extends PreviewOptions {
  /** O que o editor de uma célula tem em comum com o da nota. */
  cell: Extension
}

export function tableAt(state: EditorState, pos: number, tree: Tree = syntaxTree(state)): SyntaxNode | null {
  for (const side of [1, -1] as const) {
    for (let node: SyntaxNode | null = tree.resolveInner(pos, side); node; node = node.parent) if (node.name === 'Table') return node
  }
  return null
}

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i
const TAGS: Record<string, string> = { StrongEmphasis: 'strong', Emphasis: 'em', Strikethrough: 's' }

/** O texto de uma célula fora de uso, formatado. */
function draw(into: HTMLElement, text: string, options: PreviewOptions) {
  const link = (parent: HTMLElement, target: string, missing: boolean) => {
    const dom = document.createElement('span')
    dom.className = missing ? 'lp-link lp-link-missing' : 'lp-link'
    dom.dataset.target = target
    parent.append(dom)
    return dom
  }
  const image = (parent: HTMLElement, target: string, label: string) => {
    const url = options.imageUrl(target)
    const dom = document.createElement(url ? 'img' : 'span')
    dom.className = url ? 'lp-image' : 'lp-missing'
    if (dom instanceof HTMLImageElement) Object.assign(dom, { src: url, alt: label })
    else dom.textContent = `Imagem não encontrada: ${label}`
    parent.append(dom)
  }
  const inside = (node: SyntaxNode, parent: HTMLElement, from = node.from, to = node.to) => {
    let pos = from
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.from < pos || child.to > to) continue
      parent.append(text.slice(pos, child.from))
      visit(child, parent)
      pos = child.to
    }
    parent.append(text.slice(pos, to))
  }
  const visit = (node: SyntaxNode, parent: HTMLElement) => {
    const { name, from, to } = node
    if (/^(EmphasisMark|StrikethroughMark|CodeMark)$/.test(name)) return
    if (name === 'Escape') return parent.append(text.slice(from + 1, to))
    if (name === 'WikiLink' || name === 'WikiEmbed') {
      const inner = text.slice(from + (name === 'WikiLink' ? 2 : 3), to - 2)
      const bar = inner.indexOf('|')
      const target = bar < 0 ? inner : inner.slice(0, bar)
      if (name === 'WikiEmbed' && IMAGE.test(target)) return image(parent, target, target)
      link(parent, target, !options.linkExists(target)).append(inner.slice(bar + 1) || target)
      return
    }
    if (name === 'Image') {
      const match = /^!\[([^\]]*)\]\(<?([^)>]+?)>?(?:\s+"[^"]*")?\)$/.exec(text.slice(from, to))
      if (match) return image(parent, match[2], match[1] || match[2])
    }
    if (name === 'Link') {
      const url = node.getChild('URL')
      const marks = node.getChildren('LinkMark')
      if (url && marks.length > 1) return inside(node, link(parent, cleanUrl(text.slice(url.from, url.to)), false), marks[0].to, marks[1].from)
    }
    const tag = TAGS[name] ?? (name === 'InlineCode' ? 'code' : null)
    if (!tag) return inside(node, parent)
    const dom = document.createElement(tag)
    if (tag === 'code') dom.className = 'lp-inline-code'
    parent.append(dom)
    inside(node, dom)
  }
  into.replaceChildren()
  inside(inline.language.parser.parse(text).topNode, into)
}

interface Active {
  column: number
  editor: EditorView
  /** Como a célula ficou na nota da última vez. */
  written: string
  box: HTMLElement
}
interface Row {
  view: EditorView
  widget: RowWidget
  active: Active | null
}
const rows = new WeakMap<HTMLElement, Row>()

export class RowWidget extends WidgetType {
  /** Os links e imagens que existem mudam o desenho. */
  private readonly found: string
  constructor(
    readonly cells: string[],
    readonly header: boolean,
    readonly last: boolean,
    readonly options: TableOptions
  ) {
    super()
    this.found = cells
      .flatMap((text) => [...text.matchAll(/(!?)\[\[([^\]|\\]+)/g)])
      .map(([, embed, target]) => (embed ? options.imageUrl(target) : options.linkExists(target)))
      .join()
  }
  private same(other: RowWidget) {
    return other.header === this.header && other.last === this.last && other.found === this.found && other.cells.length === this.cells.length
  }
  eq(other: RowWidget) {
    return this.same(other) && other.cells.join('\0') === this.cells.join('\0')
  }
  toDOM(view: EditorView) {
    const dom = document.createElement('span')
    dom.className = this.header ? 'lp-row lp-row-header' : 'lp-row'
    dom.setAttribute('role', 'row')
    const row: Row = { view, widget: this, active: null }
    rows.set(dom, row)
    this.cells.forEach((text, column) => {
      const cell = document.createElement('span')
      cell.className = 'lp-cell'
      cell.setAttribute('role', this.header ? 'columnheader' : 'cell')
      const box = document.createElement('span')
      box.className = 'lp-cell-text'
      draw(box, toCell(text), this.options)
      cell.append(box, tool('lp-cell-menu', 'Opções da linha e da coluna', DOTS, (event) => openMenu(dom, column, event)))
      cell.onmousedown = (event) => pressCell(dom, column, event)
      cell.oncontextmenu = (event) => {
        event.preventDefault()
        event.stopPropagation()
        openMenu(dom, column, event)
      }
      dom.append(cell)
    })
    dom.append(tool('lp-add-column', 'Adicionar coluna', PLUS, () => change(dom, 'column-right', this.cells.length - 1)))
    if (this.last) dom.append(tool('lp-add-row', 'Adicionar linha', PLUS, () => change(dom, 'row-below', 0)))
    return dom
  }
  updateDOM(dom: HTMLElement, _view: EditorView, from: RowWidget) {
    const row = rows.get(dom)
    if (!row || !this.same(from)) return false
    const changed = this.cells.flatMap((text, column) => (text === from.cells[column] ? [] : [column]))
    // Com uma célula em uso, esta linha só pode continuar sendo ela mesma.
    if (row.active && changed.some((column) => column !== row.active!.column)) return false
    for (const column of changed) {
      const text = this.cells[column]
      if (row.active?.column !== column) draw(boxOf(dom, column), toCell(text), this.options)
      else if (text !== row.active.written) {
        // Desfazer, por exemplo.
        row.active.written = text
        const { editor } = row.active
        editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: toCell(text) }, selection: { anchor: toCell(text).length }, annotations: fromTable.of(true) })
      }
    }
    row.widget = this
    return true
  }
  destroy(dom: HTMLElement) {
    const active = rows.get(dom)?.active
    if (active) active.editor.destroy()
  }
  ignoreEvent() {
    return true
  }
}

const DOTS = '<path d="M8 3.5v.01M8 8v.01M8 12.5v.01" stroke-width="2"/>'
const PLUS = '<path d="M8 3.5v9M3.5 8h9" stroke-width="1.4"/>'
function tool(name: string, label: string, drawing: string, run: (event: MouseEvent) => void) {
  const dom = document.createElement('button')
  Object.assign(dom, { className: name, type: 'button', tabIndex: -1, title: label })
  dom.setAttribute('aria-label', label)
  dom.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true">${drawing}</svg>`
  // Sem isto, o clique tiraria o foco da célula.
  dom.onmousedown = (event) => {
    event.preventDefault()
    event.stopPropagation()
  }
  dom.onclick = run
  return dom
}

const boxOf = (row: HTMLElement, column: number) => row.querySelectorAll<HTMLElement>(':scope > .lp-cell > .lp-cell-text')[column]
const lineOf = ({ view }: Row, dom: HTMLElement) => view.state.doc.lineAt(view.posAtDOM(dom))

function pressCell(dom: HTMLElement, column: number, event: MouseEvent) {
  const row = rows.get(dom)!
  if (row.active?.column === column || event.button > 1) return
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-target]')?.dataset.target
  event.preventDefault()
  event.stopPropagation()
  if (target) return row.widget.options.openLink(target, event.ctrlKey || event.button === 1)
  if (event.button) return
  const editor = edit(dom, column)
  const at = editor.posAtCoords({ x: event.clientX, y: event.clientY }, false)
  editor.dispatch({ selection: { anchor: at } })
  // O mesmo clique continua na célula, para escolher um trecho arrastando.
  editor.contentDOM.dispatchEvent(new MouseEvent('mousedown', event))
}

/** Troca o texto da célula por um editor. */
function edit(dom: HTMLElement, column: number): EditorView {
  const row = rows.get(dom)!
  if (row.active?.column === column) {
    row.active.editor.focus()
    return row.active.editor
  }
  close(dom)
  const { view } = row
  const box = boxOf(dom, column)
  box.replaceChildren()
  const written = row.widget.cells[column]
  const editor = new EditorView({
    parent: box,
    state: EditorState.create({
      doc: toCell(written),
      extensions: [
        row.widget.options.cell,
        Prec.highest(cellKeys(dom, column)),
        keymap.of(defaultKeymap),
        inline,
        drawSelection(),
        EditorView.lineWrapping,
        tooltips({ parent: document.body }),
        EditorView.contentAttributes.of({ spellcheck: 'true', 'aria-label': 'Célula da tabela' }),
        EditorView.domEventHandlers({ blur: () => void setTimeout(() => leftFor(dom, editor)) }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(fromTable))) write(dom, editor)
        })
      ]
    })
  })
  row.active = { column, editor, written, box }
  const line = lineOf(row, dom)
  // Para desfazer e voltar à nota no lugar certo.
  if (view.state.selection.main.head !== line.from || !view.state.selection.main.empty) view.dispatch({ selection: { anchor: line.from }, annotations: fromTable.of(true) })
  editor.focus()
  return editor
}

function write(dom: HTMLElement, editor: EditorView) {
  const row = rows.get(dom)
  const active = row?.active
  if (!row || active?.editor !== editor) return
  const text = fromCell(editor.state.doc.toString())
  if (text === active.written) return
  const line = lineOf(row, dom)
  // A nota mudou por fora: melhor não escrever do que escrever no lugar errado.
  if ((cellsOf(line.text)[active.column]?.text ?? '') !== active.written) return close(dom)
  active.written = text
  const { from, to, insert } = setCell(line.text, active.column, text)
  row.view.dispatch({ changes: { from: line.from + from, to: line.from + to, insert }, annotations: fromTable.of(true), userEvent: 'input.type.cell' })
  // Redesenhar a linha pode ter tirado o foco.
  if (dom.isConnected && !editor.hasFocus) editor.focus()
}

function close(dom: HTMLElement) {
  const row = rows.get(dom)
  if (!row?.active) return
  const { editor, box, column } = row.active
  row.active = null
  editor.destroy()
  draw(box, toCell(row.widget.cells[column]), row.widget.options)
}

/** O foco saiu da célula? Nas janelinhas de link e formatação, e em outro programa, ela continua aberta. */
function leftFor(dom: HTMLElement, editor: EditorView) {
  if (rows.get(dom)?.active?.editor !== editor || !document.hasFocus()) return
  const now = document.activeElement
  if (dom.isConnected && (editor.dom.contains(now) || now?.closest('.cm-tooltip, .table-menu'))) return
  if (now?.closest('.link-form')) return
  close(dom)
}

/** O desenho de uma linha da nota. */
const rowAt = (view: EditorView, from: number) =>
  [...view.contentDOM.querySelectorAll<HTMLElement>('.lp-row')].find((dom) => rows.get(dom)?.view === view && view.posAtDOM(dom) === from)

type Place = 'start' | 'end' | number
/** Abre uma célula, mesmo que a linha dela ainda não esteja na tela. */
function open(view: EditorView, number: number, column: number, place: Place, tries = 5) {
  if (number < 1 || number > view.state.doc.lines) return
  const { from } = view.state.doc.line(number)
  const dom = rowAt(view, from)
  if (!dom) {
    if (tries === 5) view.dispatch({ effects: EditorView.scrollIntoView(from, { y: 'nearest' }) })
    if (tries) setTimeout(() => view.dom.isConnected && open(view, number, column, place, tries - 1), 20)
    return
  }
  const editor = edit(dom, Math.min(column, rows.get(dom)!.widget.cells.length - 1))
  const { length } = editor.state.doc
  editor.dispatch({ selection: { anchor: place === 'start' ? 0 : place === 'end' ? length : Math.min(place, length) } })
  dom.scrollIntoView({ block: 'nearest' })
}

/** Primeira e última linha da tabela, e a linha dada, contando o cabeçalho como 0 e pulando os traços. */
function where(view: EditorView, dom: HTMLElement) {
  const line = lineOf(rows.get(dom)!, dom)
  const table = tableAt(view.state, line.from + line.text.length)
  const { doc } = view.state
  const first = table ? doc.lineAt(table.from).number : line.number
  const last = table ? doc.lineAt(table.to).number : line.number
  return { first, last, row: line.number === first ? 0 : line.number - first - 1, count: last - first }
}
const numberOf = (first: number, row: number) => (row ? first + row + 1 : first)

/** Volta para o texto acima ou abaixo da tabela, criando uma linha se não houver. */
function leave(view: EditorView, { first, last }: { first: number; last: number }, below: boolean) {
  const { doc } = view.state
  if (below) {
    const { to } = doc.line(last)
    if (last === doc.lines) view.dispatch({ changes: { from: to, insert: '\n' }, selection: { anchor: to + 1 }, annotations: fromTable.of(true), userEvent: 'input' })
    else view.dispatch({ selection: { anchor: to + 1 }, scrollIntoView: true })
  } else {
    const { from } = doc.line(first)
    if (first === 1 || /^---\s*$/.test(doc.line(first - 1).text)) view.dispatch({ changes: { from, insert: '\n' }, selection: { anchor: from }, annotations: fromTable.of(true), userEvent: 'input' })
    else view.dispatch({ selection: { anchor: from - 1 }, scrollIntoView: true })
  }
  view.focus()
}

function cellKeys(dom: HTMLElement, column: number): Extension {
  const { view } = rows.get(dom)!
  const suggesting = (editor: EditorView) => completionStatus(editor.state) === 'active'
  const sideways = (step: 1 | -1, grow: boolean) => {
    const at = where(view, dom)
    const width = rows.get(dom)!.widget.cells.length
    let [row, next] = [at.row, column + step]
    if (next < 0 || next >= width) {
      row += step
      next = step > 0 ? 0 : Infinity
    }
    if (row < 0) leave(view, at, false)
    else if (row >= at.count) {
      if (grow) change(dom, 'row-below', 0)
      else leave(view, at, true)
    } else open(view, numberOf(at.first, row), next, grow || step < 0 ? 'end' : 'start')
    return true
  }
  const vertical = (step: 1 | -1, place: Place = 'end') => {
    const at = where(view, dom)
    const row = at.row + step
    if (row < 0 || row >= at.count) leave(view, at, step > 0)
    else open(view, numberOf(at.first, row), column, place)
    return true
  }
  /** Está na primeira ou na última linha da célula? */
  const edge = (editor: EditorView, end: boolean) => {
    const { main } = editor.state.selection
    const [here, limit] = [editor.coordsAtPos(main.head), editor.coordsAtPos(end ? editor.state.doc.length : 0)]
    return main.empty && (!here || !limit || Math.abs(here.top - limit.top) < 4)
  }
  return keymap.of([
    { key: 'Tab', run: (editor) => !suggesting(editor) && sideways(1, true), shift: () => sideways(-1, true) },
    { key: 'Enter', run: (editor) => !suggesting(editor) && (where(view, dom).row + 1 < where(view, dom).count ? vertical(1) : change(dom, 'row-below', column)) },
    { key: 'Shift-Enter', run: (editor) => (editor.dispatch(editor.state.replaceSelection('\n'), { userEvent: 'input' }), true) },
    { key: 'Escape', run: (editor) => !suggesting(editor) && (leave(view, where(view, dom), true), true) },
    { key: 'ArrowUp', run: (editor) => !suggesting(editor) && edge(editor, false) && vertical(-1) },
    { key: 'ArrowDown', run: (editor) => !suggesting(editor) && edge(editor, true) && vertical(1) },
    { key: 'ArrowLeft', run: ({ state }) => state.selection.main.empty && state.selection.main.head === 0 && sideways(-1, false) },
    { key: 'ArrowRight', run: ({ state }) => state.selection.main.empty && state.selection.main.head === state.doc.length && sideways(1, false) },
    { key: 'Mod-z', run: () => (undo(view), true), shift: () => (redo(view), true) },
    { key: 'Mod-y', run: () => (redo(view), true) }
  ])
}

/** Muda a tabela inteira e continua na célula que ficou no lugar. */
function change(dom: HTMLElement, what: TableChange | 'delete', column: number) {
  const { view } = rows.get(dom)!
  const at = where(view, dom)
  const { doc } = view.state
  const [from, to] = [doc.line(at.first).from, doc.line(at.last).to]
  const result = what === 'delete' ? null : changeTable(doc.sliceString(from, to).split('\n'), what, at.row, column)
  close(dom)
  if (!result) {
    view.dispatch({ changes: { from, to }, selection: { anchor: from }, annotations: fromTable.of(true), userEvent: 'delete' })
    view.focus()
    return true
  }
  view.dispatch({ changes: { from, to, insert: result.lines.join('\n') }, selection: { anchor: from }, annotations: fromTable.of(true), userEvent: 'input' })
  open(view, numberOf(at.first, result.row), result.column, 'end')
  return true
}

function openMenu(dom: HTMLElement, column: number, event: MouseEvent) {
  document.querySelector('.table-menu')?.remove()
  const { view, widget } = rows.get(dom)!
  const { row, count } = where(view, dom)
  const menu = document.createElement('div')
  menu.className = 'menu table-menu'
  menu.setAttribute('role', 'menu')
  const shut = () => {
    menu.remove()
    document.removeEventListener('mousedown', outside, true)
    document.removeEventListener('keydown', escape, true)
    view.scrollDOM.removeEventListener('scroll', shut)
  }
  const outside = (event: MouseEvent) => !menu.contains(event.target as Node) && shut()
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    shut()
  }
  const add = (label: string, what: TableChange | 'delete', enabled = true) => {
    if (!enabled) return
    const button = document.createElement('button')
    Object.assign(button, { type: 'button', textContent: label })
    button.setAttribute('role', 'menuitem')
    button.onmousedown = (event) => event.preventDefault()
    button.onclick = () => {
      shut()
      if (dom.isConnected) change(dom, what, column)
    }
    menu.append(button)
  }
  const line = () => menu.append(document.createElement('hr'))
  add('Inserir linha acima', 'row-above')
  add('Inserir linha abaixo', 'row-below')
  add('Mover linha para cima', 'row-up', row > 0)
  add('Mover linha para baixo', 'row-down', row < count - 1)
  add('Apagar linha', 'row-delete')
  line()
  add('Inserir coluna à esquerda', 'column-left')
  add('Inserir coluna à direita', 'column-right')
  add('Mover coluna para a esquerda', 'column-back', column > 0)
  add('Mover coluna para a direita', 'column-on', column < widget.cells.length - 1)
  add('Apagar coluna', 'column-delete')
  line()
  add('Apagar tabela', 'delete')
  document.body.append(menu)
  const { offsetWidth, offsetHeight } = menu
  Object.assign(menu.style, {
    left: `${Math.max(8, Math.min(event.clientX, innerWidth - offsetWidth - 8))}px`,
    top: `${Math.max(8, Math.min(event.clientY, innerHeight - offsetHeight - 8))}px`
  })
  document.addEventListener('mousedown', outside, true)
  document.addEventListener('keydown', escape, true)
  view.scrollDOM.addEventListener('scroll', shut)
}

/** Uma tabela escrita à mão continua como texto até o cursor sair dela. */
export const typingTable = StateField.define<boolean>({
  create: () => false,
  update(old, tr) {
    if (!tr.docChanged && !tr.selection) return old
    if (tr.isUserEvent('select') || tr.annotation(fromTable)) return false
    const { head } = tr.state.selection.main
    if (!tableAt(tr.state, head)) return false
    return old || (tr.docChanged && tr.isUserEvent('input.type') && !tableAt(tr.startState, tr.startState.selection.main.head))
  }
})

/** Um texto encostado numa tabela faria parte dela. Sempre fica uma linha vazia no meio. */
const apart = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(fromTable) || tr.startState.field(typingTable) || !['input', 'delete', 'move'].some((event) => tr.isUserEvent(event))) return tr
  const old = tr.startState.doc
  const tables = new Map<number, SyntaxNode>()
  tr.changes.iterChangedRanges((from, to) => {
    syntaxTree(tr.startState).iterate({
      from: Math.max(0, from - 1),
      to: Math.min(old.length, to + 1),
      enter({ name, node }) {
        if (name === 'Table' && node.parent?.name === 'Document') tables.set(node.from, node)
        return name === 'Document'
      }
    })
  })
  const doc = tr.newDoc
  const changes: ChangeSpec[] = []
  for (const table of tables.values()) {
    const [from, to] = [tr.changes.mapPos(table.from, 1), tr.changes.mapPos(table.to, -1)]
    if (doc.sliceString(from, to) !== old.sliceString(table.from, table.to)) continue
    const [first, last] = [doc.lineAt(from), doc.lineAt(to)]
    const beside = (text: typeof doc, number: number) => (number < 1 || number > text.lines ? '' : text.line(number).text)
    if (first.from !== from) changes.push({ from, insert: '\n\n' })
    else {
      const above = beside(doc, first.number - 1)
      if (above.trim() && above !== beside(old, old.lineAt(table.from).number - 1)) changes.push({ from, insert: '\n' })
    }
    if (last.to !== to) changes.push({ from: to, insert: '\n\n' })
    else {
      const below = beside(doc, last.number + 1)
      // Começando com uma barra, é mais uma linha da tabela.
      if (below.trim() && !below.startsWith('|') && below !== beside(old, old.lineAt(table.to).number + 1)) changes.push({ from: to, insert: '\n' })
    }
  }
  return changes.length ? [tr, { changes, sequential: true }] : tr
})

/** Quando o cursor da nota entra numa tabela, por qualquer caminho, ele passa para a célula. */
const enter = ViewPlugin.fromClass(
  class {
    private previous = -1
    update(update: ViewUpdate) {
      const { view } = update
      if (!update.docChanged && !update.selectionSet && !update.focusChanged) return
      const { main } = update.state.selection
      const before = update.startState.selection.main.head
      if (update.selectionSet) this.previous = before
      if (!view.hasFocus || !main.empty || update.state.field(typingTable) || !tableAt(update.state, main.head)) return
      // Logo depois desta mudança, antes da próxima tecla.
      queueMicrotask(() => {
        const { state } = view
        const { head, empty } = state.selection.main
        const table = view.dom.isConnected && view.hasFocus && empty && !state.field(typingTable) ? tableAt(state, head) : null
        if (!table) return
        const line = state.doc.lineAt(head)
        const first = state.doc.lineAt(table.from).number
        // Os traços não são uma linha que se vê.
        if (line.number === first + 1) return open(view, this.previous > head && first + 2 <= state.doc.lineAt(table.to).number ? first + 2 : first, 0, 'start')
        const cells = cellsOf(line.text)
        const at = head - line.from
        const column = cells.findIndex(({ to }) => at <= to)
        if (column < 0) return open(view, line.number, cells.length - 1, 'end')
        const cell = cells[column]
        const start = cell.from + Math.max(0, line.text.slice(cell.from, cell.to).search(/\S/))
        open(view, line.number, column, Math.max(0, at - start))
      })
    }
  }
)

export const tables: Extension = [typingTable, apart, enter]
export type { Cell }
