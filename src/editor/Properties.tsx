import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { CheckIcon, CloseIcon, DateIcon, ImageIcon, ListIcon, NumberIcon, PlusIcon, TagIcon, TextIcon } from '../app/icons'
import { useSetting } from '../app/settings'
import { Tag } from '../app/Tag'
import type { Cover } from '../vault/cover'
import {
  addProperty,
  convert,
  type Property,
  type PropertyType,
  type PropertyValue,
  removeProperty,
  renameProperty,
  setProperty,
  TYPES
} from '../vault/properties'
import { type PageHead, PageTitle } from './PageTitle'

const ICONS = { text: TextIcon, list: ListIcon, number: NumberIcon, check: CheckIcon, date: DateIcon, other: TextIcon }

export interface PanelProps {
  /** Sem ele, só as propriedades. É assim nos cartões, que já mostram o nome. */
  page: PageHead | null
  /** null enquanto elas aparecem como texto. */
  items: Property[] | null
  /** Já abre com o campo da propriedade nova. */
  adding: boolean
  /** Sem endereço, a imagem não está no cofre. */
  cover: (Cover & { url: string | null }) | null
  chooseCover(): void
  /** Aplica uma mudança ao YAML atual. Falso se ela não é possível. */
  edit(change: (yaml: string) => string | null): boolean
  stopAdding(): void
  /** Volta para o texto. */
  leaveTitle(): void
  editAsText(): void
  /** Avisa que a altura pode ter mudado. */
  onLayout(): void
  loadTags(): Promise<string[]>
}

export function Properties({ page, items: given, adding, cover, chooseCover, edit, stopAdding, leaveTitle, editAsText, onLayout, loadTags }: PanelProps) {
  const [open, setOpen] = useSetting<boolean>('propriedades-abertas', true)
  const [form, setForm] = useState(false)
  // Um número apagado continua sendo um número enquanto a nota está aberta.
  const [chosen, setChosen] = useState<Record<string, PropertyType>>({})
  const [problem, setProblem] = useState('')
  const showForm = adding || form
  const items = given ?? []
  // A capa já aparece no topo.
  const listed = items.filter((item) => item.key !== cover?.key)
  useLayoutEffect(onLayout)

  const change = (change: (yaml: string) => string | null) => {
    const done = edit(change)
    setProblem(done ? '' : 'Não deu para mudar essa propriedade. Edite como texto.')
    return done
  }
  const typeOf = (item: Property) => (item.value === null && item.type !== 'other' ? (chosen[item.key] ?? item.type) : item.type)
  const closeForm = () => {
    setForm(false)
    if (adding) stopAdding()
  }

  return (
    <>
      {cover && !page?.coversHidden && (
        <div className="cover">
          {cover.url ? <img src={cover.url} alt="Capa da página" draggable={false} /> : <span>Imagem não encontrada: {cover.target}</span>}
          <div className="cover-actions">
            {page && (
              <button title="Esconde a capa de todas as páginas" onClick={() => page.hideCovers(true)}>
                Ocultar capas
              </button>
            )}
            <button onClick={chooseCover}>Trocar capa</button>
            <button onClick={() => change((yaml) => removeProperty(yaml, cover.key))}>Remover capa</button>
          </div>
        </div>
      )}
      {given && (
        <div className="page-actions">
          {!cover && (
            <button onClick={chooseCover}>
              <ImageIcon /> Adicionar capa
            </button>
          )}
          {cover && page?.coversHidden && (
            <button title="Mostra a capa em todas as páginas" onClick={() => page.hideCovers(false)}>
              <ImageIcon /> Mostrar capas
            </button>
          )}
          {!listed.length && !showForm && (
            <button onClick={() => setForm(true)}>
              <PlusIcon /> Adicionar propriedade
            </button>
          )}
          {listed.length > 0 && open && (
            <button aria-expanded onClick={() => setOpen(false)}>
              Ocultar propriedades
            </button>
          )}
          {items.length > 0 && <button onClick={editAsText}>Editar como texto</button>}
        </div>
      )}
      {page && <PageTitle {...page} onLeave={leaveTitle} />}
      {(listed.length > 0 || showForm || problem) && (
        <div className="props" role="group" aria-label="Propriedades">
          {!open && !showForm && listed.length > 0 && (
            <button className="props-add" aria-expanded={false} onClick={() => setOpen(true)}>
              Mostrar {listed.length === 1 ? '1 propriedade' : `${listed.length} propriedades`}
            </button>
          )}
          {(open || showForm) && (
            <>
              {listed.map((item) => {
                const type = typeOf(item)
                const Icon = item.key === 'tags' ? TagIcon : ICONS[type]
                return (
                  <div className="prop" key={item.key}>
                    <span className="prop-type">
                      <Icon />
                      <select
                        aria-label={`Tipo de ${item.key}`}
                        title={`Tipo: ${type === 'other' ? 'Outro' : TYPES[type]}`}
                        value={type}
                        disabled={type === 'other'}
                        onChange={(event) => {
                          const next = event.target.value as PropertyType
                          const value = convert(item.value, next)
                          if (value === undefined) return setProblem(`O valor de "${item.key}" não serve como ${TYPES[next].toLowerCase()}.`)
                          setChosen({ ...chosen, [item.key]: next })
                          change((yaml) => setProperty(yaml, item.key, value, next))
                        }}
                      >
                        {type === 'other' && <option value="other">Outro</option>}
                        {(Object.keys(TYPES) as PropertyType[]).map((key) => (
                          <option key={key} value={key}>
                            {TYPES[key]}
                          </option>
                        ))}
                      </select>
                    </span>
                    <Name
                      name={item.key}
                      onRename={(name) => {
                        if (items.some((other) => other.key === name)) return setProblem(`Já existe uma propriedade "${name}".`), false
                        setChosen({ ...chosen, [name]: chosen[item.key] })
                        return change((yaml) => renameProperty(yaml, item.key, name))
                      }}
                    />
                    {type === 'other' ? (
                      <button className="prop-value props-raw" onClick={editAsText}>
                        Editar como texto
                      </button>
                    ) : (
                      <Value
                        item={{ ...item, type }}
                        loadTags={loadTags}
                        onChange={(value) => {
                          if (value === null) setChosen({ ...chosen, [item.key]: type })
                          change((yaml) => setProperty(yaml, item.key, value, type))
                        }}
                      />
                    )}
                    <button
                      className="icon"
                      title="Remover propriedade"
                      aria-label={`Remover ${item.key}`}
                      onClick={() => change((yaml) => removeProperty(yaml, item.key))}
                    >
                      <CloseIcon />
                    </button>
                  </div>
                )
              })}
              {showForm ? (
                <NewProperty
                  taken={items.map((item) => item.key)}
                  onClose={closeForm}
                  onAdd={(key, type) => {
                    setChosen({ ...chosen, [key]: type })
                    if (change((yaml) => addProperty(yaml, key, type))) closeForm()
                  }}
                />
              ) : (
                <button className="props-add" onClick={() => setForm(true)}>
                  <PlusIcon /> Adicionar propriedade
                </button>
              )}
            </>
          )}
          {problem && (
            <p role="alert" className="props-problem">
              {problem}
            </p>
          )}
        </div>
      )}
    </>
  )
}

