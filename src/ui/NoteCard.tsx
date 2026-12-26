/** O conteúdo de uma página dentro de um cartão, igual no canvas e na timeline. */
import { createContext, useContext, useMemo } from 'react'
import type { Attach } from '../editor/attachments'
import type { Suggestions } from '../editor/complete'
import type { PreviewOptions } from '../editor/live-preview'
import { coverOf, splitNote } from '../vault/cover'
import { plain, titleOf } from '../vault/names'
import type { Property } from '../vault/properties'
import { CheckIcon, DateIcon, ListIcon, NumberIcon, TagIcon, TextIcon } from './icons'
import { renderMarkdown } from './render-markdown'
import { Tag } from './Tag'

export interface EditorTools {
  preview: PreviewOptions
  suggest: Suggestions
  attach: Attach
}
export const ToolsContext = createContext<EditorTools | null>(null)

const ICONS = { text: TextIcon, list: ListIcon, number: NumberIcon, check: CheckIcon, date: DateIcon, other: TextIcon }
const withoutLinks = (text: string) => text.replace(/!?\[\[(?:[^\]|\n]*\|)?([^\]\n]+)\]\]/g, '$1')

function PropertyValue({ item: { key, type, value } }: { item: Property }) {
  if (type === 'check') return <input type="checkbox" checked={value === true} readOnly tabIndex={-1} aria-label={key} />
  if (type === 'other') return <span className="muted">Abra a nota para ver</span>
  if (value === null || value === '' || (Array.isArray(value) && !value.length)) return <span className="muted">Vazio</span>
  if (Array.isArray(value))
    return (
      <span className={key === 'tags' ? 'card-tags' : 'card-list'}>
        {value.map((text, i) => (key === 'tags' ? <Tag key={i} text={text} /> : <span key={i}>{withoutLinks(text)}</span>))}
      </span>
    )
  return <span>{type === 'date' ? String(value).split('-').reverse().join('/') : withoutLinks(String(value))}</span>
}

/** A nota como no Obsidian: capa, nome, propriedades e texto. */
export function Note({ path, text }: { path: string; text: string }) {
  const { preview } = useContext(ToolsContext)!
  const name = titleOf(path)
  const { items, cover, html } = useMemo(() => {
    const { items, body } = splitNote(text)
    // Um título igual ao nome da nota apareceria duas vezes.
    const heading = /^\s*# +(.+?)[ \t]*(?:\r?\n|$)/.exec(body)
    const rest = heading && plain(heading[1]) === plain(name) ? body.slice(heading[0].length) : body
    return { items: items ?? [], cover: coverOf(items ?? []), html: renderMarkdown(rest) }
  }, [text, name])
  const url = cover && preview.imageUrl(cover.target)
  const shown = items.filter((item) => item.key !== cover?.key)
  return (
    <div className="card-body">
      {url && <img className="card-cover" src={url} alt="" draggable={false} />}
      <h1 className="card-title" title="Dois cliques abrem a nota em outra aba">
        {name}
      </h1>
      {shown.length > 0 && (
        <div className="card-props">
          <strong>Propriedades</strong>
          <dl>
            {shown.map((item) => {
              const Icon = item.key === 'tags' ? TagIcon : ICONS[item.type]
              return (
                <div key={item.key}>
                  <dt>
                    <Icon />
                    <span className="ellipsis">{item.key}</span>
                  </dt>
                  <dd>
                    <PropertyValue item={item} />
                  </dd>
                </div>
              )
            })}
          </dl>
        </div>
      )}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}
