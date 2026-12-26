import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'aria-label'> {
  label: string
  /** Aparece na dica, depois do nome. */
  shortcut?: string
  /** O nome para leitores de tela, quando a dica não basta. */
  name?: string
  children: ReactNode
}

/** Um botão só com o desenho. */
export const IconButton = ({ label, shortcut, name = label, className, ...props }: Props) => (
  <button className={className ? `icon ${className}` : 'icon'} title={shortcut ? `${label} (${shortcut})` : label} aria-label={name} {...props} />
)
