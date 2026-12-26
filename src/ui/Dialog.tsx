import { type ReactNode, useEffect, useRef } from 'react'

export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    box.current!.showModal()
    // showModal leva o foco para o primeiro botão.
    box.current!.querySelector('input')?.focus()
  }, [])
  return (
    <dialog ref={box} aria-label={title} onClose={onClose} onClick={(event) => event.target === box.current && onClose()}>
      <div className="dialog">
        <div className="dialog-title">
          <h2>{title}</h2>
          <button onClick={onClose}>Fechar</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
