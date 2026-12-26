import { createHash } from 'node:crypto'
import { existsSync, type FSWatcher, mkdirSync, watch } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, shell, utilityProcess, type UtilityProcess } from 'electron'
import type { MoveResult, VaultEvent } from '../src/platform/types'
import { LinkUpdater } from '../src/vault/links'
import { isBase, isBoard, isImage, movedPath, opensInApp } from '../src/vault/names'
import { readStamp, readText, resolveInVault, writeText } from './files'
import type { IndexerMessage, IndexerRequest, Linking } from './indexer'
import type { SyncMessage, SyncRequest } from './sync'
import { forgetVault, isFolder, knownVaults, listVaults, rememberVault } from './vaults'
import { autoUpdate, currentTheme, loadTheme, rememberWindow, setAutoUpdate, setTheme, windowButtons, windowColor, windowPlace } from './preferences'
import { setSpelling, textMenu } from './spelling'
import { checkUpdates, installUpdate, startUpdates, updateState } from './updates'
import { loadSettings, saveSettings } from './vault-settings'
import { attach, createFile, createFolder, duplicate, listTrash, moveItem, moveToTrash, purge, restore } from './vault-files'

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
// Nos testes a janela não aparece, para não atrapalhar quem está usando o computador.
// No app instalado, quem diz é um arquivo na pasta de dados do teste, que continua valendo quando a atualização reabre o app.
const hidden = app.isPackaged ? existsSync(join(app.getPath('userData'), 'janela-oculta')) : process.env.MYNOTION_OCULTA === '1'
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
    if (vault?.indexer !== indexer) return // aviso atrasado do cofre anterior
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
  // A lista é só um atalho: se não der para gravar, o cofre abre do mesmo jeito.
  await rememberVault(root).catch(() => {})
  // Por último: a tela precisa saber que o cofre abriu antes de receber os avisos do índice.
  post({ type: 'open', root, db })
  setSpelling((await loadSettings(root)).spelling)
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

type Question =
  | { type: 'search'; query: string }
  | { type: 'backlinks'; path: string }
  | { type: 'tags' }
  | { type: 'pages'; paths?: string[] }
  | { type: 'linking'; from: string; to: string }

function ask(request: Question) {
  const { indexer } = currentVault()
  const id = ++nextId
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    indexer.postMessage({ ...request, id })
  })
}

let changes: Promise<unknown> = Promise.resolve()

/** Uma alteração na pasta por vez. O app espera por elas antes de fechar. */
function change<T>(task: (root: string) => Promise<T>): Promise<T> {
  const { root } = currentVault()
  const result = changes.then(() => {
    if (vault?.root !== root) throw new Error('Cofre fechado')
    return task(root)
  })
  const done = result.catch(() => {}).finally(() => writes.delete(done))
  changes = done
  writes.add(done)
  return result
}

async function move(root: string, from: string, to: string): Promise<MoveResult> {
  await resolveInVault(root, from)
  await resolveInVault(root, to)
  if (from === to) return { path: to, updated: 0, failed: [] }
  const { indexer } = currentVault()
  const { paths, sources } = (await ask({ type: 'linking', from, to })) as Linking
  await moveItem(root, from, to)
  const settings = await loadSettings(root)
  // As pastas escolhidas nas configurações acompanham a mudança.
  const { attachmentsFolder, newNotesFolder } = settings
  const folders = { attachmentsFolder: movedPath(attachmentsFolder, from, to), newNotesFolder: newNotesFolder && movedPath(newNotesFolder, from, to) }
  if (folders.attachmentsFolder !== attachmentsFolder || folders.newNotesFolder !== newNotesFolder) await saveSettings(root, folders).catch(() => {})
  emit({ type: 'moved', from, to })
  indexer.postMessage({ type: 'move', from, to } satisfies IndexerRequest)
  if (!settings.updateLinks) return { path: to, updated: 0, failed: [] }

  const updater = new LinkUpdater(paths, from, to)
  const updated: string[] = []
  const failed: string[] = []
  const queue = sources.map((source) => movedPath(source, from, to))
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let path; (path = queue.pop()) !== undefined; ) {
        try {
          if (await updateLinks(root, path, updater)) updated.push(path)
        } catch {
          failed.push(path)
        }
      }
    })
  )
  indexer.postMessage({ type: 'paths', paths: updated } satisfies IndexerRequest)
  // O aviso do sistema demora e pode chegar com um caminho que já mudou de novo.
  if (updated.length) emit({ type: 'changed', paths: updated })
  return { path: to, updated: updated.length, failed }
}

