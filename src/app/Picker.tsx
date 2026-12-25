import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import type { FileEntry } from '../platform'
import { baseOf, folderOf, nameProblem, plain, titleOf } from '../vault/names'

export interface Choice {
  key: string
  label: ReactNode
  detail?: string
  run(newTab: boolean): void
}

/** Campo com uma lista: setas escolhem, Enter confirma, Esc fecha. */
function Picker({ label, choices, onQuery, onClose }: { label: string; choices: Choice[]; onQuery(query: string): void; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [at, setAt] = useState(0)
  useEffect(() => void box.current!.showModal(), [])
  useEffect(() => void box.current!.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }), [at])
  const choose = (choice: Choice | undefined, newTab: boolean) => {
    if (!choice) return
    // Fecha antes, para o foco ir para onde a ação levar.
    box.current!.close()
    choice.run(newTab)
  }
  return (
    <dialog ref={box} className="picker" aria-label={label} onClose={onClose} onClick={(event) => event.target === box.current && box.current.close()}>
      <input
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="escolhas"
        aria-activedescendant={choices[at] && `escolha-${at}`}
        aria-label={label}
        placeholder={label}
        spellCheck={false}
        onChange={(event) => {
          setAt(0)
          onQuery(event.target.value)
        }}
        onKeyDown={(event) => {
          const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
          if (step && choices.length) setAt((at + step + choices.length) % choices.length)
          else if (event.key === 'Enter' && !event.nativeEvent.isComposing) choose(choices[at], event.ctrlKey)
          else return
          event.preventDefault()
        }}
      />
      <div className="picker-list" role="listbox" id="escolhas">
        {choices.map((choice, i) => (
          <button
            key={choice.key}
            id={`escolha-${i}`}
            role="option"
            tabIndex={-1}
            aria-selected={i === at}
            onMouseMove={() => i !== at && setAt(i)}
            onClick={(event) => choose(choice, event.ctrlKey)}
          >
            <span className="ellipsis">{choice.label}</span>
            {choice.detail && <small className="ellipsis">{choice.detail}</small>}
          </button>
        ))}
        {!choices.length && <p className="hint">Nada encontrado.</p>}
      </div>
    </dialog>
  )
}

export interface Command {
  label: string
  shortcut?: string
  run(): void
}

export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose(): void }) {
  const [query, setQuery] = useState('')
  const terms = plain(query).split(/\s+/)
  const choices = commands
    .filter(({ label }) => terms.every((term) => plain(label).includes(term)))
    .map(({ label, shortcut, run }) => ({ key: label, label, detail: shortcut, run }))
  return <Picker label="Escolha um comando" choices={choices} onQuery={setQuery} onClose={onClose} />
}

const SHOWN = 50

/** Nota menor vem primeiro. null se não serve. */
function score(name: string, path: string, query: string, terms: string[]): number | null {
  if (name === query) return 0
  if (name.startsWith(query)) return 1
  if (name.includes(` ${query}`)) return 2
  if (name.includes(query)) return 3
  if (terms.every((term) => name.includes(term))) return 4
  return terms.every((term) => path.includes(term)) ? 5 : null
}

interface QuickProps {
  files: FileEntry[]
  recent: string[]
  onOpen(path: string, newTab: boolean): void
  onCreate(name: string): void
  onClose(): void
}

export function QuickOpen({ files, recent, onOpen, onCreate, onClose }: QuickProps) {
  const [query, setQuery] = useState('')
  const entries = useMemo(
    () =>
      files
        .filter(({ path }) => /\.(md|canvas)$/i.test(path))
        .map(({ path, mtime }) => ({ path, mtime, name: plain(titleOf(path)), full: plain(path) })),
    [files]
  )
  const text = query.trim()
  const paths = useMemo(() => {
    const wanted = plain(text)
    if (!wanted) {
      // Sem texto: as abertas por último e depois as alteradas por último.
      const known = new Set(entries.map((entry) => entry.path))
      const first = recent.filter((path) => known.has(path))
      const rest = [...entries].sort((a, b) => b.mtime - a.mtime).map((entry) => entry.path)
      return [...new Set([...first, ...rest])].slice(0, SHOWN)
    }
    const terms = wanted.split(/\s+/)
    return entries
      .map((entry) => ({ ...entry, score: score(entry.name, entry.full, wanted, terms) }))
      .filter((entry) => entry.score !== null)
      .sort((a, b) => a.score! - b.score! || a.name.length - b.name.length || (a.path < b.path ? -1 : 1))
      .slice(0, SHOWN)
      .map((entry) => entry.path)
  }, [entries, recent, text])

  const choices: Choice[] = paths.map((path) => ({
    key: path,
    label: /\.canvas$/i.test(path) ? baseOf(path) : titleOf(path),
    detail: folderOf(path),
    run: (newTab) => onOpen(path, newTab)
  }))
  if (text && !nameProblem(text) && !paths.some((path) => plain(titleOf(path)) === plain(text)))
    choices.push({ key: ' criar', label: `Criar a nota "${text}"`, run: () => onCreate(text) })
  return <Picker label="Abrir ou criar uma nota" choices={choices} onQuery={setQuery} onClose={onClose} />
}
