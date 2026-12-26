import { syntaxTree } from '@codemirror/language'
import { type EditorState, type Range, StateEffect } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view'
import type { SyntaxNodeRef } from '@lezer/common'
import { cleanUrl } from './links'

/** Refaz a formatação quando os arquivos do cofre mudam: um link ou uma imagem pode ter passado a existir. */
export const refresh = StateEffect.define<null>()

export interface PreviewOptions {
  /** Endereço de uma imagem do cofre, ou null se ela não existir. */
  imageUrl(target: string): string | null
  linkExists(target: string): boolean
  openLink(target: string, newTab: boolean): void
}

class ImageWidget extends WidgetType {
  constructor(
    readonly url: string | null,
    readonly label: string
  ) {
    super()
  }
  eq(other: ImageWidget) {
    return other.url === this.url && other.label === this.label
  }
  toDOM(view: EditorView) {
    if (!this.url) {
      const missing = document.createElement('span')
      missing.className = 'lp-missing'
      missing.textContent = `Imagem não encontrada: ${this.label}`
      return missing
    }
    const image = document.createElement('img')
    image.className = 'lp-image'
    image.alt = this.label
    image.src = this.url
    image.onload = () => view.requestMeasure()
    return image
  }
}

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super()
  }
  eq(other: CheckboxWidget) {
    return other.checked === this.checked
  }
  toDOM(view: EditorView) {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.className = 'lp-checkbox'
    box.checked = this.checked
    box.onmousedown = (event) => {
      event.preventDefault()
      const from = view.posAtDOM(box)
      view.dispatch({ changes: { from: from + 1, to: from + 2, insert: this.checked ? ' ' : 'x' } })
    }
    return box
  }
  ignoreEvent() {
    return true
  }
}

class BulletWidget extends WidgetType {
  eq() {
    return true
  }
  toDOM() {
    const bullet = document.createElement('span')
    bullet.className = 'lp-bullet'
    bullet.textContent = '•'
    return bullet
  }
}

/** Uma linha de tabela. Cada linha vira um widget, então só as visíveis são montadas. */
class TableRowWidget extends WidgetType {
  constructor(
    readonly cells: string[],
    readonly header: boolean
  ) {
    super()
  }
  eq(other: TableRowWidget) {
    return other.header === this.header && other.cells.join('\0') === this.cells.join('\0')
  }
  toDOM() {
    const row = document.createElement('span')
    row.className = this.header ? 'lp-row lp-row-header' : 'lp-row'
    for (const cell of this.cells) {
      const el = document.createElement('span')
      el.textContent = cell
      row.append(el)
    }
    return row
  }
  ignoreEvent() {
    return false
  }
}

const hide = Decoration.replace({})
const line = (name: string) => Decoration.line({ class: name })
const quoteLine = line('lp-quote')
const codeLine = line('lp-code')
const propsLine = line('lp-props')
const ruleLine = line('lp-rule')

/** Fim do bloco de propriedades no topo da nota, ou 0. */
export function frontmatterEnd(state: EditorState): number {
  if (state.doc.line(1).text !== '---') return 0
  const last = Math.min(state.doc.lines, 300)
  for (let i = 2; i <= last; i++) {
    const current = state.doc.line(i)
    if (/^---[ \t]*$/.test(current.text)) return current.to
  }
  return 0
}

const splitRow = (text: string) =>
  text
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'))

/** O que é uma coisa só para o cursor: ele passa por cima, e apagar tira tudo. */
const whole = Decoration.mark({})

