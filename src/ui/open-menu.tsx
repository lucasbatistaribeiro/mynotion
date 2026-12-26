import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Menu, type MenuState } from './Menu'

/** Abre o menu do app a partir de fora do React. Ao fechar, o foco volta para onde estava. Devolve como fechar. */
export function openMenu(state: MenuState, onClose?: () => void) {
  const before = document.activeElement as HTMLElement | null
  const place = document.body.appendChild(document.createElement('div'))
  const root = createRoot(place)
  const close = () => {
    if (!place.isConnected) return
    place.remove()
    root.unmount()
    if (before?.isConnected) before.focus({ preventScroll: true })
    onClose?.()
  }
  flushSync(() => root.render(<Menu {...state} onClose={close} />))
  return close
}