async function updateLinks(root: string, path: string, updater: LinkUpdater): Promise<boolean> {
  const file = await resolveInVault(root, path)
  for (let attempt = 0; attempt < 5; attempt++) {
    const { text, hash } = await readText(file)
    const next = isBoard(path) ? updater.canvas(text) : isBase(path) ? updater.base(text) : updater.note(text)
    if (next === text) return false
    // Se outro programa gravou enquanto isso, lê de novo.
    if ((await writeText(file, next, hash)).ok) return true
  }
  throw new Error('O arquivo não para de mudar')
}

function registerHandlers() {
  ipcMain.handle('vault:initial', async () => {
    const last = testVault || (await knownVaults())[0]
    return last && (await isFolder(last)) ? openVault(last) : null
  })
  ipcMain.handle('vault:list', () => listVaults())
  ipcMain.handle('vault:open', async (_, path: unknown) => {
    const known = (await knownVaults()).find((other) => other === path)
    if (!known) throw new Error('Esse cofre não está na lista')
    return openVault(known)
  })
  ipcMain.handle('vault:forget', async (_, path: unknown) => {
    await forgetVault(String(path))
    return listVaults()
  })
  ipcMain.handle('vault:pick', async () => {
    const result = await dialog.showOpenDialog(win!, { title: 'Abrir cofre', properties: ['openDirectory'] })
    return result.canceled ? null : openVault(result.filePaths[0])
  })
  ipcMain.handle('file:read', async (_, path: unknown) => {
    const file = await resolveInVault(currentVault().root, path)
    return isImage(file) ? readStamp(file) : readText(file)
  })
  ipcMain.handle('file:write', (_, path: unknown, text: string, hash: string) =>
    change(async (root) => {
      const file = await resolveInVault(root, path)
      if (!opensInApp(file)) throw new Error('Este tipo de arquivo não pode ser editado')
      const result = await writeText(file, text, hash)
      // Sem esperar o aviso do sistema, para os links novos já contarem se algo for renomeado agora.
      vault?.indexer.postMessage({ type: 'paths', paths: [path as string] } satisfies IndexerRequest)
      return result
    })
  )
  ipcMain.handle('file:create', (_, path: unknown) => change((root) => createFile(root, String(path))))
  ipcMain.handle('file:attach', (_, name: unknown, data: unknown) =>
    change(async (root) => {
      const path = await attach(root, (await loadSettings(root)).attachmentsFolder, String(name), data)
      vault?.indexer.postMessage({ type: 'paths', paths: [path] } satisfies IndexerRequest)
      return path
    })
  )
  ipcMain.handle('folder:create', (_, parent: unknown) => change((root) => createFolder(root, String(parent))))
  ipcMain.handle('file:duplicate', (_, path: unknown) => change((root) => duplicate(root, String(path))))
  ipcMain.handle('item:move', (_, from: unknown, to: unknown) => change((root) => move(root, String(from), String(to))))
  ipcMain.handle('item:trash', (_, path: unknown) => change((root) => moveToTrash(root, String(path))))
  ipcMain.handle('trash:list', () => listTrash(currentVault().root))
  ipcMain.handle('trash:restore', (_, id: unknown) => change((root) => restore(root, id)))
  ipcMain.handle('trash:purge', (_, ids: unknown) => change((root) => purge(root, ids)))
  ipcMain.handle('item:show', async (_, path: unknown) => shell.showItemInFolder(await resolveInVault(currentVault().root, path)))
  ipcMain.handle('index:search', (_, query: unknown) => ask({ type: 'search', query: String(query) }))
  ipcMain.handle('index:backlinks', (_, path: unknown) => ask({ type: 'backlinks', path: String(path) }))

  ipcMain.handle('index:tags', () => ask({ type: 'tags' }))
  ipcMain.handle('index:pages', (_, paths: unknown) => ask({ type: 'pages', paths: Array.isArray(paths) ? paths.map(String) : undefined }))
  ipcMain.handle('settings:read', () => loadSettings(currentVault().root))
  ipcMain.handle('settings:save', (_, changes: unknown) =>
    change(async (root) => {
      const settings = await saveSettings(root, changes)
      setSpelling(settings.spelling)
      return settings
    })
  )
  ipcMain.handle('vault:show', async () => {
    const problem = await shell.openPath(currentVault().root)
    if (problem) throw new Error(problem)
  })
  ipcMain.handle('theme:read', () => currentTheme())
  ipcMain.handle('theme:save', (_, theme: unknown) => setTheme(theme))
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('update:state', () => updateState())
  ipcMain.handle('update:check', () => checkUpdates())
  ipcMain.handle('update:install', async () => {
    while (writes.size) await Promise.all(writes)
    installUpdate()
  })
  ipcMain.handle('update:auto', () => autoUpdate())
  ipcMain.handle('update:set-auto', (_, on: unknown) => setAutoUpdate(on))
  ipcMain.handle('app:licenses', () =>
    readFile(join(__dirname, '../licencas.txt'), 'utf8').catch(() => 'A lista é gerada ao compilar o app com npm run build.')
  )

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
  const place = windowPlace()
  win = new BrowserWindow({
    ...place.bounds,
    show: !hidden,
    minWidth: 500,
    minHeight: 400,
    backgroundColor: windowColor(),
    autoHideMenuBar: true,
    // O nome só aparece na barra de tarefas.
    title: 'mynotion',
    titleBarStyle: 'hidden',
    titleBarOverlay: windowButtons(),
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Sem isto, uma janela oculta desenha um quadro por segundo depois do primeiro arrasto.
      offscreen: hidden
    }
  })
  if (place.maximized && !hidden) win.maximize()
  win.on('close', () => rememberWindow(win!))
  textMenu(win)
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

