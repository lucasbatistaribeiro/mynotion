import { contextBridge, ipcRenderer } from 'electron'
import type { VaultEvent } from '../src/platform/types'

contextBridge.exposeInMainWorld('mynotion', {
  pickVault: () => ipcRenderer.invoke('vault:pick'),
  openInitialVault: () => ipcRenderer.invoke('vault:initial'),
  readFile: (path: string) => ipcRenderer.invoke('file:read', path),
  writeFile: (path: string, text: string, expectedHash: string) =>
    ipcRenderer.invoke('file:write', path, text, expectedHash),
  search: (query: string) => ipcRenderer.invoke('index:search', query),
  backlinks: (path: string) => ipcRenderer.invoke('index:backlinks', path),
  onVaultEvent: (listener: (event: VaultEvent) => void) => {
    const handler = (_: unknown, event: VaultEvent) => listener(event)
    ipcRenderer.on('vault:event', handler)
    return () => ipcRenderer.off('vault:event', handler)
  }
})
