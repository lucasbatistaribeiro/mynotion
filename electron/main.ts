import { createHash } from 'node:crypto'
import { type FSWatcher, mkdirSync, watch } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, protocol, shell, utilityProcess, type UtilityProcess } from 'electron'
import type { VaultEvent } from '../src/platform/types'
import { readText, resolveInVault, writeText } from './files'
import type { IndexerMessage, IndexerRequest } from './indexer'
import type { SyncMessage, SyncRequest } from './sync'

const IMAGES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
}

// Usados nos testes. O app instalado ignora.
const testVault = app.isPackaged ? undefined : process.env.MYNOTION_COFRE
// Cofre na nuvem do protótipo: {"url", "user", "password"}. As telas de conexão são da fase 2.
const testSync = app.isPackaged ? undefined : process.env.MYNOTION_SYNC
if (!app.isPackaged && process.env.MYNOTION_DADOS) app.setPath('userData', process.env.MYNOTION_DADOS)

protocol.registerSchemesAsPrivileged([{ scheme: 'cofre', privileges: { standard: true, secure: true } }])

let win: BrowserWindow | null = null
let vault: { root: string; indexer: UtilityProcess; sync: UtilityProcess | null; watcher: FSWatcher } | null = null
let nextId = 0
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
const writes = new Set<Promise<unknown>>()

const emit = (event: VaultEvent) => {
  if (win && !win.isDestroyed()) win.webContents.send('vault:event', event)
}

function closeVault() {
  vault?.watcher.close()
  vault?.indexer.kill()
  // Pode parar no meio: a próxima rodada refaz o que faltou.
  vault?.sync?.kill()
  vault = null
  for (const { reject } of waiting.values()) reject(new Error('Cofre fechado'))
  waiting.clear()
}

async function openVault(root: string) {
  if (!(await stat(root)).isDirectory()) throw new Error('O cofre precisa ser uma pasta')
  closeVault()
  const folder = join(app.getPath('userData'), 'indices')
  mkdirSync(folder, { recursive: true })
  const id = createHash('sha1').update(root.toLowerCase()).digest('hex')
  const db = join(folder, `${id}.db`)

  const indexer = utilityProcess.fork(join(__dirname, 'indexer.js'))
  indexer.on('message', (message: IndexerMessage) => {
    if ('event' in message) return emit(message.event)
    const request = waiting.get(message.id)
    waiting.delete(message.id)
    if (message.error) request?.reject(new Error(message.error))
    else request?.resolve(message.result)
  })
  indexer.on('exit', (code) => {
    if (vault?.indexer !== indexer) return
    emit({ type: 'error', message: `O indexador parou (código ${code})` })
    for (const { reject } of waiting.values()) reject(new Error('O indexador parou'))
    waiting.clear()
  })
  const post = (request: IndexerRequest) => indexer.postMessage(request)

  const sync = testSync ? startSync(root, join(app.getPath('userData'), 'sincronizacao', `${id}.db`), testSync) : null

  // Junta os avisos do sistema, que chegam em rajada.
  let changed = new Set<string>()
  let missed = false
  let timer: NodeJS.Timeout | undefined
  const watcher = watch(root, { recursive: true }, (_, name) => {
    const path = name?.replaceAll('\\', '/')
    if (path?.split('/').some((part) => part.startsWith('.'))) return
    if (path) changed.add(path)
    else missed = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      const paths = [...changed]
      if (missed) post({ type: 'rescan' })
      else post({ type: 'paths', paths })
      emit({ type: 'changed', paths })
      sync?.postMessage({ type: 'changed' } satisfies SyncRequest)
      changed = new Set()
      missed = false
    }, 150)
  })
  watcher.on('error', (error) => emit({ type: 'error', message: `A pasta deixou de ser observada: ${error.message}` }))

  vault = { root, indexer, sync, watcher }
  post({ type: 'open', root, db })
  return root
}

function startSync(root: string, state: string, config: string) {
  const sync = utilityProcess.fork(join(__dirname, 'sync.js'))
  sync.on('message', (message: SyncMessage) => {
    if (vault?.sync !== sync) return
    if (message.state === 'synced') {
      const { copies, problems } = message.report
      emit({ type: 'sync', state: 'synced', copies, message: problems.map((p) => `${p.path}: ${p.reason}`).join('\n') })
    } else emit({ type: 'sync', ...message })
  })
  sync.on('exit', (code) => {
    if (vault?.sync === sync) emit({ type: 'sync', state: 'error', message: `A sincronização parou (código ${code})` })
  })
  sync.postMessage({ type: 'start', root, state, ...JSON.parse(config) } satisfies SyncRequest)
  return sync
}

function currentVault() {
  if (!vault) throw new Error('Nenhum cofre aberto')
  return vault
}

function ask(request: { type: 'search'; query: string } | { type: 'backlinks'; path: string }) {
  const { indexer } = currentVault()
  const id = ++nextId
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    indexer.postMessage({ ...request, id })
  })
}

function registerHandlers() {
  ipcMain.handle('vault:initial', () => (testVault ? openVault(testVault) : null))
  ipcMain.handle('vault:pick', async () => {
    const result = await dialog.showOpenDialog(win!, { title: 'Abrir cofre', properties: ['openDirectory'] })
    return result.canceled ? null : openVault(result.filePaths[0])
  })
  ipcMain.handle('file:read', async (_, path: unknown) => readText(await resolveInVault(currentVault().root, path)))
  ipcMain.handle('file:write', (_, path: unknown, text: string, hash: string) => {
    const { root } = currentVault()
    const write = resolveInVault(root, path).then((file) => {
      if (!/\.(md|canvas)$/i.test(file)) throw new Error('Só notas e canvas podem ser editados')
      return writeText(file, text, hash)
    })
    const done = write.catch(() => {}).finally(() => writes.delete(done))
    writes.add(done)
    return write
  })
  ipcMain.handle('index:search', (_, query: unknown) => ask({ type: 'search', query: String(query) }))
  ipcMain.handle('index:backlinks', (_, path: unknown) => ask({ type: 'backlinks', path: String(path) }))

  // Imagens do cofre. O front-end não lê o disco diretamente.
  protocol.handle('cofre', async (request) => {
    try {
      const file = await resolveInVault(currentVault().root, decodeURIComponent(new URL(request.url).pathname.slice(1)))
      const type = IMAGES[extname(file).toLowerCase()]
      if (!type) return new Response(null, { status: 415 })
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': type } })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    backgroundColor: '#1e1e1e',
    autoHideMenuBar: true,
    title: 'mynotion',
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_, __, allow) => allow(false))
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

void app.whenReady().then(() => {
  registerHandlers()
  createWindow()
})

// Espera o que ainda está sendo gravado antes de sair.
app.on('window-all-closed', async () => {
  while (writes.size) await Promise.all(writes)
  closeVault()
  app.quit()
})
