import { useSyncExternalStore } from 'react'
import { platform } from '../platform'
import { MoonIcon, SunIcon } from './icons'

/** O tema em uso, mesmo quando ele segue o Windows. */
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const subscribe = (onChange: () => void) => {
  dark.addEventListener('change', onChange)
  return () => dark.removeEventListener('change', onChange)
}

export function ThemeButton({ onError }: { onError(error: unknown): void }) {
  const isDark = useSyncExternalStore(subscribe, () => dark.matches)
  const label = isDark ? 'Usar o tema claro' : 'Usar o tema escuro'
  return (
    <button className="icon" title={label} aria-label={label} onClick={() => platform.setTheme(isDark ? 'light' : 'dark').catch(onError)}>
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  )
}
