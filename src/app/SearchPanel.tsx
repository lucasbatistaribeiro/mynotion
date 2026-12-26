import { useEffect, useState } from 'react'
import { platform, type SearchResult } from '../platform'
import { Hint } from '../ui/messages'

const Snippet = ({ text }: { text: string }) => (
  <span className="snippet">
    {text.split(/(\u0001[^\u0002]*\u0002)/).map((part, i) =>
      part.startsWith('\u0001') ? <mark key={i}>{part.slice(1, -1)}</mark> : part
    )}
  </span>
)

interface Props {
  query: string
  onQuery(query: string): void
  indexing: boolean
  onOpen(path: string, newTab: boolean): void
}

export function SearchPanel({ query, onQuery, indexing, onOpen }: Props) {
  const [result, setResult] = useState<SearchResult | null>(null)

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      platform.search(query).then(
        (found) => active && setResult(found),
        () => active && setResult(null)
      )
    }, 80)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, indexing])

  return (
    <div className="search">
      <input
        autoFocus
        type="search"
        placeholder="Buscar texto ou #tag"
        aria-label="Buscar no cofre"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
      />
      {indexing && <Hint>O cofre ainda está sendo indexado. A busca pode estar incompleta.</Hint>}
      {query && result && (
        <Hint data-query={query}>
          {result.hits.length === 50 ? '50 melhores resultados' : `${result.hits.length} resultados`}, em {result.ms.toFixed(1)} ms
        </Hint>
      )}
      <div className="results">
        {result?.hits.map((hit) => (
          <button key={hit.path} className="result" onClick={(event) => onOpen(hit.path, event.ctrlKey)}
            onAuxClick={(event) => event.button === 1 && onOpen(hit.path, true)}
          >
            <strong>{hit.path.replace(/^.*\//, '').replace(/\.md$/i, '')}</strong>
            <Snippet text={hit.snippet} />
          </button>
        ))}
      </div>
    </div>
  )
}
