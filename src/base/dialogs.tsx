/** As janelas de uma base: filtros, ordem e colunas. */
import { type ReactNode, useId, useState } from 'react'
import { Dialog } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import { CloseIcon, PlusIcon } from '../ui/icons'
import { Hint, Problem } from '../ui/messages'
import { NewProperty, PropertyIcon } from '../ui/PropertyInput'
import { type PropertyType, TYPES } from '../vault/properties'
import type { Sort } from './base-doc'
import { GENERAL } from './columns'
import { type Condition, type Filter, type Group, type Join, type Kind, needsValue, type Operator, OPERATORS, read, readCondition, writeCondition } from './filters'

export interface Column {
  id: string
  label: string
  type: PropertyType
}
interface Known {
  columns: Column[]
  kindOf(id: string): Kind
  valuesOf(id: string): string[]
}

const JOINS: Record<Join, string> = { and: 'Todas as condições', or: 'Qualquer uma das condições', not: 'Nenhuma das condições' }

const Choice = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(value: T): void }) => (
  <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as T)}>
    {options.map(([value, text]) => (
      <option key={value} value={value}>
        {text}
      </option>
    ))}
  </select>
)
const Add = ({ children, onClick }: { children: ReactNode; onClick(): void }) => (
  <button className="labeled muted" onClick={onClick}>
    <PlusIcon />
    {children}
  </button>
)
const Remove = ({ onClick }: { onClick(): void }) => (
  <IconButton label="Tirar" onClick={onClick}>
    <CloseIcon />
  </IconButton>
)
const optionsOf = (columns: Column[], id: string): [string, string][] => [
  ...columns.map(({ id, label }): [string, string] => [id, label]),
  ...(columns.some((column) => column.id === id) ? [] : [[id, id.slice(id.indexOf('.') + 1)] as [string, string]])
]

interface Row {
  key: number
  /** O que vai para o arquivo. null enquanto falta o valor. */
  item: Filter | null
  /** null: só dá para mudar como texto. */
  condition: Condition | null
}
let keys = 0

function toRow(item: Filter, { kindOf }: Known): Row {
  const condition = typeof item === 'string' ? readCondition(item) : null
  return { key: keys++, item, condition: condition && OPERATORS[kindOf(condition.id)][condition.op] ? condition : null }
}

function ConditionFields({ condition, known, onChange }: { condition: Condition; known: Known; onChange(condition: Condition): void }) {
  const list = useId()
  const { id, op, value } = condition
  const kind = known.kindOf(id)
  // Uma data com hora não cabe no campo de data.
  const type = kind === 'number' ? 'number' : kind === 'date' && /^(\d{4}-\d{2}-\d{2})?$/.test(value) ? 'date' : 'text'
  return (
    <>
      <Choice
        label="Propriedade"
        value={id}
        options={optionsOf(known.columns, id)}
        onChange={(next) => {
          const same = known.kindOf(next) === kind
          onChange({ id: next, op: same ? op : (Object.keys(OPERATORS[known.kindOf(next)])[0] as Operator), value: same ? value : '' })
        }}
      />
      <Choice label="Condição" value={op} options={Object.entries(OPERATORS[kind]) as [Operator, string][]} onChange={(op) => onChange({ ...condition, op })} />
      {needsValue(op) && (
        <>
          <input aria-label="Valor" type={type} step="any" list={type === 'text' ? list : undefined} placeholder="Valor" value={value} onChange={(event) => onChange({ ...condition, value: event.target.value })} />
          {type === 'text' && (
            <datalist id={list}>
              {known.valuesOf(id).map((text) => (
                <option key={text} value={text} />
              ))}
            </datalist>
          )}
        </>
      )}
    </>
  )
}

/** As linhas são desta janela. Só as completas vão para o arquivo. */
function GroupEditor({ group, known, onChange }: { group: Group; known: Known; onChange(group: Group): void }) {
  const [join, setJoin] = useState(group.join)
  const [rows, setRows] = useState(() => group.items.map((item) => toRow(item, known)))
  const change = (rows: Row[], next = join) => {
    setRows(rows)
    setJoin(next)
    onChange({ join: next, items: rows.flatMap(({ item }) => (item === null ? [] : [item])) })
  }
  const put = (row: Row) => change(rows.map((old) => (old.key === row.key ? row : old)))
  return (
    <div className="base-rules">
      {rows.length > 1 && <Choice label="Como juntar" value={join} options={Object.entries(JOINS) as [Join, string][]} onChange={(next) => change(rows, next)} />}
      {rows.map((row) => {
        const { item, condition } = row
        const error = !condition && typeof item === 'string' ? read(item) : null
        return (
          <div key={row.key} className="base-rule">
            {condition ? (
              <ConditionFields
                condition={condition}
                known={known}
                onChange={(next) => put({ ...row, condition: next, item: needsValue(next.op) && !next.value.trim() ? null : writeCondition(next, known.kindOf(next.id)) })}
              />
            ) : item !== null && typeof item !== 'string' ? (
              <span className="muted">
                Um grupo com {item.items.length} {item.items.length === 1 ? 'condição' : 'condições'}, que só pode ser mudado no arquivo
              </span>
            ) : (
              <input className="base-code" aria-label="Expressão" spellCheck={false} value={item ?? ''} onChange={(event) => put({ ...row, item: event.target.value })} />
            )}
            <Remove onClick={() => change(rows.filter((old) => old !== row))} />
            {error instanceof Error && <Problem>{error.message}.</Problem>}
          </div>
        )
      })}
      <Add
        onClick={() => {
          const id = (known.columns.find(({ id }) => id.startsWith('note.')) ?? known.columns[0]).id
          const op = Object.keys(OPERATORS[known.kindOf(id)])[0] as Operator
          const condition = { id, op, value: '' }
          setRows([...rows, { key: keys++, condition, item: needsValue(op) ? null : writeCondition(condition, known.kindOf(id)) }])
        }}
      >
        Adicionar condição
      </Add>
    </div>
  )
}

