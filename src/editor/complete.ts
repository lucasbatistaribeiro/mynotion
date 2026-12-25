/** Sugestões ao digitar: / para inserir, [[ para links e # para tags. */
import { acceptCompletion, autocompletion, type Completion, type CompletionContext, type CompletionResult, startCompletion } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import type { EditorState, Extension } from '@codemirror/state'
import { type EditorView, keymap } from '@codemirror/view'
import { folderOf, plain, titleOf } from '../vault/names'

export interface Suggestions {
  /** Caminhos do cofre que combinam com o texto. Com embed, também imagens. */
  paths(text: string, embed: boolean): string[]
  /** O menor texto que leva a este arquivo. */
  linkTo(path: string): string
  /** Títulos da nota de destino. Sem nome, os da nota aberta. */
  headings(target: string): Promise<string[]>
  tags(): Promise<string[]>
}
export interface SlashActions {
  attach(view: EditorView): void
  addProperty(view: EditorView): void
  addCover(view: EditorView): void
}

const inCode = (state: EditorState, pos: number) => {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node.parent; node = node.parent) {
    if (/Code/.test(node.name)) return true
  }
  return false
}

/** Troca o que foi digitado pelo link e fecha os colchetes, sem repetir os que já estão lá. */
const insertLink = (text: string, close: boolean) => (view: EditorView, _: Completion, from: number, to: number) => {
  const closed = view.state.sliceDoc(to, to + 2) === ']]'
  const insert = close && !closed ? `${text}]]` : text
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + text.length + (close ? 2 : 0) },
    userEvent: 'input.complete'
  })
}

