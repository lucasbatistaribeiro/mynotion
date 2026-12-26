import { useEffect, useState } from 'react'
import { platform, type TagCount } from '../platform'
import { folderOf, isNote, titleOf } from '../vault/names'
import type { Heading } from '../vault/outline'
import { VirtualList } from '../ui/VirtualList'
import { Hint } from '../ui/messages'

export const RIGHT_VIEWS = { links: 'Links inversos', outline: 'Sumário', tags: 'Tags' }
export type RightView = keyof typeof RIGHT_VIEWS

const order = new Intl.Collator('pt-BR', { numeric: true })

interface Props {
  view: RightView
  onView(view: RightView): void
  /** O arquivo aberto, ou null. */
  path: string | null
  backlinks: string[]
  headings: Heading[]
  /** Muda quando o índice muda. */
  version: unknown
  onOpen(path: string, newTab: boolean): void
  onHeading(heading: Heading): void
  onTag(tag: string): void
}

export function RightPanel({ view, onView, path, backlinks, headings, version, onOpen, onHeading, onTag }: Props) {
  const [tags, setTags] = useState<TagCount[]>([])
  useEffect(() => {
    if (view !== 'tags') return
    let active = true
    platform.tags().then((list) => active && setTags(list.sort((a, b) => order.compare(a.tag, b.tag))), () => {})
    return () => {
      active = false
    }
  }, [view, version])

  const top = headings.reduce((least, heading) => Math.min(least, heading.level), 6)
  const onNote = isNote(path ?? '')
  return (
    <>
      <nav>
        {(Object.keys(RIGHT_VIEWS) as RightView[]).map((key) => (
          <button key={key} aria-pressed={view === key} onClick={() => onView(key)}>
            {RIGHT_VIEWS[key]}
          </button>
        ))}
      </nav>
      {view === 'links' &&
        (backlinks.length ? (
          <VirtualList
            items={backlinks}
            rowHeight={46}
            render={(source) => (
              <button
                key={source}
                className="item two"
                title={source}
                onClick={(event) => onOpen(source, event.ctrlKey)}
                onAuxClick={(event) => event.button === 1 && onOpen(source, true)}
              >
                <span className="ellipsis">{titleOf(source)}</span>
                <small className="ellipsis">{folderOf(source) || 'Raiz do cofre'}</small>
              </button>
            )}
          />
        ) : (
          <Hint>{path ? 'Nenhuma nota tem link para esta.' : 'Abra uma nota para ver quem tem link para ela.'}</Hint>
        ))}
      {view === 'outline' &&
        (onNote && headings.length ? (
          <VirtualList
            items={headings}
            rowHeight={28}
            render={(heading) => (
              <button
                key={heading.pos}
                className="item"
                style={{ paddingLeft: 10 + (heading.level - top) * 14 }}
                title={heading.text}
                onClick={() => onHeading(heading)}
              >
                <span className="ellipsis">{heading.text}</span>
              </button>
            )}
          />
        ) : (
          <Hint>{onNote ? 'Esta nota não tem títulos.' : 'Abra uma nota para ver os títulos dela.'}</Hint>
        ))}
      {view === 'tags' &&
        (tags.length ? (
          <VirtualList
            items={tags}
            rowHeight={28}
            render={({ tag, count }) => (
              <button key={tag} className="item" title={`Buscar #${tag}`} onClick={() => onTag(tag)}>
                <span className="ellipsis">#{tag}</span>
                <small>{count}</small>
              </button>
            )}
          />
        ) : (
          <Hint>Nenhuma nota tem tags.</Hint>
        ))}
    </>
  )
}
