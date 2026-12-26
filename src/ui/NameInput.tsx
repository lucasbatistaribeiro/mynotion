import { useLayoutEffect, useRef, useState } from 'react'
import { isImage, nameProblem } from '../vault/names'
import { Problem } from './messages'

interface Props {
  name: string
  label: string
  /** Devolve o motivo se não deu certo. O campo continua aberto. */
  onSubmit(name: string): Promise<string | null>
  onClose(saved: boolean): void
  /** O que impede este nome. Sem ele, valem as regras de nome de arquivo. */
  check?(name: string): string | null
  placeholder?: string
}

/** Campo para renomear no lugar. Enter e sair do campo gravam. Esc desiste. */
export function NameInput({ name, label, onSubmit, onClose, check = nameProblem, placeholder }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const busy = useRef(false)

  useLayoutEffect(() => {
    input.current!.focus()
    // Numa imagem, a extensão faz parte do nome. Ela fica fora da seleção, para não sumir sem querer.
    input.current!.setSelectionRange(0, isImage(name) ? name.lastIndexOf('.') : name.length)
  }, [])

  const submit = async (leaving: boolean) => {
    if (busy.current) return
    const value = input.current!.value.trim()
    if (value === name) return onClose(true)
    let reason = check(value)
    if (!reason) {
      busy.current = true
      reason = await onSubmit(value)
      busy.current = false
    }
    if (!reason) {
      busy.current = true // sair do campo não grava de novo
      onClose(true)
    }
    else if (leaving) onClose(false)
    else setProblem(reason)
  }

  return (
    <span className="name-input">
      <input
        ref={input}
        defaultValue={name}
        aria-label={label}
        placeholder={placeholder}
        aria-invalid={problem !== null}
        spellCheck={false}
        onChange={(event) => setProblem(event.target.value.trim() ? check(event.target.value.trim()) : null)}
        onBlur={() => void submit(true)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter') void submit(false)
          if (event.key === 'Escape') {
            busy.current = true
            onClose(false)
          }
        }}
      />
      {problem && <Problem>{problem}</Problem>}
    </span>
  )
}