const linkSource =
  (options: Suggestions) =>
  async (context: CompletionContext): Promise<CompletionResult | null> => {
    const match = context.matchBefore(/!?\[\[[^[\]\n|]*/)
    if (!match || inCode(context.state, context.pos)) return null
    const embed = match.text.startsWith('!')
    const typed = match.text.slice(embed ? 3 : 2)
    const hash = typed.indexOf('#')
    if (hash >= 0) {
      const wanted = plain(typed.slice(hash + 1).trim())
      const found = (await options.headings(typed.slice(0, hash))).filter((text) => plain(text).includes(wanted))
      return {
        from: context.pos - (typed.length - hash - 1),
        filter: false,
        options: found.slice(0, 50).map((label) => ({ label, apply: insertLink(label.replace(/[[\]|#^]/g, ' ').trim(), true) }))
      }
    }
    return {
      from: context.pos - typed.length,
      filter: false,
      options: options.paths(typed, embed).map((path) => ({
        label: /\.(canvas|timeline)$/i.test(path) ? path.replace(/^.*\//, '') : titleOf(path),
        detail: folderOf(path),
        apply: insertLink(options.linkTo(path), true)
      }))
    }
  }

const tagSource =
  (options: Suggestions) =>
  async (context: CompletionContext): Promise<CompletionResult | null> => {
    const match = context.matchBefore(/(?:^|\s)#[\p{L}\p{N}_/-]+/u)
    if (!match || inCode(context.state, context.pos)) return null
    const typed = match.text.slice(match.text.indexOf('#') + 1)
    const wanted = plain(typed)
    const found = (await options.tags()).filter((tag) => plain(tag).includes(wanted) && tag !== typed.toLowerCase())
    found.sort((a, b) => Number(plain(b).startsWith(wanted)) - Number(plain(a).startsWith(wanted)))
    return { from: context.pos - typed.length, filter: false, options: found.slice(0, 50).map((label) => ({ label })) }
  }

const PREFIX = /^(\s*)(?:#{1,6} |[-*+] (?:\[[ xX]\] )?|\d+[.)] |> )?/

/** Troca o começo da linha: vira título, lista ou citação. */
function setPrefix(view: EditorView, from: number, to: number, prefix: string) {
  const line = view.state.doc.lineAt(from)
  const [all, indent] = PREFIX.exec(line.text)!
  const end = Math.min(line.from + all.length, from)
  view.dispatch({
    changes: [
      { from: line.from + indent.length, to: Math.max(end, line.from + indent.length), insert: prefix },
      { from, to }
    ],
    userEvent: 'input.complete'
  })
}

/** Insere um bloco numa linha só dele. | marca onde fica o cursor. */
function insertBlock(view: EditorView, from: number, to: number, block: string) {
  const { doc } = view.state
  const line = doc.lineAt(from)
  const before = line.text.slice(0, from - line.from).trim() ? '\n\n' : ''
  const start = before ? from : line.from
  const after = doc.sliceString(to, line.to).trim() ? '\n\n' : ''
  const cursor = block.indexOf('¦')
  view.dispatch({
    changes: { from: start, to, insert: before + block.replace('¦', '') + after },
    selection: { anchor: start + before.length + (cursor < 0 ? block.length : cursor) },
    scrollIntoView: true,
    userEvent: 'input.complete'
  })
}

const today = () => new Intl.DateTimeFormat('sv-SE').format(new Date())

type Run = (view: EditorView, from: number, to: number) => void
const prefix = (text: string): Run => (view, from, to) => setPrefix(view, from, to, text)
const block = (text: string): Run => (view, from, to) => insertBlock(view, from, to, text)
const text = (insert: string | (() => string)): Run => (view, from, to) => {
  const value = typeof insert === 'string' ? insert : insert()
  view.dispatch({ changes: { from, to, insert: value }, selection: { anchor: from + value.length }, userEvent: 'input.complete' })
}

const slashItems = (actions: SlashActions): { label: string; detail?: string; words?: string; run: Run }[] => [
  { label: 'Título 1', detail: '#', words: 'h1 cabeçalho', run: prefix('# ') },
  { label: 'Título 2', detail: '##', words: 'h2 cabeçalho', run: prefix('## ') },
  { label: 'Título 3', detail: '###', words: 'h3 cabeçalho', run: prefix('### ') },
  { label: 'Lista', detail: '-', words: 'marcadores', run: prefix('- ') },
  { label: 'Lista numerada', detail: '1.', run: prefix('1. ') },
  { label: 'Lista de tarefas', detail: '- [ ]', words: 'afazeres todo', run: prefix('- [ ] ') },
  { label: 'Citação', detail: '>', run: prefix('> ') },
  { label: 'Tabela', run: block('| Coluna 1 | Coluna 2 |\n| --- | --- |\n| ¦ |  |\n') },
  { label: 'Código', detail: '```', words: 'bloco', run: block('```\n¦\n```') },
  { label: 'Linha divisória', detail: '---', words: 'separador', run: block('---\n\n¦') },
  {
    label: 'Link para uma nota',
    detail: '[[',
    run: (view, from, to) => {
      text('[[')(view, from, to)
      startCompletion(view)
    }
  },
  {
    label: 'Imagem ou arquivo',
    words: 'anexo foto pdf',
    run: (view, from, to) => {
      text('')(view, from, to)
      actions.attach(view)
    }
  },
  {
    label: 'Propriedade',
    words: 'metadados tags',
    run: (view, from, to) => {
      text('')(view, from, to)
      actions.addProperty(view)
    }
  },
  {
    label: 'Capa da página',
    words: 'imagem banner',
    run: (view, from, to) => {
      text('')(view, from, to)
      actions.addCover(view)
    }
  },
  { label: 'Data de hoje', run: text(today) }
]

const slashSource = (actions: SlashActions) => {
  const items = slashItems(actions).map((item) => ({ ...item, search: plain(`${item.label} ${item.words ?? ''}`) }))
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/(?:^|\s)\/[\p{L}\p{N}]*/u)
    if (!match || inCode(context.state, context.pos)) return null
    const typed = match.text.slice(match.text.indexOf('/') + 1)
    const found = items.filter((item) => item.search.split(' ').some((word) => word.startsWith(plain(typed))) || item.search.startsWith(plain(typed)))
    return {
      from: context.pos - typed.length - 1,
      filter: false,
      options: found.map(({ label, detail, run }) => ({ label, detail, apply: (view, _, from, to) => run(view, from, to) }))
    }
  }
}

export const suggestions = (options: Suggestions, actions: SlashActions): Extension => [
  autocompletion({ override: [slashSource(actions), linkSource(options), tagSource(options)], icons: false, maxRenderedOptions: 50 }),
  keymap.of([{ key: 'Tab', run: acceptCompletion }])
]
