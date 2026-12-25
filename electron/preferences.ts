/** Preferências do aparelho que a janela precisa antes de abrir: tema, posição e tamanho. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, type BrowserWindow, nativeTheme, type Rectangle, screen } from 'electron'
import type { Theme } from '../src/platform/types'

interface Preferences {
  theme?: Theme
  autoUpdate?: boolean
  window?: Rectangle & { maximized: boolean }
}

const THEMES: readonly unknown[] = ['system', 'light', 'dark'] satisfies Theme[]
const file = () => join(app.getPath('userData'), 'preferencias.json')

function read(): Preferences {
  try {
    const saved: unknown = JSON.parse(readFileSync(file(), 'utf8'))
    return typeof saved === 'object' && saved ? saved : {}
  } catch {
    return {}
  }
}

function save(changes: Preferences) {
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(`${file()}.tmp`, JSON.stringify({ ...read(), ...changes }, null, 2))
  renameSync(`${file()}.tmp`, file())
}

export const currentTheme = (): Theme => nativeTheme.themeSource
/** A cor da moldura (--frame), que aparece antes da interface. */
export const windowColor = () => (nativeTheme.shouldUseDarkColors ? '#161616' : '#ebebeb')
/** Minimizar, maximizar e fechar, desenhados pelo Windows sobre a linha das abas. Um a menos que ela, para a borda aparecer. */
export const windowButtons = () => ({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#f0f0f0' : '#1a1a1a', height: 39 })

export function loadTheme() {
  const { theme } = read()
  nativeTheme.themeSource = THEMES.includes(theme) ? theme! : 'dark'
}

export function setTheme(theme: unknown): Theme {
  if (!THEMES.includes(theme)) throw new Error('Tema inválido')
  nativeTheme.themeSource = theme as Theme
  save({ theme: theme as Theme })
  return theme as Theme
}

export const autoUpdate = () => read().autoUpdate !== false

export function setAutoUpdate(on: unknown): boolean {
  save({ autoUpdate: on === true })
  return on === true
}

/** Onde a janela estava. Se o monitor não existe mais, só o tamanho. */
export function windowPlace(): { bounds: Partial<Rectangle>; maximized: boolean } {
  const { window: saved } = read()
  const normal = { bounds: { width: 1280, height: 820 }, maximized: false }
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(Number.isFinite)) return normal
  const { x, y } = saved
  const [width, height] = [Math.max(500, saved.width), Math.max(400, saved.height)]
  const visible = screen.getAllDisplays().some(({ workArea: area }) => x + width > area.x + 100 && x < area.x + area.width - 100 && y >= area.y - 10 && y < area.y + area.height - 50)
  return { bounds: visible ? { x, y, width, height } : { width, height }, maximized: saved.maximized === true }
}

export function rememberWindow(win: BrowserWindow) {
  try {
    save({ window: { ...win.getNormalBounds(), maximized: win.isMaximized() } })
  } catch {
    // Sem isto, a janela só volta ao tamanho padrão.
  }
}
