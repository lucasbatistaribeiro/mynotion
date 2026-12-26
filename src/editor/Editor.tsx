import { useEffect, useLayoutEffect, useRef } from 'react'
import { currentCompletions } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyField, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState, type Extension, Prec, type StateEffect } from '@codemirror/state'
import { drawSelection, EditorView, keymap, tooltips } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import type { Editable } from '../vault/open-file'
import { addBlock } from './add-block'
import { type Attach, attachments, chooseFiles } from './attachments'
import { type Suggestions, suggestions } from './complete'
import { formatBar } from './format-bar'
import { links } from './links'
import { livePreview, type PreviewOptions, refresh } from './live-preview'
import { marks } from './marks'
import type { PageHead } from './PageTitle'
import { chooseCover, propertiesPanel, refreshPage, startAdding, withBody } from './properties-panel'
import { tables } from './table'
import { wikiLink } from './wiki-link'

const style = HighlightStyle.define([
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, fontFamily: 'var(--mono)' },
  { tag: tags.processingInstruction, color: 'var(--muted)' }
])

export interface EditorHandle {
  file: Editable
  text(): string
  /** Leva o cursor para uma posição e a põe no alto da tela. */
  goTo(pos: number): void
  addProperty(): void
  /** Escolhe a imagem da capa. */
  addCover(): void
}

interface Memory {
  state: { doc: string; selection: { main: number; ranges: { anchor: number; head: number }[] } }
  scroll: StateEffect<unknown>
}

/** Volta com cursor e desfazer. Se o arquivo mudou no disco, só com o cursor. */
function restoreState(file: Editable, extensions: Extension): EditorState {
  const memory = file.memory.view as Memory | undefined
  const text = withBody(file.text)
  if (!memory) return EditorState.create({ doc: text, extensions })
  if (file.dirty || memory.state.doc === text) return EditorState.fromJSON(memory.state, { extensions }, { history: historyField })
  const { main, ranges } = memory.state.selection
  return EditorState.create({ doc: text, extensions, selection: { anchor: Math.min(ranges[main].head, text.length) } })
}

interface Props {
  file: Editable
  /** O nome no topo da página. */
  page?: PageHead
  preview: PreviewOptions
  suggest: Suggestions
  attach: Attach
  onReady?(handle: EditorHandle | null): void
  onEdit?(): void
  /** Dentro de um cartão: Esc sai, e as sugestões não são cortadas pela borda. */
  onLeave?(): void
}

export function Editor({ file, page, preview, suggest, attach, onReady, onEdit, onLeave }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const current = useRef<EditorView | null>(null)
  const latest = useRef({ ...preview, page, suggest, attach, onReady, onEdit, onLeave })
  latest.current = { ...preview, page, suggest, attach, onReady, onEdit, onLeave }

  // Antes de a tela mudar, enquanto a rolagem ainda pode ser lida.
  useLayoutEffect(() => {
    const attachFile: Attach = (item) => latest.current.attach(item)
    const suggest: Suggestions = {
      paths: (text, embed) => latest.current.suggest.paths(text, embed),
      linkTo: (path) => latest.current.suggest.linkTo(path),
      headings: (target) => latest.current.suggest.headings(target),
      tags: () => latest.current.suggest.tags()
    }
    const preview: PreviewOptions = {
      imageUrl: (target) => latest.current.imageUrl(target),
      linkExists: (target) => latest.current.linkExists(target),
      openLink: (target, newTab) => latest.current.openLink(target, newTab)
    }
    /** O que vale para a nota e para cada célula de tabela. */
    const writing: Extension = [marks, formatBar, links(preview), syntaxHighlighting(style), attachments(attachFile)]
    // Numa célula não há outros blocos, então não há menu /.
    const cell: Extension = [suggestions(suggest), writing, livePreview({ ...preview, cell: [] })]
    const state = restoreState(file, [
      history(),
      drawSelection(),
      EditorView.lineWrapping,
      // Só vale se a verificação estiver ligada nas configurações.
      EditorView.contentAttributes.of({ spellcheck: 'true', 'aria-label': 'Texto da nota' }),
      onLeave
        ? [
            tooltips({ parent: document.body }),
            // Vem antes das sugestões, que também usam Esc, mas deixa para elas quando estão na tela.
            Prec.highest(
              keymap.of([
                {
                  key: 'Escape',
                  run(view) {
                    if (currentCompletions(view.state).length) return false
                    latest.current.onLeave?.()
                    return true
                  }
                }
              ])
            )
          ]
        : addBlock,
      // Antes dos atalhos padrão, que usam Tab e Ctrl+I para outras coisas.
      suggestions(
        suggest,
        { attach: (view) => chooseFiles(view, attachFile), addProperty: startAdding, addCover: chooseCover }
      ),
      tables,
      writing,
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      markdown({ base: markdownLanguage, extensions: wikiLink }),
      propertiesPanel({
        page: page && (() => latest.current.page!),
        tags: () => latest.current.suggest.tags(), imageUrl: (target) => latest.current.imageUrl(target), attach: attachFile
      }),
      livePreview({ ...preview, cell }),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return
        file.edit(() => update.view.state.doc.toString())
        latest.current.onEdit?.()
      })
    ])
    const view = new EditorView({
      parent: host.current!,
      scrollTo: (file.memory.view as Memory | undefined)?.scroll,
      // Tira o cursor de dentro das propriedades, que o painel esconde.
      state: state.update({ selection: state.selection }).state
    })
    current.current = view
    latest.current.onReady?.({
      file,
      text: () => view.state.doc.toString(),
      goTo(pos) {
        const anchor = Math.min(pos, view.state.doc.length)
        view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'start' }) })
        view.focus()
      },
      addProperty: () => startAdding(view),
      addCover: () => chooseCover(view)
    })
    // Numa nota nova, o título é escrito primeiro.
    if (!latest.current.page?.editing && !document.activeElement?.closest('.name-input')) view.focus()
    return () => {
      latest.current.onReady?.(null)
      file.memory.view = { state: view.state.toJSON({ history: historyField }), scroll: view.scrollSnapshot() } satisfies Memory
      void file.flush()
      view.destroy()
      current.current = null
    }
  }, [file])
  useEffect(() => current.current?.dispatch({ effects: refresh.of(null) }), [preview])
  useEffect(() => current.current?.dispatch({ effects: refreshPage.of(null) }), [page?.name, page?.editing, page?.coversHidden])

  return <div className={page ? 'editor page' : 'editor'} ref={host} />
}
