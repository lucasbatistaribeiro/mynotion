import { createHash, randomUUID } from 'node:crypto'
import { open, readFile, realpath, rename, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { FileContent, WriteResult } from '../src/platform/types'

const sha = (data: Buffer) => createHash('sha1').update(data).digest('hex')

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
  const realRel = relative(await realpath(root), await realpath(full))
  if (isAbsolute(realRel) || realRel.split(sep)[0] === '..') throw new Error('Caminho fora do cofre')
  return full
}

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

/** Grava num arquivo temporário e troca, para uma queda no meio não corromper a nota. */
export async function writeText(file: string, text: string, expectedHash: string): Promise<WriteResult> {
  if (sha(await readFile(file)) !== expectedHash) return { ok: false, reason: 'changed' }
  const data = Buffer.from(text, 'utf8')
  const temp = join(dirname(file), `.${basename(file)}.${randomUUID()}.tmp`)
  try {
    const handle = await open(temp, 'wx')
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(temp, file)
        break
      } catch (error) {
        // Antivírus e backup podem segurar o arquivo por um instante no Windows.
        if (attempt >= 5) throw error
        await wait(40 * 2 ** attempt)
      }
    }
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
  return { ok: true, hash: sha(data) }
}
