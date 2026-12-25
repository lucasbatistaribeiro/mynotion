/** Abas de um cofre. Cada função devolve um estado novo, ou o mesmo se nada mudou. */
import { movedPath } from '../vault/names'

export interface Tab {
  id: number
  /** null numa aba nova. */
  path: string | null
  back: string[]
  forward: string[]
}
export interface Workspace {
  /** Há sempre pelo menos uma. */
  tabs: Tab[]
  active: number
  closed: { tab: Tab; index: number }[]
  nextId: number
}

const HISTORY = 50
const newTab = (id: number, path: string | null = null): Tab => ({ id, path, back: [], forward: [] })

export const emptyWorkspace = (): Workspace => ({ tabs: [newTab(1)], active: 1, closed: [], nextId: 2 })
export const activeTab = (ws: Workspace) => ws.tabs.find((tab) => tab.id === ws.active)!
const update = (ws: Workspace, change: (tab: Tab) => Tab): Workspace => ({ ...ws, tabs: ws.tabs.map(change) })

export function openTab(ws: Workspace, path: string | null = null): Workspace {
  const index = ws.tabs.findIndex((tab) => tab.id === ws.active) + 1
  return { ...ws, tabs: ws.tabs.toSpliced(index, 0, newTab(ws.nextId, path)), active: ws.nextId, nextId: ws.nextId + 1 }
}

export function openPath(ws: Workspace, path: string, inNewTab = false): Workspace {
  const current = activeTab(ws)
  if (inNewTab && current.path) return openTab(ws, path)
  if (current.path === path) return ws
  const back = current.path ? [...current.back, current.path].slice(-HISTORY) : current.back
  return update(ws, (tab) => (tab === current ? { ...tab, path, back, forward: [] } : tab))
}

export function goBack(ws: Workspace): Workspace {
  const { path, back, forward } = activeTab(ws)
  if (!back.length) return ws
  const next = { path: back.at(-1)!, back: back.slice(0, -1), forward: path ? [path, ...forward] : forward }
  return update(ws, (tab) => (tab.id === ws.active ? { ...tab, ...next } : tab))
}

export function goForward(ws: Workspace): Workspace {
  const { path, back, forward } = activeTab(ws)
  if (!forward.length) return ws
  const next = { path: forward[0], back: path ? [...back, path] : back, forward: forward.slice(1) }
  return update(ws, (tab) => (tab.id === ws.active ? { ...tab, ...next } : tab))
}

export const selectTab = (ws: Workspace, id: number): Workspace =>
  id === ws.active || !ws.tabs.some((tab) => tab.id === id) ? ws : { ...ws, active: id }

export function stepTab(ws: Workspace, step: 1 | -1): Workspace {
  const index = ws.tabs.findIndex((tab) => tab.id === ws.active)
  return selectTab(ws, ws.tabs[(index + step + ws.tabs.length) % ws.tabs.length].id)
}

function keep(ws: Workspace, stays: (tab: Tab) => boolean): Workspace {
  const tabs = ws.tabs.filter(stays)
  if (tabs.length === ws.tabs.length) return ws
  if (!tabs.length) return { ...ws, tabs: [newTab(ws.nextId)], active: ws.nextId, nextId: ws.nextId + 1 }
  if (tabs.some((tab) => tab.id === ws.active)) return { ...ws, tabs }
  // Fica a vizinha da direita ou, na ponta, a da esquerda.
  const index = ws.tabs.findIndex((tab) => tab.id === ws.active)
  const next = ws.tabs.slice(index).find(stays) ?? ws.tabs.slice(0, index).findLast(stays)!
  return { ...ws, tabs, active: next.id }
}

export function closeTabs(ws: Workspace, closes: (tab: Tab) => boolean): Workspace {
  if (ws.tabs.length === 1 && !ws.tabs[0].path) return ws
  const closed = ws.tabs.flatMap((tab, index) => (closes(tab) && tab.path ? [{ tab, index }] : []))
  return { ...keep(ws, (tab) => !closes(tab)), closed: [...ws.closed, ...closed].slice(-HISTORY) }
}

export function reopenTab(ws: Workspace): Workspace {
  const last = ws.closed.at(-1)
  if (!last) return ws
  const tab = { ...last.tab, id: ws.nextId }
  const tabs = ws.tabs.length === 1 && !ws.tabs[0].path ? [tab] : ws.tabs.toSpliced(last.index, 0, tab)
  return { tabs, active: tab.id, closed: ws.closed.slice(0, -1), nextId: ws.nextId + 1 }
}

/** Põe a aba antes de outra, ou no fim. */
export function moveTab(ws: Workspace, id: number, before: number | null): Workspace {
  const tab = ws.tabs.find((tab) => tab.id === id)
  if (!tab || id === before) return ws
  const tabs = ws.tabs.filter((other) => other !== tab)
  const index = tabs.findIndex((other) => other.id === before)
  return { ...ws, tabs: tabs.toSpliced(index < 0 ? tabs.length : index, 0, tab) }
}

const mapPaths = (tab: Tab, change: (path: string) => string): Tab => ({
  ...tab,
  path: tab.path && change(tab.path),
  back: tab.back.map(change),
  forward: tab.forward.map(change)
})

export function pathMoved(ws: Workspace, from: string, to: string): Workspace {
  const change = (path: string) => movedPath(path, from, to)
  return { ...update(ws, (tab) => mapPaths(tab, change)), closed: ws.closed.map((item) => ({ ...item, tab: mapPaths(item.tab, change) })) }
}

const inside = (path: string, removed: string) => path === removed || path.startsWith(`${removed}/`)

/** Tira do histórico o que não existe mais. As abas continuam. */
export function forgetPath(ws: Workspace, removed: string): Workspace {
  const stays = (path: string) => !inside(path, removed)
  return {
    ...update(ws, (tab) => ({ ...tab, back: tab.back.filter(stays), forward: tab.forward.filter(stays) })),
    closed: ws.closed.filter(({ tab }) => stays(tab.path!))
  }
}

export const pathRemoved = (ws: Workspace, removed: string): Workspace =>
  forgetPath(keep(ws, (tab) => !tab.path || !inside(tab.path, removed)), removed)

export const saveWorkspace = ({ tabs, active }: Workspace) => ({ tabs, active })

/** Aceita só o que tem o formato certo. */
export function readWorkspace(saved: unknown): Workspace {
  const texts = (list: unknown) => (Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [])
  const { tabs, active } = (saved ?? {}) as Partial<Workspace>
  if (!Array.isArray(tabs) || !tabs.length) return emptyWorkspace()
  const list = tabs.map((tab, i) => ({
    id: i + 1,
    path: typeof tab?.path === 'string' ? tab.path : null,
    back: texts(tab?.back),
    forward: texts(tab?.forward)
  }))
  const index = tabs.findIndex((tab) => tab?.id === active)
  return { tabs: list, active: Math.max(0, index) + 1, closed: [], nextId: list.length + 1 }
}