function build(view: EditorView, options: PreviewOptions): { shown: DecorationSet; atomic: DecorationSet } {
  const { state } = view
  const { doc } = state
  const out: Range<Decoration>[] = []
  const atomic: Range<Decoration>[] = []
  // As marcas ficam sempre escondidas. Só tabelas e as pontas de um código aparecem como texto onde está o cursor.
  const touched = (from: number, to: number) =>
    state.selection.ranges.some((r) => r.to >= doc.lineAt(from).from && r.from <= doc.lineAt(to).to)
  const eachLine = (from: number, to: number, decoration: Decoration) => {
    for (const range of view.visibleRanges) {
      let pos = Math.max(from, range.from)
      const end = Math.min(to, range.to)
      while (pos <= end) {
        const current = doc.lineAt(pos)
        out.push(decoration.range(current.from))
        pos = current.to + 1
      }
    }
  }
  const front = frontmatterEnd(state)
  if (front) eachLine(0, front, propsLine)

  const visit = (node: SyntaxNodeRef): boolean | void => {
    const { from, to, name } = node
    if (front && from < front && name !== 'Document') return false
    const heading = /^ATXHeading(\d)$/.exec(name)
    if (heading) {
      const current = doc.lineAt(from)
      // Um # sozinho ainda pode virar uma tag.
      if (doc.sliceString(from + +heading[1], from + +heading[1] + 1) !== ' ') return
      const empty = !current.text.slice(from - current.from + +heading[1]).trim()
      out.push((empty ? Decoration.line({ class: `lp-h lp-h${heading[1]}`, attributes: { 'data-hint': `Título ${heading[1]}` } }) : line(`lp-h lp-h${heading[1]}`)).range(current.from))
      return
    }
    switch (name) {
      case 'HeaderMark': {
        const parent = node.node.parent
        if (!parent || parent.name.startsWith('Setext')) return
        if (from !== parent.from) out.push(hide.range(from, to))
        else if (doc.sliceString(to, to + 1) === ' ') out.push(hide.range(from, to + 1))
        return
      }
      case 'EmphasisMark':
      case 'StrikethroughMark':
        out.push(hide.range(from, to))
        return
      case 'Escape':
        out.push(hide.range(from, from + 1))
        atomic.push(whole.range(from, to))
        return
      case 'InlineCode':
        out.push(Decoration.mark({ class: 'lp-inline-code' }).range(from, to))
        return
      case 'CodeMark':
        if (node.node.parent?.name === 'InlineCode' || !touched(from, to)) out.push(hide.range(from, to))
        return
      case 'FencedCode':
      case 'CodeBlock':
        eachLine(from, to, codeLine)
        return
      case 'Blockquote':
        eachLine(from, to, quoteLine)
        return
      case 'QuoteMark':
        out.push(hide.range(from, doc.sliceString(to, to + 1) === ' ' ? to + 1 : to))
        return
      case 'HorizontalRule':
        out.push(ruleLine.range(doc.lineAt(from).from), hide.range(from, to))
        return
      case 'ListMark': {
        const mark = doc.sliceString(from, from + 6)
        // Sem o espaço, ainda pode virar outra coisa.
        if (!/^[-*+] /.test(mark)) return
        const task = /^[-*+] \[[ xX]\] /.test(mark)
        out.push(task ? hide.range(from, to + 1) : Decoration.replace({ widget: new BulletWidget() }).range(from, to))
        if (task) out.push(Decoration.replace({ widget: new CheckboxWidget(/x/i.test(mark)) }).range(from + 2, from + 5))
        return
      }
      case 'TaskMarker':
        // Numa lista sem número, a caixa já foi posta com o marcador.
        if (/^[-*+] $/.test(doc.sliceString(from - 2, from))) return
        out.push(
          Decoration.replace({
            widget: new CheckboxWidget(/x/i.test(doc.sliceString(from, to)))
          }).range(from, to)
        )
        return
      case 'WikiEmbed':
      case 'WikiLink': {
        const embed = name === 'WikiEmbed'
        const open = embed ? 3 : 2
        const inner = doc.sliceString(from + open, to - 2)
        const bar = inner.indexOf('|')
        const target = bar < 0 ? inner : inner.slice(0, bar)
        if (embed || bar < 0) atomic.push(whole.range(from, to))
        if (embed && /\.(png|jpe?g|gif|webp|svg)$/i.test(target)) {
          out.push(Decoration.replace({ widget: new ImageWidget(options.imageUrl(target), target) }).range(from, to))
        } else {
          const start = from + open + (bar < 0 ? 0 : bar + 1)
          if (start >= to - 2) return false
          out.push(
            hide.range(from, start),
            Decoration.mark({
              class: options.linkExists(target) ? 'lp-link' : 'lp-link lp-link-missing',
              attributes: { 'data-target': target }
            }).range(start, to - 2),
            hide.range(to - 2, to)
          )
        }
        return false
      }
      case 'Image': {
        const match = /^!\[([^\]]*)\]\(<?([^)>]+?)>?(?:\s+"[^"]*")?\)$/.exec(doc.sliceString(from, to))
        if (!match) return false
        const url = /^[a-z]+:/i.test(match[2]) ? null : options.imageUrl(safeDecode(match[2]))
        atomic.push(whole.range(from, to))
        out.push(Decoration.replace({ widget: new ImageWidget(url, match[1] || match[2]) }).range(from, to))
        return false
      }
      case 'Link': {
        const url = node.node.getChild('URL')
        const marks = node.node.getChildren('LinkMark')
        if (!url || marks.length < 2) return
        if (marks[0].to >= marks[1].from) return false
        out.push(
          hide.range(from, marks[0].to),
          Decoration.mark({
            class: 'lp-link',
            attributes: { 'data-target': cleanUrl(doc.sliceString(url.from, url.to)) }
          }).range(marks[0].to, marks[1].from),
          hide.range(marks[1].from, to)
        )
        return
      }
      case 'Table': {
        if (touched(from, to)) return false
        const first = doc.lineAt(from).number
        for (const range of view.visibleRanges) {
          let pos = Math.max(from, range.from)
          while (pos <= Math.min(to, range.to)) {
            const current = doc.lineAt(pos)
            if (current.number === first + 1) {
              out.push(line('lp-row-divider').range(current.from))
              if (current.length) out.push(hide.range(current.from, current.to))
            } else if (current.length) {
              const widget = new TableRowWidget(splitRow(current.text), current.number === first)
              out.push(Decoration.replace({ widget }).range(current.from, current.to))
            }
            pos = current.to + 1
          }
        }
        return false
      }
    }
  }

  for (const { from, to } of view.visibleRanges) syntaxTree(state).iterate({ from, to, enter: visit })
  return { shown: Decoration.set(out, true), atomic: Decoration.set(atomic, true) }
}

function safeDecode(text: string) {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

export function livePreview(options: PreviewOptions) {
  const plugin = ViewPlugin.fromClass(
      class {
        drawn: ReturnType<typeof build>
        constructor(view: EditorView) {
          this.drawn = build(view, options)
        }
        update(update: ViewUpdate) {
          if (
            update.docChanged ||
            update.viewportChanged ||
            update.selectionSet ||
            update.transactions.some((tr) => tr.effects.some((effect) => effect.is(refresh))) ||
            syntaxTree(update.state) !== syntaxTree(update.startState)
          ) {
            this.drawn = build(update.view, options)
          }
        }
      },
      { decorations: (plugin) => plugin.drawn.shown }
    )
  return [
    plugin,
    EditorView.atomicRanges.of((view) => view.plugin(plugin)?.drawn.atomic ?? Decoration.none),
    EditorView.domEventHandlers({
      mousedown(event) {
        const target = (event.target as HTMLElement).closest<HTMLElement>('[data-target]')?.dataset.target
        if (!target || event.button > 1) return false
        event.preventDefault()
        options.openLink(target, event.ctrlKey || event.button === 1)
        return true
      }
    })
  ]
}
