/** Os campos de uma propriedade, iguais no topo da página e nas bases. */
import { useEffect, useId, useRef, useState } from 'react'
import { type Property, type PropertyType, type PropertyValue, TYPES } from '../vault/properties'
import { CheckIcon, CloseIcon, DateIcon, ListIcon, NumberIcon, TagIcon, TextIcon } from './icons'
import { Problem } from './messages'
import { Tag } from './Tag'

const ICONS = { text: TextIcon, list: ListIcon, number: NumberIcon, check: CheckIcon, date: DateIcon, other: TextIcon }
export function PropertyIcon({ name, type }: { name: string; type: Property['type'] }) {
  const Icon = name === 'tags' ? TagIcon : ICONS[type]
  return <Icon />
}

export const onEnter = (action: () => void) => (event: React.KeyboardEvent) => {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
  event.preventDefault()
  action()
}

interface Props {
  item: Property
  /** Os valores que já existem, para escolher em vez de escrever. */
  suggest?(): Promise<string[]>
  onChange(value: PropertyValue): void
}

/** O campo para mudar uma propriedade, conforme o tipo dela. */
export function PropertyInput({ item, onChange, suggest }: Props) {
  const label = `Valor de ${item.key}`
  if (item.type === 'check') {
    return (
      <span className="prop-value">
        <input type="checkbox" aria-label={label} checked={item.value === true} onChange={(event) => onChange(event.target.checked)} />
      </span>
    )
  }
  if (item.type === 'list') return <List label={label} name={item.key} items={(item.value as string[] | null) ?? []} onChange={onChange} suggest={suggest} />
  return <Field key={item.type} label={label} type={item.type as 'text' | 'number' | 'date'} value={String(item.value ?? '')} onChange={onChange} suggest={suggest} />
}

/** As sugestões só são procuradas quando o campo é usado. */
function useOptions(suggest: Props['suggest'], used: string[]) {
  const id = useId()
  const [options, setOptions] = useState<string[]>([])
  return {
    load: () => void suggest?.().then(setOptions, () => {}),
    list: suggest && id,
    options: suggest && (
      <datalist id={id}>
        {options
          .filter((text) => !used.includes(text))
          .map((text) => (
            <option key={text} value={text} />
          ))}
      </datalist>
    )
  }
}

/** Grava a cada tecla, para nada se perder ao trocar de aba. */
function Field({ label, type, value, onChange, suggest }: { label: string; type: 'text' | 'number' | 'date'; value: string; onChange(value: PropertyValue): void; suggest?: Props['suggest'] }) {
  const { load, list, options } = useOptions(type === 'text' ? suggest : undefined, [])
  const input = useRef<HTMLInputElement>(null)
  // Enquanto se digita, o campo manda. Fora disso, ele mostra o que está na nota.
  useEffect(() => {
    if (document.activeElement !== input.current) input.current!.value = value
  }, [value])
  const send = (text: string) => onChange(text === '' ? null : type === 'number' ? Number(text) : text)
  const field = (
    <input
      ref={input}
      list={list}
      onFocus={load}
      className="prop-value"
      type={type}
      step="any"
      max={type === 'date' ? '9999-12-31' : undefined}
      aria-label={label}
      placeholder="Vazio"
      spellCheck={false}
      defaultValue={value}
      onKeyDown={onEnter(() => input.current!.blur())}
      onChange={(event) => {
        // Um número ou uma data pela metade chega vazio. Só vale ao sair do campo.
        if (event.target.value || type === 'text') send(event.target.value)
      }}
      onBlur={(event) => {
        if (event.target.value === '' && value !== '' && !event.target.validity.badInput) send('')
      }}
    />
  )
  return options ? (
    <>
      {field}
      {options}
    </>
  ) : (
    field
  )
}

function List({ label, name, items, onChange, suggest }: { label: string; name: string; items: string[]; onChange(value: string[]): void; suggest: Props['suggest'] }) {
  const { load, list, options } = useOptions(suggest, items)
  const add = (input: HTMLInputElement) => {
    const text = name === 'tags' ? input.value.trim().replace(/^#/, '').replace(/\s+/g, '-') : input.value.trim()
    input.value = ''
    if (text && !items.includes(text)) onChange([...items, text])
  }
  return (
    <span className="prop-value prop-list">
      {items.map((item, i) => (
        <Tag key={`${i} ${item}`} text={item}>
          <button aria-label={`Tirar ${item}`} title="Tirar" onClick={() => onChange(items.toSpliced(i, 1))}>
            <CloseIcon />
          </button>
        </Tag>
      ))}
      <input
        aria-label={label}
        placeholder={items.length ? '' : 'Vazio'}
        spellCheck={false}
        list={list}
        onFocus={load}
        onKeyDown={(event) => {
          const input = event.currentTarget
          if ((event.key === 'Enter' || event.key === ',') && !event.nativeEvent.isComposing) {
            event.preventDefault()
            add(input)
          } else if (event.key === 'Backspace' && !input.value && items.length) onChange(items.slice(0, -1))
        }}
        onBlur={(event) => add(event.target)}
      />
      {options}
    </span>
  )
}

interface NewProps {
  taken: string[]
  /** Já escolhido antes. Sem ele, o tipo é escolhido aqui. */
  fixed?: PropertyType
  /** Nomes para completar enquanto se escreve. */
  names?: string[]
  onAdd(key: string, type: PropertyType): void
  onClose(): void
}

/** Nome e tipo de uma propriedade nova. */
export function NewProperty({ taken, fixed, names = [], onAdd, onClose }: NewProps) {
  const list = useId()
  const input = useRef<HTMLInputElement>(null)
  const [type, setType] = useState<PropertyType>(fixed ?? 'text')
  const [name, setName] = useState('')
  useEffect(() => input.current!.focus(), [])
  const key = name.trim()
  const repeated = taken.includes(key)
  return (
    <form
      className="prop"
      onSubmit={(event) => {
        event.preventDefault()
        if (key && !repeated) onAdd(key, type)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        onClose()
      }}
    >
      {fixed ? (
        <PropertyIcon name="" type={fixed} />
      ) : (
        <select className="prop-kind" aria-label="Tipo" value={type} onChange={(event) => setType(event.target.value as PropertyType)}>
          {(Object.keys(TYPES) as PropertyType[]).map((key) => (
            <option key={key} value={key}>
              {TYPES[key]}
            </option>
          ))}
        </select>
      )}
      <input
        ref={input}
        list={names.length ? list : undefined}
        className="prop-name"
        aria-label="Nome da propriedade"
        placeholder="Nome"
        spellCheck={false}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          if (fixed) return
          if (event.target.value.trim() === 'tags' || event.target.value.trim() === 'aliases') setType('list')
        }}
      />
      {names.length > 0 && (
        <datalist id={list}>
          {names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      )}
      <button disabled={!key || repeated}>Adicionar</button>
      <button type="button" onClick={onClose}>
        Cancelar
      </button>
      {repeated && <Problem>Já existe uma propriedade com esse nome.</Problem>}
    </form>
  )
}
