/**
 * As marcas do Markdown, como ** e [ ](…), ficam sempre escondidas. Aqui está o que as mantém certas enquanto se
 * escreve: elas acompanham o texto formatado, somem com ele e nunca ficam soltas.
 */
import { syntaxTree } from '@codemirror/language'
import { Annotation, ChangeSet, type ChangeSpec, EditorSelection, EditorState, type Extension, type Line, Prec, StateEffect, StateField, type Text } from '@codemirror/state'
import { type Command, EditorView, keymap } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { frontmatterEnd } from './live-preview'

export type Mark = '**' | '*' | '~~' | '`'
const NODES: Record<Mark, string> = { '**': 'StrongEmphasis', '*': 'Emphasis', '~~': 'Strikethrough', '`': 'InlineCode' }

type Span = [from: number, to: number]
interface Marked {
  name: string
  open: Span
  close: Span
}

/** As marcas de um texto formatado ou de um link com texto próprio. */
function marksOf(node: SyntaxNode, doc: Text): Marked | null {
  const { name, from, to } = node
  if (name === 'WikiLink') {
    const bar = doc.sliceString(from, to).indexOf('|')
    return bar < 0 || bar + 1 >= to - from - 2 ? null : { name, open: [from, from + bar + 1], close: [to - 2, to] }
  }
  if (name === 'Link') {
    const marks = node.getChildren('LinkMark')
    return !node.getChild('URL') || marks.length < 2 || marks[0].to >= marks[1].from ? null : { name, open: [from, marks[0].to], close: [marks[1].from, to] }
  }
  if (!Object.values(NODES).includes(name)) return null
  const [first, last] = [node.firstChild, node.lastChild]
  return first && last && first.to < last.from ? { name, open: [first.from, first.to], close: [last.from, last.to] } : null
}

/** De fora para dentro, os que tocam o trecho. */
export function markedIn(state: EditorState, from: number, to: number): Marked[] {
  const out: Marked[] = []
  syntaxTree(state).iterate({
    from,
    to,
    enter(node) {
      if (node.name === 'Table') return false
      const marked = marksOf(node.node, state.doc)
      if (marked) out.push(marked)
    }
  })
  return out
}

const PREFIX = /^((?:\s*>)*)(\s*)([-*+] (?:\[[ xX]\] )?|\d{1,9}[.)] (?:\[[ xX]\] )?|#{1,6} )?/
export interface Prefix {
  /** Onde o texto começa. */
  end: number
  /** Do começo da linha: as citações, o recuo e a marca. */
  quote: string
  indent: string
  mark: string
}
/** O que transforma a linha em título, item ou citação. null numa linha comum. */
export function prefixOf(state: EditorState, line: Line): Prefix | null {
  const [, quote, space, mark = ''] = PREFIX.exec(line.text)!
  if (!mark && !quote) return null
  const front = frontmatterEnd(state)
  if (front && line.from <= front) return null
  const at = line.from + (quote ? quote.indexOf('>') : space.length)
  if (!/^(List|Header|Quote)Mark$/.test(syntaxTree(state).resolveInner(at, 1).name)) return null
  // Numa citação sem marca, o espaço depois do > faz parte dela.
  const indent = mark ? space : space.slice(0, 1)
  return { end: line.from + quote.length + indent.length + mark.length, quote, indent, mark }
}

/** Mudanças que já cuidaram das marcas. */
const done = Annotation.define<boolean>()

/** Depois de um espaço no fim do negrito, a próxima letra continua em negrito. Guarda onde. */
const setCarry = StateEffect.define<number>()
const carry = StateField.define<number>({
  create: () => -1,
  update(old, tr) {
    for (const effect of tr.effects) if (effect.is(setCarry)) return effect.value
    return tr.docChanged || tr.selection ? -1 : old
  }
})
/** Ctrl+B sem nada escolhido: vale para o que for escrito em seguida. */
const setPending = StateEffect.define<Mark[]>()
const pending = StateField.define<Mark[]>({
  create: () => [],
  update(old, tr) {
    for (const effect of tr.effects) if (effect.is(setPending)) return effect.value
    return old.length && (tr.docChanged || tr.selection) ? [] : old
  }
})

