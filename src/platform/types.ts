/** Interface única entre o front-end e o aparelho. O Android terá outra implementação. */
export interface FileEntry {
  path: string
  size: number
}

export interface FileContent {
  text: string
  hash: string
}

export type WriteResult = { ok: true; hash: string } | { ok: false; reason: 'changed' }

export interface SearchHit {
  path: string
  /** Trecho com os termos entre \u0001 e \u0002. */
  snippet: string
}

export interface SearchResult {
  hits: SearchHit[]
  ms: number
}

export type VaultEvent =
  | { type: 'files'; files: FileEntry[] }
  | { type: 'progress'; done: number; total: number }
  | { type: 'ready'; indexed: number; removed: number; total: number; ms: number }
  | { type: 'changed'; paths: string[] }
  | { type: 'sync'; state: 'syncing' | 'synced' | 'offline' | 'error'; message?: string; copies?: string[] }
  | { type: 'error'; message: string }

export interface Platform {
  pickVault(): Promise<string | null>
  /** Abre o cofre passado ao iniciar o app, se houver. */
  openInitialVault(): Promise<string | null>
  readFile(path: string): Promise<FileContent>
  /** Só grava se o arquivo ainda tiver o hash esperado. */
  writeFile(path: string, text: string, expectedHash: string): Promise<WriteResult>
  search(query: string): Promise<SearchResult>
  backlinks(path: string): Promise<string[]>
  onVaultEvent(listener: (event: VaultEvent) => void): () => void
  assetUrl(path: string): string
}
