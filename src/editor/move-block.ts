/**
 * Mudar um bloco de lugar no texto da nota. Um bloco é o que não pode ser cortado: uma linha, um título,
 * um item com os filhos, uma tabela, um código ou uma citação. As linhas vazias em volta são refeitas,
 * porque no Markdown elas separam um bloco do outro.
 */
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { ChangeSet, ChangeSpec, EditorState, Line, Text } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'
import { frontmatterEnd } from './live-preview'

type Kind = 'item' | 'text' | 'heading' | 'other'

/** Linhas do documento, contadas a partir de 1. */
export interface Block {
  first: number
  last: number
  /** Um item de lista, que pode mudar de nível. */
  item: boolean
}
/** O espaço depois de uma linha. 0 é antes de tudo. */
export interface Gap {
  after: number
  /** O começo da linha em cada nível de lista possível ali, do mais de fora ao mais de dentro. */
  indents: Indent[]
}
export interface Indent {
  text: string
  /** Onde o nível começa na tela. */
  pos: number
}

const blank = (line: Line) => !line.text.trim()
const LISTS = /^(Bullet|Ordered)List$/

/** Os nós que contêm o começo da linha, do mais de fora ao mais de dentro. */
function nodesAt(state: EditorState, line: Line): SyntaxNode[] {
  const tree = ensureSyntaxTree(state, line.to, 100) ?? syntaxTree(state)
  const out: SyntaxNode[] = []
  for (let node: SyntaxNode | null = tree.resolveInner(line.from + Math.max(0, line.text.search(/\S/)), 1); node?.parent; node = node.parent) out.unshift(node)
  return out
}
/** Os itens de lista em volta da linha. Uma lista dentro de uma citação não conta: a citação anda inteira. */
function itemsAt(state: EditorState, line: Line): SyntaxNode[] {
  const out: SyntaxNode[] = []
  for (const node of nodesAt(state, line)) {
    if (node.name === 'ListItem') out.push(node)
    else if (!LISTS.test(node.name)) break
  }
  return out
}
function kindAt(state: EditorState, line: Line): Kind {
  const name = nodesAt(state, line)[0]?.name ?? 'Paragraph'
  return LISTS.test(name) ? 'item' : name === 'Paragraph' ? 'text' : name.startsWith('ATXHeading') ? 'heading' : 'other'
}

function linesOf({ doc }: EditorState, node: SyntaxNode, item: boolean): Block {
  const first = doc.lineAt(node.from).number
  let last = doc.lineAt(node.to).number
  while (last > first && blank(doc.line(last))) last--
  return { first, last, item }
}
/** O bloco de uma linha, ou null numa linha vazia ou nas propriedades. */
export function blockOf(state: EditorState, number: number, whole = false): Block | null {
  const line = state.doc.line(number)
  const front = frontmatterEnd(state)
  if (front && line.from <= front) return null
  const nodes = nodesAt(state, line)
  // Uma linha vazia dentro de um código faz parte dele.
  if (blank(line) && !/Code|HTML/.test(nodes[0]?.name ?? '')) return null
  const items = itemsAt(state, line)
  if (items.length) return linesOf(state, whole ? items[0] : items[items.length - 1], true)
  if (!nodes.length || nodes[0].name === 'Paragraph') return { first: number, last: number, item: false }
  return linesOf(state, nodes[0], false)
}

const indentOf = (text: string) => /^\s*/.exec(text)![0]
const widthOf = (indent: string) => [...indent].reduce((width, char) => (char === '\t' ? width - (width % 4) + 4 : width + 1), 0)

