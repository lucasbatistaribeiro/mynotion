/** Links: a caixinha que aparece com o mouse em cima, e a janelinha para criar e mudar. */
import { syntaxTree } from '@codemirror/language'
import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state'
import { closeHoverTooltips, type Command, EditorView, hoverTooltip, keymap, showTooltip, type TooltipView } from '@codemirror/view'

export interface LinkOptions {
  linkExists(target: string): boolean
}

interface Link {
  from: number
  to: number
  /** [[página]] ou [texto](endereço). null quando ainda não existe. */
  kind: 'wiki' | 'url' | null
  /** Como está escrito, com as marcas de dentro. */
  raw: string
  target: string
}

/** O endereço sem os sinais < e >, que servem para ele poder ter espaços. */
export const cleanUrl = (url: string) => url.replace(/^<([\s\S]*)>$/, '$1')

export function linkAt(state: EditorState, from: number, to = from): Link | null {
  let found: Link | null = null
  const text = (a: number, b: number) => state.doc.sliceString(a, b)
  syntaxTree(state).iterate({
    from,
    to,
    enter({ name, from, to, node }) {
      if (found || name === 'Table') return false
      if (name === 'WikiLink') {
        const inner = text(from + 2, to - 2)
        const bar = inner.indexOf('|')
        const target = bar < 0 ? inner : inner.slice(0, bar)
        found = { from, to, kind: 'wiki', target, raw: inner.slice(bar + 1) || target }
      } else if (name === 'Link') {
        const url = node.getChild('URL')
        const marks = node.getChildren('LinkMark')
        if (url && marks.length > 1) found = { from, to, kind: 'url', target: cleanUrl(text(url.from, url.to)), raw: text(marks[0].to, marks[1].from) }
      }
    }
  })
  return found
}

/** O texto como aparece na página, sem as marcas. */
const visible = (raw: string) => raw.replace(/\*+|~~|`|\\(?=[[\]])/g, '')
const hasScheme = (text: string) => /^(https?:\/\/|mailto:|tel:)\S+$/i.test(text)

function write(link: Link, text: string, target: string, exists: (target: string) => boolean): string {
  const raw = text === visible(link.raw) ? link.raw : null
  const site = hasScheme(target) || (/^[\w-]+(\.[\w-]+)+([/?#:]\S*)?$/.test(target) && !/\.(md|canvas|timeline)$/i.test(target) && !exists(target))
  if (site || (link.kind === 'url' && target === link.target)) {
    let url = hasScheme(target) || target === link.target ? target : `https://${target}`
    if (/[\s()]/.test(url)) url = `<${url.replace(/[<>]/g, encodeURIComponent)}>`
    return `[${raw ?? (text || target).replace(/[[\]]/g, '\\$&')}](${url})`
  }
  const clean = (value: string) => value.replace(/[[\]|\n]/g, ' ').trim()
  const label = clean(raw ?? text)
  return !label || label === clean(target) ? `[[${clean(target)}]]` : `[[${clean(target)}|${label}]]`
}

const setEditing = StateEffect.define<Link | null>()
const closed = (view: EditorView) => view.dispatch({ effects: setEditing.of(null) })

function button(label: string, run: () => void, primary = false) {
  const dom = document.createElement('button')
  Object.assign(dom, { type: 'button', textContent: label, className: primary ? 'primary' : '' })
  // Sem isto, o clique tiraria o foco do texto.
  dom.onmousedown = (event) => event.preventDefault()
  dom.onclick = run
  return dom
}

function unlink(view: EditorView, { from, to, raw }: Link) {
  view.dispatch({ changes: { from, to, insert: raw }, effects: setEditing.of(null), userEvent: 'input.complete' })
  view.focus()
}

/** Cria um link com o que está escolhido ou muda o que já existe ali. */
export const editLink: Command = (view) => {
  const { state } = view
  const range = state.selection.main
  const old = linkAt(state, range.from, range.to)
  const { from, to } = range.empty ? (state.wordAt(range.head) ?? range) : range
  const raw = state.sliceDoc(from, to)
  if (!old && raw.includes('\n')) return true
  view.dispatch({ effects: [setEditing.of(old ?? { from, to, kind: null, raw, target: '' }), closeHoverTooltips] })
  return true
}

