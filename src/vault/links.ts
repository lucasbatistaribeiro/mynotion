import type { FileEntry } from '../platform'

/** Encontra o arquivo de um [[link]] pelo caminho completo ou pelo nome. */
export class LinkResolver {
  private byPath = new Map<string, string>()
  private byName = new Map<string, string>()

  constructor(files: FileEntry[]) {
    for (const { path } of files) {
      const key = path.toLowerCase()
      const name = key.slice(key.lastIndexOf('/') + 1)
      for (const k of [key, key.replace(/\.md$/, '')]) this.byPath.set(k, path)
      for (const k of [name, name.replace(/\.md$/, '')]) if (!this.byName.has(k)) this.byName.set(k, path)
    }
  }

  resolve(target: string) {
    const key = target.split('#')[0].trim().toLowerCase()
    return this.byPath.get(key) ?? this.byName.get(key) ?? null
  }
}
