import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, realpath, rename, rm } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { FileContent, WriteResult } from '../src/platform/types'

export const sha = (data: Buffer) => createHash('sha1').update(data).digest('hex')

const missing = (error: unknown) => {
  const code = (error as NodeJS.ErrnoException)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/** Lê um arquivo que pode não existir. Outros erros, como arquivo em uso, não são confundidos com ausência. */
export async function readIfExists(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file)
  } catch (error) {
    if (missing(error)) return null
    throw error
  }
}

/** O próprio caminho ou, se ele ainda não existe, a primeira pasta acima que existe. */
async function existingAncestor(path: string): Promise<string> {
  for (;;) {
    try {
      await realpath(path)
      return path
    } catch (error) {
      if (!missing(error) || dirname(path) === path) throw error
      path = dirname(path)
    }
  }
}

/** Converte um caminho do cofre em caminho do disco e recusa o que sai do cofre. */
export async function resolveInVault(root: string, path: unknown): Promise<string> {
  if (typeof path !== 'string' || !path || path.includes('\0') || isAbsolute(path)) {
    throw new Error('Caminho inválido')
  }
  const full = resolve(root, path)
  const rel = relative(root, full)
  if (!rel || isAbsolute(rel) || rel.split(sep).some((part) => part.startsWith('.'))) {
    throw new Error('Caminho fora do cofre')
  }
  // Um atalho dentro do cofre também não pode levar para fora dele.
  const realRel = relative(await realpath(root), await realpath(await existingAncestor(full)))
  if (isAbsolute(realRel) || realRel.split(sep)[0] === '..') throw new Error('Caminho fora do cofre')
  return full
}

/** De uma imagem, o app só precisa saber se ela mudou. */
export const readStamp = async (file: string): Promise<FileContent> => ({ text: '', hash: sha(await readFile(file)) })

export async function readText(file: string): Promise<FileContent> {
  const data = await readFile(file)
  try {
    // ignoreBOM mantém o BOM no texto, para ele voltar ao arquivo ao salvar.
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
    return { text, hash: sha(data) }
  } catch {
    throw new Error('O arquivo não está em UTF-8. Ele não foi aberto para não ser corrompido.')
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** O antivírus e o backup podem segurar o arquivo por um instante no Windows. */
export async function renameWithRetry(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(from, to)
    } catch (error) {
      if (attempt >= 5 || missing(error)) throw error
      await wait(40 * 2 ** attempt)
    }
  }
}

/** Arquivos temporários do app. Só sobram se ele for encerrado no meio de uma gravação. */
export const isTemp = (name: string) => /^\.mynotion-[\da-f-]{36}\.tmp$/.test(name)

/**
 * Grava num arquivo temporário e troca, para uma queda no meio não corromper o arquivo.
 * Só troca se o arquivo ainda tiver o hash esperado. Com null, ele não pode existir.
 */
export async function replaceFile(file: string, data: Buffer, expectedHash: string | null): Promise<boolean> {
  const temp = join(dirname(file), `.mynotion-${randomUUID()}.tmp`)
  await mkdir(dirname(file), { recursive: true })
  try {
    const handle = await open(temp, 'wx')
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
    // Confere no último instante, para não passar por cima de quem gravou enquanto isso.
    const current = await readIfExists(file)
    if ((current && sha(current)) !== expectedHash) {
      await rm(temp, { force: true })
      return false
    }
    await renameWithRetry(temp, file)
    return true
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

export async function writeText(file: string, text: string, expectedHash: string): Promise<WriteResult> {
  const data = Buffer.from(text, 'utf8')
  return (await replaceFile(file, data, expectedHash)) ? { ok: true, hash: sha(data) } : { ok: false, reason: 'changed' }
}