/** Os blocos entre duas linhas, para arrastar uma seleção. */
export function blocksBetween(state: EditorState, from: number, to: number): Block | null {
  const { doc } = state
  while (from < to && blank(doc.line(from))) from++
  while (to > from && blank(doc.line(to))) to--
  const [a, b] = [blockOf(state, from), blockOf(state, to)]
  if (!a || !b) return a ?? b
  const block = { first: Math.min(a.first, b.first), last: Math.max(a.last, b.last), item: a.item && b.item }
  const base = widthOf(indentOf(doc.line(block.first).text))
  for (let n = block.first; n <= block.last && block.item; n++) {
    const line = doc.line(n)
    if (!blank(line) && (kindAt(state, line) !== 'item' || widthOf(indentOf(line.text)) < base)) block.item = false
  }
  if (block.item || (!a.item && !b.item)) return block
  // Itens misturados com outras coisas vão com a lista de fora, para nada ficar solto.
  const [start, end] = [blockOf(state, from, true)!, blockOf(state, to, true)!]
  return { first: Math.min(start.first, end.first), last: Math.max(start.last, end.last), item: false }
}

/** A menor parte em volta de uma linha que pode ter outro bloco antes e depois. */
export function slotOf(state: EditorState, number: number, forItem: boolean): { first: number; last: number } {
  const { doc } = state
  const block = blockOf(state, number, !forItem)
  if (!block) return { first: number, last: number }
  if (!forItem || !block.item) return block
  // Um item vai até o primeiro filho: dá para soltar entre os dois.
  const own = itemsAt(state, doc.line(number)).pop()!
  for (let child = own.firstChild; child; child = child.nextSibling) {
    if (!LISTS.test(child.name)) continue
    const start = doc.lineAt(child.from).number
    if (start > block.first && number < start) return { first: block.first, last: start - 1 }
    break
  }
  return block
}

function around(state: EditorState, block: Block, after: number): { before: Line | null; next: Line | null } {
  const { doc } = state
  const front = frontmatterEnd(state)
  const skip = (n: number) => (n >= block.first && n <= block.last) || blank(doc.line(n))
  let [up, down] = [after, after + 1]
  while (up > 0 && skip(up)) up--
  while (down <= doc.lines && skip(down)) down++
  const before = up > 0 ? doc.line(up) : null
  return { before: before && (!front || before.from > front) ? before : null, next: down <= doc.lines ? doc.line(down) : null }
}

/** O que dá para fazer num espaço: os níveis de lista em que um item cabe. */
export function gapAt(state: EditorState, block: Block, after: number): Gap {
  const { doc } = state
  if (!block.item) return { after, indents: [{ text: '', pos: -1 }] }
  const { before, next } = around(state, block, after)
  const start = (line: Line): Indent => ({ text: indentOf(line.text), pos: line.from + indentOf(line.text).length })
  const below = next && kindAt(state, next) === 'item' ? start(next) : null
  const least = below ? widthOf(below.text) : 0
  const indents: Indent[] = []
  if (before && kindAt(state, before) === 'item') {
    const chain = itemsAt(state, before).map((item) => doc.lineAt(item.from))
    for (const line of chain) if (widthOf(indentOf(line.text)) >= least) indents.push(start(line))
    const parent = chain[chain.length - 1]
    const mark = parent && /^(\s*)((?:[-*+]|\d+[.)])\s+)(\[.\]\s+)?/.exec(parent.text)
    if (mark) {
      // Um filho a mais, com tabulação se a nota já usa.
      const tabs = mark[1].includes('\t') || /(^|\n)\t+([-*+]|\d+[.)])\s/.test(doc.sliceString(0, 100_000))
      indents.push({ text: mark[1] + (tabs ? '\t' : ' '.repeat(mark[2].length)), pos: parent.from + mark[0].length })
    }
  }
  if (below && !indents.some(({ text }) => widthOf(text) === least)) indents.unshift(below)
  return { after, indents: indents.length ? indents : [{ text: '', pos: -1 }] }
}

/** Duas partes seguidas viram uma só, ou mudam de sentido, sem uma linha vazia entre elas? */
const mustSplit = (a: Kind, b: Kind) => a !== 'heading' && b !== 'heading' && (a !== b || a === 'other')