const onEnter = (action: () => void) => (event: React.KeyboardEvent) => {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
  event.preventDefault()
  action()
}

function Name({ name, onRename }: { name: string; onRename(name: string): boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <input
      key={name}
      ref={input}
      className="prop-name"
      aria-label={`Nome de ${name}`}
      defaultValue={name}
      spellCheck={false}
      onKeyDown={onEnter(() => input.current!.blur())}
      onBlur={(event) => {
        const next = event.target.value.trim()
        if (next === name || !next || !onRename(next)) event.target.value = name
      }}
    />
  )
}

function Value({ item, onChange, loadTags }: { item: Property; onChange(value: PropertyValue): void; loadTags(): Promise<string[]> }) {
  const label = `Valor de ${item.key}`
  if (item.type === 'check') {
    return (
      <span className="prop-value">
        <input type="checkbox" aria-label={label} checked={item.value === true} onChange={(event) => onChange(event.target.checked)} />
      </span>
    )
  }
  if (item.type === 'list') return <List label={label} name={item.key} items={(item.value as string[] | null) ?? []} onChange={onChange} loadTags={loadTags} />
  return <Field key={item.type} label={label} type={item.type as 'text' | 'number' | 'date'} value={String(item.value ?? '')} onChange={onChange} />
}

/** Grava a cada tecla, para nada se perder ao trocar de aba. */
function Field({ label, type, value, onChange }: { label: string; type: 'text' | 'number' | 'date'; value: string; onChange(value: PropertyValue): void }) {
  const input = useRef<HTMLInputElement>(null)
  // Enquanto se digita, o campo manda. Fora disso, ele mostra o que está na nota.
  useEffect(() => {
    if (document.activeElement !== input.current) input.current!.value = value
  }, [value])
  const send = (text: string) => onChange(text === '' ? null : type === 'number' ? Number(text) : text)
  return (
    <input
      ref={input}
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
}

function List({ label, name, items, onChange, loadTags }: { label: string; name: string; items: string[]; onChange(value: string[]): void; loadTags(): Promise<string[]> }) {
  const id = useId()
  const [options, setOptions] = useState<string[]>([])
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
        list={name === 'tags' ? id : undefined}
        onFocus={() => name === 'tags' && void loadTags().then(setOptions, () => {})}
        onKeyDown={(event) => {
          const input = event.currentTarget
          if ((event.key === 'Enter' || event.key === ',') && !event.nativeEvent.isComposing) {
            event.preventDefault()
            add(input)
          } else if (event.key === 'Backspace' && !input.value && items.length) onChange(items.slice(0, -1))
        }}
        onBlur={(event) => add(event.target)}
      />
      {name === 'tags' && (
        <datalist id={id}>
          {options
            .filter((tag) => !items.includes(tag))
            .map((tag) => (
              <option key={tag} value={tag} />
            ))}
        </datalist>
      )}
    </span>
  )
}

function NewProperty({ taken, onAdd, onClose }: { taken: string[]; onAdd(key: string, type: PropertyType): void; onClose(): void }) {
  const input = useRef<HTMLInputElement>(null)
  const [type, setType] = useState<PropertyType>('text')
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
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <select className="prop-kind" aria-label="Tipo" value={type} onChange={(event) => setType(event.target.value as PropertyType)}>
        {(Object.keys(TYPES) as PropertyType[]).map((key) => (
          <option key={key} value={key}>
            {TYPES[key]}
          </option>
        ))}
      </select>
      <input
        ref={input}
        className="prop-name"
        aria-label="Nome da propriedade"
        placeholder="Nome"
        spellCheck={false}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          if (event.target.value.trim() === 'tags' || event.target.value.trim() === 'aliases') setType('list')
        }}
      />
      <button disabled={!key || repeated}>Adicionar</button>
      <button type="button" onClick={onClose}>
        Cancelar
      </button>
      {repeated && <span role="alert">Já existe uma propriedade com esse nome.</span>}
    </form>
  )
}
