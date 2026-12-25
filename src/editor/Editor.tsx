import { useEffect, useRef } from 'react'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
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

export function Editor({ file, preview }: { file: OpenFile; preview: PreviewOptions }) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(preview)
  latest.current = preview

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: file.text,
        extensions: [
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
            openLink: (target) => latest.current.openLink(target)
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) file.edit(() => view.state.doc.toString())
          })
        ]
      })
    })
    // Numa nota nova, o título é escrito primeiro.
    if (!document.activeElement?.closest('.name-input')) view.focus()
    return () => {
      void file.flush()
      view.destroy()
    }
  }, [file])

  return <div className="editor" ref={host} />
}
