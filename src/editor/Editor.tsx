import { useLayoutEffect, useRef } from 'react'
import { defaultKeymap, history, historyField, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState, type Extension, type StateEffect } from '@codemirror/state'
import { drawSelection, EditorView, keymap } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import type { OpenFile } from '../vault/open-file'
import { livePreview, type PreviewOptions } from './live-preview'
import { wikiLink } from './wiki-link'

const style = HighlightStyle.define([
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, fontFamily: 'var(--mono)' },
  { tag: tags.processingInstruction, color: 'var(--muted)' }
])

export interface EditorHandle {
  text(): string
  /** Leva o cursor para uma posição e a põe no alto da tela. */
  goTo(pos: number): void
}

interface Memory {
  state: { doc: string; selection: { main: number; ranges: { anchor: number; head: number }[] } }
  scroll: StateEffect<unknown>
}

/** Volta com cursor e desfazer. Se o arquivo mudou no disco, só com o cursor. */
function restoreState(file: OpenFile, extensions: Extension): EditorState {
  const memory = file.memory.view as Memory | undefined
  if (!memory) return EditorState.create({ doc: file.text, extensions })
  if (file.dirty || memory.state.doc === file.text) return EditorState.fromJSON(memory.state, { extensions }, { history: historyField })
  const { main, ranges } = memory.state.selection
  const text = file.text
  return EditorState.create({ doc: text, extensions, selection: { anchor: Math.min(ranges[main].head, text.length) } })
}

interface Props {
  file: OpenFile
  preview: PreviewOptions
  onReady(handle: EditorHandle | null): void
  onEdit(): void
}

export function Editor({ file, preview, onReady, onEdit }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef({ ...preview, onReady, onEdit })
  latest.current = { ...preview, onReady, onEdit }

  // Antes de a tela mudar, enquanto a rolagem ainda pode ser lida.
  useLayoutEffect(() => {
    const view: EditorView = new EditorView({
      parent: host.current!,
      scrollTo: (file.memory.view as Memory | undefined)?.scroll,
      state: restoreState(file, [
          history(),
          drawSelection(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ spellcheck: 'false', 'aria-label': 'Texto da nota' }),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          markdown({ base: markdownLanguage, extensions: wikiLink }),
          syntaxHighlighting(style),
          livePreview({
            imageUrl: (target) => latest.current.imageUrl(target),
            linkExists: (target) => latest.current.linkExists(target),
            openLink: (target, newTab) => latest.current.openLink(target, newTab)
          }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return
            file.edit(() => view.state.doc.toString())
            latest.current.onEdit()
          })
      ])
    })
    latest.current.onReady({
      text: () => view.state.doc.toString(),
      goTo(pos) {
        const anchor = Math.min(pos, view.state.doc.length)
        view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'start' }) })
        view.focus()
      }
    })
    // Numa nota nova, o título é escrito primeiro.
    if (!document.activeElement?.closest('.name-input')) view.focus()
    return () => {
      latest.current.onReady(null)
      file.memory.view = { state: view.state.toJSON({ history: historyField }), scroll: view.scrollSnapshot() } satisfies Memory
      void file.flush()
      view.destroy()
    }
  }, [file])

  return <div className="editor" ref={host} />
}
