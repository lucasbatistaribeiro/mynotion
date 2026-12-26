import type { ReactNode } from 'react'
import type { MenuItem, MenuState } from './Menu'

interface Props {
  /** Sem ele, o nome é o que está escrito no botão. */
  label?: string
  items: MenuItem[] | (() => MenuItem[])
  showMenu(menu: MenuState): void
  /** Abre para cima. Numa barra, o menu nunca a cobre. */
  above?: boolean
  /** Alinha o menu com o que está em volta do botão. */
  group?: boolean
  className?: string
  disabled?: boolean
  children: ReactNode
}

/** Um botão que abre um menu ao lado dele. */
export const MenuButton = ({ label, items, showMenu, above, group, className = 'icon', disabled, children }: Props) => (
  <button
    className={className}
    title={label}
    aria-label={label}
    aria-haspopup="menu"
    disabled={disabled}
    onClick={({ currentTarget: button }) => {
      const { left } = (group ? button.parentElement! : button).getBoundingClientRect()
      const { top, bottom } = (button.closest('.bar') ?? button).getBoundingClientRect()
      const y = above ? top - 8 : bottom + 4
      showMenu({ x: left, y, above, items: typeof items === 'function' ? items() : items })
    }}
  >
    {children}
  </button>
)