/** O menu padrão do Electron fecha a janela com Ctrl+W e recarrega com Ctrl+R. Este só tem o zoom. */
function createMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Exibir',
        submenu: [
          { role: 'zoomIn', label: 'Aumentar' },
          { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false },
          { role: 'zoomOut', label: 'Diminuir' },
          { role: 'resetZoom', label: 'Tamanho normal' },
          ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])
        ]
      }
    ])
  )
}

// Duas janelas gravariam no mesmo cofre e no mesmo índice. A segunda só traz a primeira para a frente.
if (app.requestSingleInstanceLock()) void app.whenReady().then(startApp)
else app.quit()
app.on('second-instance', () => {
  if (!win || win.isDestroyed() || hidden) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

function startApp() {
  loadTheme()
  nativeTheme.on('updated', () => {
    if (!win || win.isDestroyed()) return
    win.setBackgroundColor(windowColor())
    win.setTitleBarOverlay(windowButtons())
  })
  setSpelling('off')
  createMenu()
  registerHandlers()
  createWindow()
  startUpdates((state) => {
    if (win && !win.isDestroyed()) win.webContents.send('update:event', state)
  })
}

// Espera o que ainda está sendo gravado antes de sair.
app.on('window-all-closed', async () => {
  while (writes.size) await Promise.all(writes)
  closeVault()
  app.quit()
})
