/** Cofres abertos neste aparelho, do mais recente para o mais antigo. */
import { readFile, rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { RecentVault } from '../src/platform/types'

const LIMIT = 30
const file = () => join(app.getPath('userData'), 'cofres.json')

export async function knownVaults(): Promise<string[]> {
  try {
    const saved: unknown = JSON.parse(await readFile(file(), 'utf8'))
    return Array.isArray(saved) ? saved.filter((path) => typeof path === 'string') : []
  } catch {
    return []
  }
}

async function save(paths: string[]) {
  await writeFile(`${file()}.tmp`, JSON.stringify(paths, null, 2))
  await rename(`${file()}.tmp`, file())
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export const rememberVault = async (path: string) =>
  save([path, ...(await knownVaults()).filter((other) => !same(other, path))].slice(0, LIMIT))

export const forgetVault = async (path: string) => save((await knownVaults()).filter((other) => !same(other, path)))

export const isFolder = (path: string) => stat(path).then((info) => info.isDirectory(), () => false)

export const listVaults = async (): Promise<RecentVault[]> =>
  Promise.all((await knownVaults()).map(async (path) => ({ path, available: await isFolder(path) })))
