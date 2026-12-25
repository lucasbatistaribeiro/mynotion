import { EditorSelection } from '@codemirror/state'
import type { Command } from '@codemirror/view'

/** Põe ou tira ** ou * em volta da seleção ou, sem seleção, da palavra. */
const toggle =
  (mark: '**' | '*'): Command =>
  (view) => {
    const { state } = view
    view.dispatch(
      state.changeByRange((range) => {
        const word = range.empty ? state.wordAt(range.head) : null
        let { from, to } = word ?? range
        // Selecionar com os asteriscos juntos vale o mesmo.
        const inside = /^(\*+)[\s\S]*[^*]\1$/.exec(state.sliceDoc(from, to))
        if (inside) {
          from += inside[1].length
          to -= inside[1].length
        }
        const before = /\*{0,3}$/.exec(state.sliceDoc(Math.max(0, from - 3), from))![0].length
        const after = /^\*{0,3}/.exec(state.sliceDoc(to, to + 3))![0].length
        const stars = Math.min(before, after)
        // Três asteriscos são negrito e itálico juntos.
        const active = mark === '**' ? stars >= 2 : stars % 2 === 1
        const size = mark.length
        const move = (pos: number, by: number) => Math.min(Math.max(pos, from), to) + by
        const by = active ? -size : size
        return {
          changes: active
            ? [
                { from: from - size, to: from },
                { from: to, to: to + size }
              ]
            : [
                { from, insert: mark },
                { from: to, insert: mark }
              ],
          range: EditorSelection.range(move(range.anchor, by), move(range.head, by))
        }
      }),
      { userEvent: 'input.format', scrollIntoView: true }
    )
    return true
  }

export const toggleBold = toggle('**')
export const toggleItalic = toggle('*')