/** Refaz as marcas em volta do que mudou: sem espaço nas pontas, uma vez por linha, e nenhuma sem a outra. */
const repair = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(done) || !(tr.isUserEvent('input') || tr.isUserEvent('delete'))) return tr
  if (tr.isUserEvent('input.complete') || tr.isUserEvent('input.property')) return tr
  const found = new Map<string, Marked>()
  tr.changes.iterChangedRanges((from, to) => {
    for (const marked of markedIn(tr.startState, from, to)) found.set(`${marked.open} ${marked.close}`, marked)
  })
  if (!found.size) return tr
  const old = tr.startState.doc
  const { changes, newDoc } = tr
  /** O que sobrou de cada marca, nas posições novas. */
  const left = ([from, to]: Span) => {
    const out: Span[] = []
    changes.iterGaps((a, b, length) => {
      const [start, end] = [Math.max(from, a), Math.min(to, a + length)]
      if (start < end) out.push([start - a + b, end - a + b])
    })
    return out
  }
  // Primeiro saem todas. Depois elas voltam em volta do que ficou de cada texto.
  const stripped: Span[] = []
  const items = [...found.values()].map(({ name, open, close }) => {
    const [opening, closing] = [left(open), left(close)]
    stripped.push(...opening, ...closing)
    const start = opening.length && !changes.touchesRange(open[1] - 1, open[1] - 1) ? opening.at(-1)![1] : changes.mapPos(open[1], 1)
    const end = closing.length && !changes.touchesRange(close[0] + 1, close[0] + 1) ? closing[0][0] : changes.mapPos(close[0], -1)
    return { name, opening: old.sliceString(...open), closing: old.sliceString(...close), start, end }
  })
  const strip = ChangeSet.of(stripped.map(([from, to]) => ({ from, to })), newDoc.length)
  const base = strip.apply(newDoc)
  const wraps: { name: string; opening: string; closing: string; from: number; to: number; depth: number }[] = []
  items.forEach(({ name, opening, closing, ...at }, depth) => {
    const [start, end] = [strip.mapPos(at.start), strip.mapPos(at.end)]
    if (start >= end) return
    const wrap = (from: number, to: number) => {
      // Dois trechos com o mesmo formato que se encostaram viram um só.
      const beside = /Link|Code/.test(name) ? undefined : wraps.find((other) => other.name === name && other.from <= to && other.to >= from)
      if (beside) Object.assign(beside, { from: Math.min(beside.from, from), to: Math.max(beside.to, to) })
      else wraps.push({ name, opening, closing, from, to, depth })
    }
    if (/Link|Code/.test(name)) return wrap(start, end)
    let pos = start
    for (const [i, text] of base.sliceString(start, end).split('\n').entries()) {
      const skip = i ? PREFIX.exec(text)![0].length : 0
      const lead = skip + /^\s*/.exec(text.slice(skip))![0].length
      const size = text.trimEnd().length
      if (size > lead) wrap(pos + lead, pos + size)
      pos += text.length + 1
    }
  })
  // No mesmo lugar, fecha antes de abrir: de dentro para fora ao fechar, de fora para dentro ao abrir.
  const closes = [...wraps].sort((a, b) => b.from - a.from || b.depth - a.depth).map(({ to, closing }) => ({ from: to, insert: closing }))
  const opens = [...wraps].sort((a, b) => b.to - a.to || a.depth - b.depth).map(({ from, opening }) => ({ from, insert: opening }))
  const fix = strip.compose(ChangeSet.of([...closes, ...opens], base.length))
  const doc = fix.apply(newDoc)
  if (doc.eq(newDoc)) return tr
  const head = fix.mapPos(tr.newSelection.main.head, -1)
  const line = doc.lineAt(head)
  const typed = tr.isUserEvent('input.type') && /[*~] +$/.test(line.text.slice(0, head - line.from))
  return [tr, { changes: fix, effects: typed ? setCarry.of(head) : [], sequential: true }]
})

const isRule = (state: EditorState, line: Line) => /^\s*([-*_])(\s*\1){2,}\s*$/.test(line.text) && syntaxTree(state).resolveInner(line.from + line.text.search(/\S/), 1).name === 'HorizontalRule'

const typing = EditorView.inputHandler.of((view, from, to, text) => {
  const { state } = view
  if (from !== to) return false
  const send = (changes: ChangeSpec, anchor: number, effects: StateEffect<unknown>[] = []) => {
    view.dispatch({ changes, selection: { anchor }, effects, annotations: done.of(true), userEvent: 'input.type', scrollIntoView: true })
    return true
  }
  const space = !text.trim()
  const marks = state.field(pending)
  if (marks.length) {
    if (space) return send({ from, insert: text }, from + text.length, [setPending.of(marks)])
    const open = marks.join('')
    return send({ from, insert: open + text + [...marks].reverse().join('') }, from + open.length + text.length)
  }
  const line = state.doc.lineAt(from)
  if (state.field(carry) === from) {
    if (space) return send({ from, insert: text }, from + text.length, [setCarry.of(from + text.length)])
    const [all, closing] = /([*~]+) +$/.exec(line.text.slice(0, from - line.from)) ?? []
    if (all) {
      const start = from - all.length
      return send([{ from: start, to: start + closing.length }, { from, insert: text + closing }], from - closing.length + text.length)
    }
  }
  // Uma linha divisória não tem texto: ele vai para baixo dela.
  if (!/^[-*_\s]$/.test(text) && isRule(state, line)) return send({ from: line.to, insert: `\n\n${text}` }, line.to + 2 + text.length)
  return false
})

