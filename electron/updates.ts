/** Procura, baixa e instala versões novas. Só no app instalado. */
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../src/platform/types'
import { autoUpdate } from './preferences'

const FIRST_CHECK = 5_000
const INTERVAL = 4 * 60 * 60 * 1000

let state: UpdateState = { step: app.isPackaged ? 'idle' : 'off' }
let version = ''
export const updateState = () => state

export function startUpdates(onChange: (state: UpdateState) => void) {
  if (!app.isPackaged) return
  const change = (next: UpdateState) => onChange((state = next))
  // O que foi baixado e não foi instalado pelo botão entra quando o app fecha.
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => change({ step: 'checking' }))
  autoUpdater.on('update-not-available', () => change({ step: 'current' }))
  autoUpdater.on('update-available', (info) => {
    version = info.version
    change({ step: 'downloading', version, percent: 0 })
  })
  autoUpdater.on('download-progress', ({ percent }) => {
    const whole = Math.floor(percent)
    if (state.step === 'downloading' && state.percent !== whole) change({ step: 'downloading', version, percent: whole })
  })
  autoUpdater.on('update-downloaded', (info) => change({ step: 'ready', version: info.version }))
  autoUpdater.on('error', (error) => change({ step: 'error', message: reason(error) }))
  const automatic = () => void (autoUpdate() && checkUpdates())
  setTimeout(automatic, FIRST_CHECK)
  setInterval(automatic, INTERVAL)
}

function reason(error: Error) {
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK|ERR_CONNECTION|ERR_TIMED_OUT/.test(error.message)) return 'Sem conexão com o servidor de versões.'
  return error.message.split('\n')[0].slice(0, 200)
}

export async function checkUpdates() {
  if (!app.isPackaged || state.step === 'checking' || state.step === 'downloading' || state.step === 'ready') return
  // O motivo chega pelo evento de erro.
  await autoUpdater.checkForUpdates().catch(() => {})
}

/** Fecha, instala e abre de novo. Quem chama já gravou tudo. */
export function installUpdate() {
  if (state.step !== 'ready') throw new Error('Nenhuma atualização pronta.')
  autoUpdater.quitAndInstall(true, true)
}