interface FilterProps extends Known {
  /** Os filtros desta tabela. */
  own: Group
  /** Os que valem para todas as tabelas da base, sem contar a origem. */
  shared: Group
  onOwn(group: Group): void
  onShared(group: Group): void
  onClose(): void
}

export function FilterDialog({ own, shared, onOwn, onShared, onClose, ...known }: FilterProps) {
  // Continua na tela mesmo que a última condição seja tirada.
  const [both] = useState(shared.items.length > 0)
  return (
    <Dialog title="Filtrar" onClose={onClose}>
      <div className="base-dialog">
        {both && <h3>Só nesta tabela</h3>}
        <GroupEditor group={own} known={known} onChange={onOwn} />
        {both && (
          <>
            <h3>Em toda a base</h3>
            <GroupEditor group={shared} known={known} onChange={onShared} />
          </>
        )}
      </div>
    </Dialog>
  )
}

export function SortDialog({ sort, columns, onChange, onClose }: { sort: Sort[]; columns: Column[]; onChange(sort: Sort[]): void; onClose(): void }) {
  const free = columns.find(({ id }) => !sort.some((item) => item.id === id))
  return (
    <Dialog title="Ordenar" onClose={onClose}>
      <div className="base-dialog base-rules">
        {!sort.length && <Hint>As páginas estão em ordem de nome.</Hint>}
        {sort.map((item, i) => (
          <div key={item.id} className="base-rule">
            <Choice
              label={i ? 'Depois por' : 'Ordenar por'}
              value={item.id}
              options={optionsOf(columns, item.id).filter(([id]) => id === item.id || !sort.some((other) => other.id === id))}
              onChange={(id) => onChange(sort.with(i, { ...item, id }))}
            />
            <Choice
              label="Direção"
              value={item.down ? 'down' : 'up'}
              options={[
                ['up', 'Crescente'],
                ['down', 'Decrescente']
              ]}
              onChange={(way) => onChange(sort.with(i, { ...item, down: way === 'down' }))}
            />
            <Remove onClick={() => onChange(sort.toSpliced(i, 1))} />
          </div>
        ))}
        {free && <Add onClick={() => onChange([...sort, { id: free.id, down: false }])}>Adicionar ordem</Add>}
      </div>
    </Dialog>
  )
}

interface ColumnsProps {
  shown: string[]
  columns: Column[]
  onChange(shown: string[]): void
  onAdd(key: string, type: PropertyType): void
  onClose(): void
}

/** A propriedade é um tipo. O nome, e o sentido dele, são de quem cria. */
export function ColumnsDialog({ shown, columns, onChange, onAdd, onClose }: ColumnsProps) {
  const [adding, setAdding] = useState<PropertyType | null>(null)
  // Uma coluna desmarcada continua na lista até a janela fechar.
  const [seen, setSeen] = useState(shown)
  const own = seen.filter((id) => !GENERAL.includes(id))
  const choices = (ids: string[]) =>
    ids.flatMap((id) => {
      const column = columns.find((column) => column.id === id)
      if (!column) return []
      return (
        <label key={id} className="base-choice">
          <input type="checkbox" checked={shown.includes(id)} onChange={(event) => onChange(event.target.checked ? [...shown, id] : shown.filter((other) => other !== id))} />
          <PropertyIcon name={id.slice(id.indexOf('.') + 1)} type={column.type} />
          <span className="ellipsis">{column.label}</span>
          {id.startsWith('formula.') && <small className="muted">fórmula</small>}
        </label>
      )
    })
  const keys = (type?: PropertyType) => columns.flatMap((column) => (column.id.startsWith('note.') && (!type || column.type === type) ? [column.id.slice(5)] : []))
  return (
    <Dialog title="Colunas" onClose={onClose}>
      <div className="base-dialog">
        <h3>Nova propriedade</h3>
        {adding ? (
          <NewProperty
            key={adding}
            fixed={adding}
            taken={shown.flatMap((id) => (id.startsWith('note.') ? [id.slice(5)] : []))}
            names={keys(adding).filter((key) => !shown.includes(`note.${key}`))}
            onAdd={(key) => {
              setSeen([...seen.filter((id) => id !== `note.${key}`), `note.${key}`])
              setAdding(null)
              onAdd(key, columns.find(({ id }) => id === `note.${key}`)?.type ?? adding)
            }}
            onClose={() => setAdding(null)}
          />
        ) : (
          <div className="base-types">
            {(Object.keys(TYPES) as PropertyType[]).map((type) => (
              <button key={type} className="labeled" onClick={() => setAdding(type)}>
                <PropertyIcon name="" type={type} />
                {TYPES[type]}
              </button>
            ))}
          </div>
        )}
        {own.length > 0 && <h3>Nesta tabela</h3>}
        {choices(own)}
        <h3>De qualquer página</h3>
        {choices(GENERAL)}
      </div>
    </Dialog>
  )
}

export function LabelDialog({ label, name, onSave, onClose }: { label: string; name: string; onSave(label: string): void; onClose(): void }) {
  const [text, setText] = useState(label)
  return (
    <Dialog title="Nome da coluna" onClose={onClose}>
      <form
        className="base-label"
        onSubmit={(event) => {
          event.preventDefault()
          onSave(text.trim())
          onClose()
        }}
      >
        <input aria-label="Nome da coluna" placeholder={name} spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} />
        <button className="primary">Salvar</button>
      </form>
      <Hint>Muda só o nome nesta base. Nas páginas, a propriedade continua como {name}.</Hint>
    </Dialog>
  )
}