const field = (label: string, value: string, placeholder: string) => {
  const dom = document.createElement('label')
  const input = document.createElement('input')
  Object.assign(input, { value, placeholder, spellcheck: false })
  dom.append(label, input)
  return { dom, input }
}

function form(view: EditorView, exists: (target: string) => boolean, editing: StateField<Link | null>): TooltipView {
  const link = view.state.field(editing)!
  const dom = document.createElement('form')
  dom.className = 'link-form'
  dom.setAttribute('aria-label', link.kind ? 'Editar link' : 'Criar link')
  const text = field('Texto', visible(link.raw), 'O que aparece na página')
  const target = field('Link', link.target, 'Cole um endereço ou o nome de uma página')
  const save = () => {
    const now = view.state.field(editing)
    if (!now) return
    if (!target.input.value.trim()) return target.input.focus()
    const insert = write(now, text.input.value.trim(), target.input.value.trim(), exists)
    view.dispatch({ changes: { from: now.from, to: now.to, insert }, selection: { anchor: now.from + insert.length }, effects: setEditing.of(null), userEvent: 'input.complete' })
    view.focus()
  }
  const row = document.createElement('div')
  if (link.kind) row.append(button('Remover link', () => unlink(view, view.state.field(editing)!)))
  row.append(button('Salvar', save, true))
  dom.append(text.dom, target.dom, row)
  dom.onsubmit = (event) => event.preventDefault()
  dom.onkeydown = (event) => {
    event.stopPropagation()
    if (event.isComposing) return
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault()
      save()
    } else if (event.key === 'Escape') {
      closed(view)
      view.focus()
    }
  }
  dom.addEventListener('focusout', (event) => {
    // Trocar de janela para copiar um endereço não fecha.
    if (document.hasFocus() && !dom.contains(event.relatedTarget as Node | null)) setTimeout(() => dom.isConnected && !dom.contains(document.activeElement) && closed(view))
  })
  const first = link.raw && !link.target ? target.input : text.input
  return {
    dom,
    mount() {
      first.focus()
      first.select()
    }
  }
}

export function links(options: LinkOptions): Extension {
  const editing: StateField<Link | null> = StateField.define<Link | null>({
    create: () => null,
    update(old, tr) {
      for (const effect of tr.effects) if (effect.is(setEditing)) return effect.value
      return old && tr.docChanged ? { ...old, from: tr.changes.mapPos(old.from, -1), to: tr.changes.mapPos(old.to, 1) } : old
    },
    provide: (from) => showTooltip.from(from, (link) => link && { pos: link.from, create })
  })
  const create = (view: EditorView) => form(view, options.linkExists, editing)
  return [
    editing,
    hoverTooltip(
      (view, pos) => {
        const link = view.state.field(editing) ? null : linkAt(view.state, pos)
        if (!link) return null
        return {
          pos: link.from,
          end: link.to,
          above: true,
          create() {
            const dom = document.createElement('div')
            dom.className = 'link-bar'
            const address = document.createElement('span')
            address.textContent = address.title = link.target
            dom.append(
              address,
              button('Copiar', () => void navigator.clipboard.writeText(link.target)),
              button('Editar', () => view.dispatch({ effects: [setEditing.of(link), closeHoverTooltips] })),
              button('Remover', () => unlink(view, link))
            )
            return { dom }
          }
        }
      },
      { hideOnChange: true, hoverTime: 250 }
    ),
    keymap.of([{ key: 'Mod-k', run: editLink }]),
    EditorView.domEventHandlers({
      /** Colar um endereço sobre um texto escolhido transforma o texto em link. */
      paste(event, view) {
        const url = event.clipboardData?.getData('text/plain').trim() ?? ''
        const { from, to } = view.state.selection.main
        const raw = view.state.sliceDoc(from, to)
        if (!hasScheme(url) || !raw.trim() || hasScheme(raw) || raw.includes('\n') || linkAt(view.state, from, to)) return false
        for (let node = syntaxTree(view.state).resolveInner(from, 1); node.parent; node = node.parent) if (/Code/.test(node.name)) return false
        event.preventDefault()
        const insert = write({ from, to, kind: null, raw, target: '' }, visible(raw), url, () => false)
        view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.complete' })
        return true
      }
    })
  ]
}
