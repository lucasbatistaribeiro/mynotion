/** Criar, mover, duplicar e excluir arquivos do cofre. */
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { TrashItem } from '../src/platform/types'
import { baseOf, isBase, joinPath, nameProblem, opensInApp } from '../src/vault/names'
import { renameWithRetry, resolveInVault } from './files'

const exists = (file: string) => stat(file).then(() => true, () => false)
const hasCode = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code

/** "Nome", "Nome 1", "Nome 2"... até achar um livre. */
function* candidates(path: string, folder = false) {
  yield path
  const dot = folder ? -1 : baseOf(path).lastIndexOf('.')
  const split = dot > 0 ? path.length - baseOf(path).length + dot : path.length
  for (let n = 1; ; n++) yield `${path.slice(0, split)} ${n}${path.slice(split)}`
}

/** Tenta cada nome até um não existir. A criação precisa falhar com EEXIST se o nome estiver em uso. */
async function firstFree(root: string, names: Iterable<string>, create: (file: string) => Promise<unknown>): Promise<string> {
  for (const path of names) {
    const file = await resolveInVault(root, path)
    try {
      await create(file)
      return path
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error
    }
  }
  throw new Error('Nenhum nome livre')
}

function checkName(path: string) {
  const problem = nameProblem(baseOf(path))
  if (problem) throw new Error(problem)
}

/** Começa com todas as páginas do cofre, sem imagens nem outros arquivos. */
const NEW_BASE = `filters:
  and:
    - file.ext == "md"
views:
  - type: table
    name: Tabela
    order:
      - file.name
`

export function createFile(root: string, path: string): Promise<string> {
  if (!opensInApp(path)) throw new Error('Este tipo de arquivo não pode ser criado')
  path.split('/').forEach(checkName)
  const text = /\.canvas$/i.test(path) ? '{\n\t"nodes": [],\n\t"edges": []\n}' : /\.timeline$/i.test(path) ? '{\n\t"nodes": []\n}' : isBase(path) ? NEW_BASE : ''
  return firstFree(root, candidates(path), async (file) => {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, text, { flag: 'wx' })
  })
}

const MAX_ATTACHMENT = 200 * 1024 * 1024

export function attach(root: string, folder: string, name: string, data: unknown): Promise<string> {
  if (!(data instanceof ArrayBuffer)) throw new Error('Arquivo inválido')
  if (data.byteLength > MAX_ATTACHMENT) throw new Error('O arquivo passa de 200 MB. Copie-o direto para a pasta do cofre.')
  // Estes caracteres são aceitos pelo Windows, mas quebrariam o link.
  const safe = name.replace(/[#^[\]|]/g, '-').replace(/^\.+/, '')
  const problem = nameProblem(safe)
  if (problem) throw new Error(problem)
  return firstFree(root, candidates(joinPath(folder, safe)), async (file) => {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, Buffer.from(data), { flag: 'wx' })
  })
}

export const createFolder = (root: string, parent: string) =>
  firstFree(root, candidates(joinPath(parent, 'Nova pasta'), true), (file) => mkdir(file))

export function duplicate(root: string, path: string): Promise<string> {
  const names = candidates(path)
  names.next()
  return resolveInVault(root, path).then((source) =>
    firstFree(root, names, (file) => copyFile(source, file, constants.COPYFILE_EXCL))
  )
}

/** Move um arquivo ou uma pasta. Nunca passa por cima de outro. */
export async function moveItem(root: string, from: string, to: string) {
  const [source, target] = [await resolveInVault(root, from), await resolveInVault(root, to)]
  if (baseOf(from) !== baseOf(to)) checkName(to)
  if (to.toLowerCase().startsWith(`${from.toLowerCase()}/`)) throw new Error('Uma pasta não pode ir para dentro dela mesma.')
  // Mudar só maiúsculas aponta para o mesmo arquivo.
  if (from.toLowerCase() !== to.toLowerCase() && (await exists(target))) {
    throw new Error(`Já existe "${baseOf(to)}" nessa pasta. Escolha outro nome.`)
  }
  if (!(await exists(source))) throw new Error(`"${baseOf(from)}" não está mais no cofre.`)
  await mkdir(dirname(target), { recursive: true })
  await renameWithRetry(source, target)
}

// Lixeira: .mynotion/trash/<id>/<caminho de origem>, com os dados ao lado em <id>.json.

const trashOf = (root: string) => join(root, '.mynotion', 'trash')
const isId = (id: unknown): id is string => typeof id === 'string' && /^[\w -]+$/.test(id)

export async function moveToTrash(root: string, path: string): Promise<string> {
  const source = await resolveInVault(root, path)
  const folder = (await stat(source)).isDirectory()
  const now = new Date()
  const id = `${now.toISOString().replace(/[:.]/g, '-')} ${randomUUID().slice(0, 8)}`
  const target = join(trashOf(root), id, path)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(join(trashOf(root), `${id}.json`), JSON.stringify({ path, folder, deletedAt: now.getTime() }))
  try {
    await renameWithRetry(source, target)
  } catch (error) {
    await deleteItem(root, id)
    throw error
  }
  return id
}

async function readItem(root: string, id: string): Promise<TrashItem | null> {
  const box = join(trashOf(root), id)
  try {
    const data = JSON.parse(await readFile(`${box}.json`, 'utf8'))
    if (typeof data.path === 'string' && (await exists(join(box, data.path)))) {
      return { id, path: data.path, folder: data.folder === true, deletedAt: Number(data.deletedAt) || 0 }
    }
  } catch {
    // Sem os dados, a origem é deduzida pela própria estrutura.
  }
  let path = ''
  for (;;) {
    const info = await stat(join(box, path)).catch(() => null)
    if (!info) return null
    const inside = info.isDirectory() ? await readdir(join(box, path)) : []
    if (inside.length === 1) path = joinPath(path, inside[0])
    else return path ? { id, path, folder: info.isDirectory(), deletedAt: (await stat(box)).ctimeMs } : null
  }
}

export async function listTrash(root: string): Promise<TrashItem[]> {
  const entries = await readdir(trashOf(root), { withFileTypes: true }).catch((error) => {
    if (hasCode(error, 'ENOENT')) return []
    throw error
  })
  const items = await Promise.all(entries.filter((entry) => entry.isDirectory() && isId(entry.name)).map((entry) => readItem(root, entry.name)))
  return items.filter((item) => item !== null).sort((a, b) => b.deletedAt - a.deletedAt)
}

/** Devolve ao lugar de origem. Se o nome estiver em uso, ganha um número. */
export async function restore(root: string, id: unknown): Promise<string> {
  const item = isId(id) ? await readItem(root, id) : null
  if (!item) throw new Error('Este item não está mais na lixeira.')
  const path = await firstFree(root, candidates(item.path, item.folder), async (file) => {
    if (await exists(file)) throw Object.assign(new Error(), { code: 'EEXIST' })
    await mkdir(dirname(file), { recursive: true })
    await renameWithRetry(join(trashOf(root), item.id, item.path), file)
  })
  await deleteItem(root, item.id)
  return path
}

async function deleteItem(root: string, id: string) {
  await rm(join(trashOf(root), id), { recursive: true, force: true, maxRetries: 5 })
  await rm(join(trashOf(root), `${id}.json`), { force: true })
}

/** Apaga de vez. A interface confirma antes. */
export async function purge(root: string, ids: unknown) {
  if (!Array.isArray(ids) || !ids.every(isId)) throw new Error('Item inválido')
  for (const id of ids) await deleteItem(root, id)
}