/** Numa linha com marca, o cursor nunca fica antes dela. */
const keepAfterPrefix = EditorState.transactionFilter.of((tr) => {
  if (tr.docChanged || !tr.selection || tr.selection.ranges.length > 1) return tr
  const { anchor, head } = tr.selection.main
  const { doc } = tr.startState
  const line = doc.lineAt(head)
  if (anchor < line.from || anchor > line.to) return tr
  const prefix = prefixOf(tr.startState, line)
  if (!prefix || Math.min(anchor, head) >= prefix.end) return tr
  return [tr, { selection: { anchor: Math.max(anchor, prefix.end), head: Math.max(head, prefix.end) }, sequential: true }]
})

function removePrefix(view: EditorView, line: Line, { quote, indent, mark, end }: Prefix) {
  const from = line.from + quote.length
  let change: ChangeSpec
  if (!mark) change = { from: line.from + quote.lastIndexOf('>'), to: end }
  else if (indent.length > (quote ? 1 : 0) && !mark.startsWith('#')) {
    // Um item de dentro sai um nível por vez.
    let up = ''
    for (let n = line.number - 1; n > 0; n--) {
      const text = view.state.doc.line(n).text.slice(quote.length)
      const space = /^\s*/.exec(text)![0]
      if (text.trim() && space.length < indent.length) {
        up = space
        break
      }
    }
    change = { from, to: from + indent.length, insert: up }
  } else change = { from: from + (quote ? indent.length : 0), to: end }
  view.dispatch({ changes: change, annotations: done.of(true), userEvent: 'delete.backward', scrollIntoView: true })
}

/**
 * Antes de andar ou apagar, passa por cima do que está escondido. Assim cada tecla sempre anda ou apaga
 * uma letra que se vê. Devolve falso para o comando normal seguir dali.
 */
const cross =
  (step: 1 | -1, { extend = false, erase = false } = {}): Command =>
  (view) => {
    const { state } = view
    const { main, ranges } = state.selection
    if (ranges.length > 1 || (!main.empty && !extend)) return false
    let pos = main.head
    const edges = markedIn(state, pos, pos).flatMap(({ open, close }) => [open, close])
    for (;;) {
      const edge = edges.find(([from, to]) => (step > 0 ? from : to) === pos)
      if (!edge) break
      pos = step > 0 ? edge[1] : edge[0]
    }
    const line = state.doc.lineAt(pos)
    const go = (head: number) => view.dispatch({ selection: extend ? { anchor: main.anchor, head } : { anchor: head }, scrollIntoView: true, userEvent: 'select' })
    if (step < 0) {
      const prefix = prefixOf(state, line)
      if (prefix && pos <= prefix.end) {
        if (erase) removePrefix(view, line, prefix)
        else if (line.number > 1) go(line.from - 1)
        return true
      }
      if (erase && pos === line.from && line.number > 1) {
        const above = state.doc.line(line.number - 1)
        if (isRule(state, above)) {
          view.dispatch({ changes: { from: above.from, to: line.from }, userEvent: 'delete.backward' })
          return true
        }
      }
    } else if (erase && pos === line.to && line.number < state.doc.lines) {
      const below = state.doc.line(line.number + 1)
      const prefix = prefixOf(state, below)
      if (prefix && line.length) {
        view.dispatch({ changes: { from: pos, to: prefix.end }, userEvent: 'delete.forward' })
        return true
      }
    }
    if (pos !== main.head) go(pos)
    return false
  }

/** Enter no começo de um título abre espaço acima dele. Num título vazio, ele vira texto. */
const enter: Command = (view) => {
  const { state } = view
  const { main } = state.selection
  const line = state.doc.lineAt(main.head)
  const prefix = main.empty ? prefixOf(state, line) : null
  if (!prefix?.mark.startsWith('#') || main.head !== prefix.end) return false
  if (prefix.end === line.to) removePrefix(view, line, prefix)
  else view.dispatch({ changes: { from: line.from, insert: '\n' }, userEvent: 'input', scrollIntoView: true })
  return true
}

