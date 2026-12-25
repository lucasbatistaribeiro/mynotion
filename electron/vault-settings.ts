/** Lê e grava .mynotion/settings.json. Campos que o app não conhece são mantidos. */
import { join } from 'node:path'
import { DEFAULTS, validSettings, type VaultSettings } from '../src/vault/vault-settings'
import { readIfExists, replaceFile, sha } from './files'

const fileOf = (root: string) => join(root, '.mynotion', 'settings.json')

async function read(root: string): Promise<{ saved: Record<string, unknown>; hash: string | null }> {
  const data = await readIfExists(fileOf(root))
  if (!data) return { saved: {}, hash: null }
  const saved: unknown = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''))
  if (typeof saved !== 'object' || !saved || Array.isArray(saved)) throw new SyntaxError('Não é um objeto')
  return { saved: saved as Record<string, unknown>, hash: sha(data) }
}

/** Com um erro no arquivo, valem os valores padrão. */
export async function loadSettings(root: string): Promise<VaultSettings> {
  const { saved } = await read(root).catch(() => ({ saved: {} }))
  return { ...DEFAULTS, ...validSettings(saved) }
}

export async function saveSettings(root: string, changes: unknown): Promise<VaultSettings> {
  const current = await read(root).catch((error) => {
    if (error instanceof SyntaxError) throw new Error('O arquivo .mynotion/settings.json do cofre tem um erro. Corrija ou apague o arquivo para mudar as configurações.')
    throw error
  })
  const next = { ...current.saved, ...validSettings(changes) }
  if (!(await replaceFile(fileOf(root), Buffer.from(`${JSON.stringify(next, null, 2)}\n`), current.hash))) {
    throw new Error('As configurações mudaram em outro lugar. Tente de novo.')
  }
  return { ...DEFAULTS, ...validSettings(next) }
}
