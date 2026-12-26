/** A barra que aparece sobre o texto escolhido, para formatar sem escrever Markdown. */
import { syntaxTree } from '@codemirror/language'
import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state'
import { EditorView, showTooltip, type Tooltip, type TooltipView } from '@codemirror/view'
import { editLink } from './links'
import { frontmatterEnd } from './live-preview'
import { isActive, type Mark, toggle } from './marks'

const BUTTONS: [mark: Mark, label: string, shortcut: string, sample: string][] = [
  ['**', 'Negrito', 'Ctrl+B', '<b>B</b>'],
  ['*', 'Itálico', 'Ctrl+I', '<i>i</i>'],
  ['~~', 'Riscado', 'Ctrl+Shift+S', '<s>S</s>'],
  ['`', 'Código', 'Ctrl+E', '<code>&lt;/&gt;</code>']
]

function create(view: EditorView): TooltipView {
  const dom = document.createElement('div')
  dom.className = 'format-bar'
  dom.setAttribute('role', 'toolbar')
  dom.setAttribute('aria-label', 'Formatar')
  const add = (label: string, shortcut: string, sample: string, run: () => void) => {
    const button = document.createElement('button')
    Object.assign(button, { type: 'button', title: `${label}  ${shortcut}`, innerHTML: sample })
    button.setAttribute('aria-label', label)
    // Sem isto, o clique tiraria a seleção.
    button.onmousedown = (event) => event.preventDefault()
    button.onclick = run
    dom.append(button)
    return button
  }
  const buttons = BUTTONS.map(([mark, ...rest]) => ({ mark, dom: add(...rest, () => toggle(mark)(view)) }))
  add('Link', 'Ctrl+K', 'Link', () => editLink(view))
  const show = (state: EditorState) => {
    for (const { mark, dom } of buttons) dom.setAttribute('aria-pressed', String(isActive(state, mark)))
  }
  show(view.state)
  return { dom, update: (update) => show(update.state) }
}

/** Num código, os sinais apareceriam no texto. */
const plainText = (state: EditorState, pos: number) => {
  for (let node = syntaxTree(state).resolveInner(pos, 1); node.parent; node = node.parent) if (/^(FencedCode|CodeBlock|Table)$/.test(node.name)) return false
  return true
}

const setSelecting = StateEffect.define<boolean>()
const bar = StateField.define<{ selecting: boolean; tip: Tooltip | null }>({
  create: () => ({ selecting: false, tip: null }),
  update(old, tr) {
    let { selecting } = old
    for (const effect of tr.effects) if (effect.is(setSelecting)) selecting = effect.value
    if (selecting === old.selecting && !tr.docChanged && !tr.selection) return old
    const { state } = tr
    const { main, ranges } = state.selection
    const shown = !selecting && ranges.length === 1 && !main.empty && main.from >= frontmatterEnd(state) && state.sliceDoc(main.from, main.to).trim() && plainText(state, main.from)
    return { selecting, tip: shown ? { pos: main.from, end: main.to, above: true, create } : null }
  },
  provide: (field) => showTooltip.from(field, ({ tip }) => tip)
})

export const formatBar: Extension = [
  bar,
  EditorView.domEventHandlers({
    // Enquanto o mouse escolhe o texto, a barra não atrapalha.
    mousedown(event, view) {
      if (event.button) return false
      view.dispatch({ effects: setSelecting.of(true) })
      window.addEventListener('mouseup', () => setTimeout(() => view.dom.isConnected && view.dispatch({ effects: setSelecting.of(false) })), { once: true })
      return false
    }
  })
]
