import { contextBridge, ipcRenderer } from 'electron'
import type { VaultEvent } from '../src/platform/types'

contextBridge.exposeInMainWorld('mynotion', {
  pickVault: () => ipcRenderer.invoke('vault:pick'),
  openInitialVault: () => ipcRenderer.invoke('vault:initial'),
  listVaults: () => ipcRenderer.invoke('vault:list'),
  openVault: (path: string) => ipcRenderer.invoke('vault:open', path),
  forgetVault: (path: string) => ipcRenderer.invoke('vault:forget', path),
  readFile: (path: string) => ipcRenderer.invoke('file:read', path),
  writeFile: (path: string, text: string, expectedHash: string) =>
    ipcRenderer.invoke('file:write', path, text, expectedHash),
  createFile: (path: string) => ipcRenderer.invoke('file:create', path),
  attach: (name: string, data: ArrayBuffer) => ipcRenderer.invoke('file:attach', name, data),
  createFolder: (parent: string) => ipcRenderer.invoke('folder:create', parent),
  duplicate: (path: string) => ipcRenderer.invoke('file:duplicate', path),
  move: (from: string, to: string) => ipcRenderer.invoke('item:move', from, to),
  trash: (path: string) => ipcRenderer.invoke('item:trash', path),
  listTrash: () => ipcRenderer.invoke('trash:list'),
  restore: (id: string) => ipcRenderer.invoke('trash:restore', id),
  purge: (ids: string[]) => ipcRenderer.invoke('trash:purge', ids),
  showInFolder: (path: string) => ipcRenderer.invoke('item:show', path),
  search: (query: string) => ipcRenderer.invoke('index:search', query),
  backlinks: (path: string) => ipcRenderer.invoke('index:backlinks', path),
  tags: () => ipcRenderer.invoke('index:tags'),
  onVaultEvent: (listener: (event: VaultEvent) => void) => {
    const handler = (_: unknown, event: VaultEvent) => listener(event)
    ipcRenderer.on('vault:event', handler)
    return () => ipcRenderer.off('vault:event', handler)
  }
})