const ORDERED = /^(\s*)(\d{1,9})([.)])(?=\s|$)/
/** As linhas dos itens numerados da mesma lista. */
function siblings(doc: Text, number: number): number[] {
  const own = ORDERED.exec(doc.line(number).text)
  if (!own) return []
  const level = widthOf(own[1])
  const out = [number]
  for (const step of [-1, 1])
    for (let n = number + step; n >= 1 && n <= doc.lines; n += step) {
      const line = doc.line(n)
      if (blank(line) || widthOf(indentOf(line.text)) > level) continue
      const item = ORDERED.exec(line.text)
      if (!item || widthOf(item[1]) !== level || item[3] !== own[3]) break
      out.push(n)
    }
  return out.sort((a, b) => a - b)
}
const numberIn = (doc: Text, n: number) => Number(ORDERED.exec(doc.line(n).text)![2])

function renumber(doc: Text, lines: number[], start: number): { from: number; to: number; insert: string }[] {
  const old = lines.map((n) => numberIn(doc, n))
  return lines.flatMap((n, i) => {
    if (old[i] === start + i) return []
    const line = doc.line(n)
    const from = line.from + indentOf(line.text).length
    return [{ from, to: from + String(ORDERED.exec(line.text)![2]).length, insert: String(start + i) }]
  })
}

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(?=\s|$)/
/** A marca da lista em que o item entra. Com outra marca, ele começaria uma lista nova no meio dela. */
function markAt({ before, next }: { before: Line | null; next: Line | null }, doc: Text, block: Block, level: number): string | null {
  for (const [start, step] of [
    [before?.number, -1],
    [next?.number, 1]
  ])
    for (let n = start ?? 0; n >= 1 && n <= doc.lines; n += step!) {
      const line = doc.line(n)
      if (blank(line) || (n >= block.first && n <= block.last) || widthOf(indentOf(line.text)) > level) continue
      const item = ITEM.exec(line.text)
      if (item && widthOf(item[1]) === level) return item[2]
      break
    }
  return null
}

