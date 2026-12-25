import { useEffect, useState } from 'react'
import { platform, type SearchResult } from '../platform'

const Snippet = ({ text }: { text: string }) => (
  <span className="snippet">
    {text.split(/(\u0001[^\u0002]*\u0002)/).map((part, i) =>
      part.startsWith('\u0001') ? <mark key={i}>{part.slice(1, -1)}</mark> : part
    )}
  </span>
)

export function SearchPanel({ indexing, onOpen }: { indexing: boolean; onOpen(path: string): void }) {
  const [query, setQuery] = useState('')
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
        placeholder="Buscar no cofre"
        aria-label="Buscar no cofre"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {indexing && <p className="hint">O cofre ainda está sendo indexado. A busca pode estar incompleta.</p>}
      {query && result && (
        <p className="hint" data-query={query}>
          {result.hits.length === 50 ? '50 melhores resultados' : `${result.hits.length} resultados`}, em {result.ms.toFixed(1)} ms
        </p>
      )}
      <div className="results">
        {result?.hits.map((hit) => (
          <button key={hit.path} className="result" onClick={() => onOpen(hit.path)}>
            <strong>{hit.path.replace(/^.*\//, '').replace(/\.md$/i, '')}</strong>
            <Snippet text={hit.snippet} />
          </button>
        ))}
      </div>
    </div>
  )
}
