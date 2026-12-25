/** Preferências deste aparelho. Ficam fora do cofre. */
import { useCallback, useState } from 'react'

export function readSetting(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
export const saveSetting = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))

/** Um valor guardado de outro tipo é ignorado. */
export function useSetting<T extends string | number | boolean>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = readSetting(key)
    return typeof saved === typeof initial ? (saved as T) : initial
  })
  const change = useCallback(
    (next: T) => {
      saveSetting(key, next)
      setValue(next)
    },
    [key]
  )
  return [value, change] as const
}