/** As mudanças para levar um bloco a um espaço, e onde ele fica. null: já está lá. */
export function moveBlock(state: EditorState, block: Block, gap: { after: number; indent: string }): { changes: ChangeSet; from: number; to: number } | null {
  const { doc } = state
  const [first, last] = [doc.line(block.first), doc.line(block.last)]
  const { before, next } = around(state, block, gap.after)
  const here = around(state, block, block.first - 1)

  const old = indentOf(first.text)
  let text = doc.sliceString(first.from, last.to)
  if (block.item) {
    const mark = markAt({ before, next }, doc, block, widthOf(gap.indent))
    // Os filhos acompanham uma marca mais larga, como 1. no lugar de -.
    let extra = ''
    text = text
      .split('\n')
      .map((line) => {
        if (!line.trim()) return line
        const rest = line.startsWith(old) ? line.slice(old.length) : line.trimStart()
        const own = ITEM.exec(rest)
        if (!own || own[1]) return gap.indent + (rest.startsWith('\t') ? '' : extra) + rest
        const kept = !mark || (/\d/.test(mark) ? own[2].endsWith(mark.slice(-1)) && /\d/.test(own[2]) : own[2] === mark)
        const next = kept ? own[2] : mark
        extra = ' '.repeat(Math.max(0, next.length - own[2].length))
        return gap.indent + next + rest.slice(own[2].length)
      })
      .join('\n')
  }

  const changes: ChangeSpec[] = []
  let at: number
  let lead = ''
  if (before?.number === here.before?.number && next?.number === here.next?.number) {
    if (text === doc.sliceString(first.from, last.to)) return null
    changes.push({ from: (at = first.from), to: last.to, insert: text })
  } else {
    // Tira do lugar antigo, com uma das linhas vazias em volta.
    const up = block.first > 1 ? doc.line(block.first - 1) : null
    const down = block.last < doc.lines ? doc.line(block.last + 1) : null
    const openUp = !up || !here.before || blank(up)
    const openDown = !down || blank(down)
    if (!down) {
      const keep = up && blank(up) && here.before && block.first > 2 ? doc.line(block.first - 2) : up
      changes.push({ from: keep ? keep.to : first.from, to: last.to })
    } else if (openUp && blank(down)) {
      if (down.number < doc.lines) changes.push({ from: first.from, to: down.to + 1 })
      else changes.push({ from: up && blank(up) ? up.from : first.from, to: down.from })
    } else {
      const split = !openUp && !openDown && mustSplit(kindAt(state, up!), kindAt(state, down))
      changes.push({ from: first.from, to: down.from, insert: split ? '\n' : '' })
    }

    // Põe no lugar novo. Entre itens da mesma lista, não há linha vazia.
    const [kindUp, kindDown] = [before && kindAt(state, before), next && kindAt(state, next)]
    const [kindFirst, kindLast] = [kindAt(state, first), kindAt(state, last)]
    const open = before && next ? next.number - before.number > 1 : openUp && openDown
    const joinUp = kindUp === 'item' && kindFirst === 'item' && !(open && kindDown === 'item')
    const joinDown = kindDown === 'item' && kindLast === 'item' && !(open && kindUp === 'item')
    const splitUp = !!kindUp && !joinUp && (open || mustSplit(kindUp, kindFirst))
    const splitDown = !!kindDown && !joinDown && (open || mustSplit(kindLast, kindDown))
    // Num espaço de várias linhas vazias, fica do lado em que foi solto.
    const nearNext = open && !!next && (joinDown ? !joinUp : !joinUp && !!before && next.number - before.number > 2 && gap.after === next.number - 1)
    if (next && (!before || nearNext)) {
      at = next.from
      changes.push({ from: at, insert: `${text}\n${splitDown ? '\n' : ''}` })
    } else {
      at = before!.to
      lead = `\n${splitUp ? '\n' : ''}`
      changes.push({ from: at, insert: `${lead}${text}${before && next && !open && splitDown ? '\n' : ''}` })
    }
  }

  let set = state.changes(changes)
  let from = set.mapPos(at, -1) + lead.length
  if (block.item) {
    const moved = set.apply(doc)
    const number = moved.lineAt(from).number
    const list = siblings(doc, block.first)
    const start = Math.min(...list.map((n) => numberIn(doc, n)))
    const back = set.invertedDesc
    const originally = (n: number) => list.includes(doc.lineAt(back.mapPos(moved.line(n).from)).number)
    const fixes = new Map<number, ChangeSpec>()
    const end = moved.lineAt(from + text.length).number
    const fix = (lines: number[], from: number) => {
      // Quem numera tudo igual, como 1. 1. 1., continua assim.
      const old = lines.filter((n) => n < number || n > end).map((n) => numberIn(moved, n))
      const same = old.length > 1 && old.every((n) => n === old[0])
      const wanted = same ? lines.flatMap((n) => renumber(moved, [n], old[0])) : renumber(moved, lines, from)
      for (const change of wanted) fixes.set(change.from, change)
    }
    const now = siblings(moved, number)
    const others = now.filter((n) => n < number || n > end)
    fix(now, !others.length ? 1 : others.some(originally) ? start : Math.min(...others.map((n) => numberIn(moved, n))))
    // A lista de onde ele saiu.
    const rest = list.find((n) => n < block.first || n > block.last)
    if (rest) {
      const left = siblings(moved, moved.lineAt(set.mapPos(doc.line(rest).to, -1)).number)
      if (!left.includes(number)) fix(left, start)
    }
    const numbers = moved.length ? state.update({ changes: set }).state.changes([...fixes.values()]) : null
    if (numbers) {
      from = numbers.mapPos(from, -1)
      set = set.compose(numbers)
    }
  }
  return { changes: set, from, to: from + text.length }
}