/** O formato vale em todo o trecho escolhido? */
export const isActive = (state: EditorState, mark: Mark) => {
  const { from, to } = state.selection.main
  return state.field(pending).includes(mark) || markedIn(state, from, to).some(({ name, open, close }) => name === NODES[mark] && open[0] <= from && close[1] >= to)
}

/** Põe ou tira um formato da seleção ou, sem seleção, da palavra. */
export const toggle =
  (mark: Mark): Command =>
  (view) => {
    const { state } = view
    const { doc } = state
    const { main, ranges } = state.selection
    if (state.field(carry) >= 0) {
      view.dispatch({ effects: setCarry.of(-1) })
      return true
    }
    if (main.empty && ranges.length === 1 && !isActive(state, mark) && !state.wordAt(main.head)) {
      view.dispatch({ effects: setPending.of([...state.field(pending), mark]) })
      return true
    }
    if (state.field(pending).includes(mark)) {
      view.dispatch({ effects: setPending.of(state.field(pending).filter((other) => other !== mark)) })
      return true
    }
    view.dispatch(
      state.changeByRange((range) => {
        const word = range.empty ? state.wordAt(range.head) : null
        let { from, to } = word ?? range
        const text = doc.sliceString(from, to)
        if (text.trim()) {
          from += text.length - text.trimStart().length
          to -= text.length - text.trimEnd().length
        }
        const changes: ChangeSpec[] = []
        const all = markedIn(state, from, to)
        const own = all.filter(({ name }) => name === NODES[mark])
        const around = own.find(({ open, close }) => open[0] <= from && close[1] >= to)
        if (around) {
          const { open, close } = around
          const left = range.empty ? '' : doc.sliceString(open[1], Math.max(from, open[1]))
          const right = range.empty ? '' : doc.sliceString(Math.min(to, close[0]), close[0])
          if (left.trim()) changes.push({ from: open[1] + left.trimEnd().length, insert: mark })
          else changes.push({ from: open[0], to: open[1] })
          if (right.trim()) changes.push({ from: close[0] - right.trimStart().length, insert: mark })
          else changes.push({ from: close[0], to: close[1] })
        } else {
          // Um trecho que corta outro formato ao meio passa a incluí-lo inteiro.
          for (const { open, close } of all) {
            const inside = from >= open[1] && to <= close[0]
            if (inside || close[1] <= from || open[0] >= to) continue
            from = Math.min(from, open[0])
            to = Math.max(to, close[1])
          }
          for (const { open, close } of own) if (open[0] >= from && close[1] <= to) changes.push({ from: open[0], to: open[1] }, { from: close[0], to: close[1] })
          for (let pos = from; pos <= to; ) {
            const line = doc.lineAt(pos)
            const start = Math.max(from, prefixOf(state, line)?.end ?? line.from)
            const part = doc.sliceString(start, Math.min(to, line.to))
            if (part.trim() || range.empty) changes.push({ from: start + part.length - part.trimStart().length, insert: mark }, { from: start + part.trimEnd().length, insert: mark })
            pos = line.to + 1
          }
        }
        const set = state.changes(changes)
        const place = (pos: number, side: number) => set.mapPos(pos, side)
        if (range.empty) return { changes: set, range: EditorSelection.cursor(place(range.head, -1)) }
        const [start, end] = [place(range.from, 1), place(range.to, -1)]
        return { changes: set, range: range.anchor <= range.head ? EditorSelection.range(start, end) : EditorSelection.range(end, start) }
      }),
      { annotations: done.of(true), userEvent: 'input.format', scrollIntoView: true }
    )
    return true
  }

export const marks: Extension = [
  carry,
  pending,
  repair,
  keepAfterPrefix,
  typing,
  Prec.high(
    keymap.of([
      { key: 'ArrowLeft', run: cross(-1), shift: cross(-1, { extend: true }) },
      { key: 'ArrowRight', run: cross(1), shift: cross(1, { extend: true }) },
      { key: 'Mod-ArrowLeft', run: cross(-1), shift: cross(-1, { extend: true }) },
      { key: 'Mod-ArrowRight', run: cross(1), shift: cross(1, { extend: true }) },
      { key: 'Backspace', run: cross(-1, { erase: true }), shift: cross(-1, { erase: true }) },
      { key: 'Mod-Backspace', run: cross(-1, { erase: true }) },
      { key: 'Delete', run: cross(1, { erase: true }) },
      { key: 'Mod-Delete', run: cross(1, { erase: true }) },
      { key: 'Enter', run: enter }
    ])
  ),
  keymap.of([
    { key: 'Mod-b', run: toggle('**') },
    { key: 'Mod-i', run: toggle('*') },
    { key: 'Mod-Shift-s', run: toggle('~~') },
    { key: 'Mod-e', run: toggle('`') }
  ])
]
