/** O visual da lista de blocos, a do + e a do menu /: ícones, destaque e rodapé. */
import { closeCompletion, type Completion, completionStatus, currentCompletions, selectedCompletionIndex, setSelectedCompletion } from '@codemirror/autocomplete'
import type { EditorState } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'

/** 20 px, com linhas da mesma espessura. */
const DRAWINGS = {
  text: 'M4 5h12M10 5v11M8 16h4',
  heading: 'M3 4.5v11M11 4.5v11M3 10h8',
  bullets: 'M8 5h9M8 10h9M8 15h9M3.5 5h.01M3.5 10h.01M3.5 15h.01',
  numbers: 'M9 5h8M9 10h8M9 15h8M3 3.8l1.2-.8v4M2.8 12.6c.3-.9 2.2-.8 2 .4-.1.8-1.3 1.4-2.1 2.5h2.3',
  tasks: 'M9.5 5H17M9.5 10H17M9.5 15H17M2.5 5l1.4 1.5L6.5 3.5M2.8 12.7h3.6v3.6H2.8z',
  quote: 'M3.5 4v12M8 6h9M8 10h9M8 14h5',
  table: 'M3 4.5h14v11H3zM3 8.2h14M3 11.8h14M10 4.5v11',
  code: 'M7 6l-4 4 4 4M13 6l4 4-4 4',
  divider: 'M3 10h14M5 5.5h10M5 14.5h10',
  page: 'M11 3H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7zM11 3v4h4M8 11h4M8 14h4',
  image: 'M4 4h12a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM3.5 14l4-4 3 3 2-2 4 3.5M13 7.5h.01',
  date: 'M4 4.5h12a1 1 0 0 1 1 1V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1zM3 8.5h14M7 3v3M13 3v3',
  property: 'M3 6h6M13 6h4M3 14h3M10 14h7M11 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  cover: 'M4 3.5h12a1 1 0 0 1 1 1V9H3V4.5a1 1 0 0 1 1-1zM3 13h9M3 16.5h6'
}

export interface Block extends Completion {
  icon: keyof typeof DRAWINGS
  /** O número ao lado do H. */
  level?: number
}
const isBlock = (option: Completion): option is Block => 'icon' in option

const isOpen = (state: EditorState) => {
  const [first] = currentCompletions(state)
  return !!first && isBlock(first)
}

export const addMenu = {
  tooltipClass: (state: EditorState) => (isOpen(state) ? 'add-menu' : ''),
  addToOptions: [
    {
      position: 20,
      render(option: Completion) {
        if (!isBlock(option)) return null
        const dom = document.createElement('span')
        dom.className = 'add-icon'
        if (option.level) dom.dataset.level = String(option.level)
        dom.innerHTML = `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${DRAWINGS[option.icon]}"/></svg>`
        return dom
      }
    }
  ]
}

const filterHint = Decoration.line({ attributes: { 'data-filter': 'Digite para filtrar' } })
export const addMenuExtras = [
  EditorView.decorations.of(({ state }) => {
    const line = state.doc.lineAt(state.selection.main.head)
    return line.text === '/' && isOpen(state) ? Decoration.set(filterHint.range(line.from)) : Decoration.none
  }),
  ViewPlugin.fromClass(
    class {
      constructor(readonly view: EditorView) {
        // Num cartão, a lista fica fora do editor.
        document.addEventListener('mousedown', this.close, true)
        document.addEventListener('mousemove', this.hover)
      }
      /** O rodapé vem do CSS, então o clique nele chega como um clique na própria janela. */
      private close = (event: MouseEvent) => {
        if (!(event.target as Element).classList?.contains('add-menu') || completionStatus(this.view.state) !== 'active') return
        event.preventDefault()
        // A lista já estaria fechada quando o clique chegasse a ela.
        event.stopPropagation()
        closeCompletion(this.view)
      }
      /** O destaque segue o mouse. Assim o mouse e as setas marcam sempre a mesma opção. */
      private hover = (event: MouseEvent) => {
        const { state } = this.view
        if (completionStatus(state) !== 'active') return
        const option = (event.target as Element).closest?.('.cm-tooltip-autocomplete li')
        const index = Number(/-(\d+)$/.exec(option?.id ?? '')?.[1] ?? -1)
        if (index >= 0 && index !== selectedCompletionIndex(state)) this.view.dispatch({ effects: setSelectedCompletion(index) })
      }
      destroy() {
        document.removeEventListener('mousemove', this.hover)
        document.removeEventListener('mousedown', this.close, true)
      }
    }
  )
]
