import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { nameProblem } from '../vault/names'
import { Problem } from '../ui/messages'

export interface PageName {
  name: string
  /** Já com o nome escolhido, para escrever por cima. */
  editing: boolean
  /** Devolve o motivo se não deu certo. */
  onSubmit(name: string): Promise<string | null>
  onDone(): void
}
/** O topo de uma página aberta. */
export interface PageHead extends PageName {
  /** Vale para todas as páginas. O arquivo não muda. */
  coversHidden: boolean
  hideCovers(hidden: boolean): void
}

/** O nome da página, grande, no topo. Escrever nele renomeia o arquivo. */
export function PageTitle({ name, editing, onSubmit, onDone, onLeave }: PageName & { onLeave(): void }) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [focused, setFocused] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const busy = useRef(false)

  useLayoutEffect(() => {
    if (document.activeElement !== input.current) input.current!.value = name
  }, [name])
  useEffect(() => {
    if (!editing) return
    input.current!.focus()
    input.current!.select()
  }, [editing])

  const submit = async (leaving: boolean) => {
    if (busy.current) return
    const value = input.current!.value.trim()
    let reason = value === name ? null : nameProblem(value)
    if (value !== name && !reason) {
      busy.current = true
      reason = await onSubmit(value)
      busy.current = false
    }
    if (!input.current) return
    if (reason && leaving) input.current.value = name
    setProblem(leaving ? null : reason)
    if (leaving) onDone()
    else if (!reason) onLeave()
  }
  return (
    <div className={focused ? 'page-title name-input' : 'page-title'}>
      <textarea
        ref={input}
        rows={1}
        defaultValue={name}
        aria-label="Título"
        aria-invalid={problem !== null}
        placeholder="Sem título"
        spellCheck={false}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          void submit(true)
        }}
        onChange={(event) => {
          const { target } = event
          if (/\n/.test(target.value)) target.value = target.value.replace(/\s*\n\s*/g, ' ')
          setProblem(target.value.trim() ? nameProblem(target.value.trim()) : null)
        }}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') {
            event.preventDefault()
            void submit(false)
          } else if (event.key === 'Escape') {
            input.current!.value = name
            onLeave()
          }
        }}
      />
      {problem && <Problem>{problem}</Problem>}
    </div>
  )
}
