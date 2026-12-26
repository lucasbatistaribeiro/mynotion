import type { Property } from '../vault/properties'
import type { VaultSettings } from '../vault/vault-settings'

/** Interface única entre o front-end e o aparelho. O Android terá outra implementação. */
export interface FileEntry {
  path: string
  size: number
  mtime: number
}

/** O que as bases mostram de cada arquivo. */
export interface PageInfo extends FileEntry {
  /** Quando foi criado. */
  ctime: number
  /** Sem #, em minúsculas. */
  tags: string[]
  /** Os destinos dos [[links]]. */
  links: string[]
  /** null se o YAML tem um erro. */
  props: Property[] | null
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

export interface TagCount {
  tag: string
  count: number
}

export interface RecentVault {
  path: string
  /** Falso se a pasta sumiu. */
  available: boolean
}

export interface SearchResult {
  hits: SearchHit[]
  ms: number
}

export type VaultEvent =
  | { type: 'files'; files: FileEntry[]; folders: string[] }
  /** Enviado antes de qualquer aviso de mudança, para a nota aberta acompanhar o arquivo. */
  | { type: 'moved'; from: string; to: string }
  | { type: 'progress'; done: number; total: number }
  | { type: 'ready'; indexed: number; removed: number; total: number; ms: number }
  | { type: 'changed'; paths: string[] }
  | { type: 'sync'; state: 'syncing' | 'synced' | 'offline' | 'error'; message?: string; copies?: string[] }
  | { type: 'error'; message: string }

export interface MoveResult {
  path: string
  /** Arquivos que tinham links para o que foi movido. */
  updated: number
  /** Arquivos cujos links não puderam ser atualizados. */
  failed: string[]
}

export interface TrashItem {
  id: string
  /** Caminho de origem. */
  path: string
  folder: boolean
  deletedAt: number
}

export type Theme = 'system' | 'light' | 'dark'

export type UpdateState =
  /** off: o app não está instalado. current: já é a versão mais nova. */
  | { step: 'off' | 'idle' | 'checking' | 'current' }
  | { step: 'downloading'; version: string; percent: number }
  | { step: 'ready'; version: string }
  | { step: 'error'; message: string }

export interface Platform {
  pickVault(): Promise<string | null>
  /** Abre o último cofre, se ele ainda estiver acessível. */
  openInitialVault(): Promise<string | null>
  /** Cofres já abertos neste aparelho, do mais recente para o mais antigo. */
  listVaults(): Promise<RecentVault[]>
  /** Só abre um cofre da lista. */
  openVault(path: string): Promise<string>
  /** Tira da lista. Não apaga nada. */
  forgetVault(path: string): Promise<RecentVault[]>
  readFile(path: string): Promise<FileContent>
  /** Só grava se o arquivo ainda tiver o hash esperado. */
  writeFile(path: string, text: string, expectedHash: string): Promise<WriteResult>
  /** Cria uma nota, um canvas, uma timeline ou uma base. Se o nome estiver em uso, ganha um número. Devolve o caminho criado. */
  createFile(path: string): Promise<string>
  /** Guarda um arquivo na pasta de anexos. Devolve o caminho criado. */
  attach(name: string, data: ArrayBuffer): Promise<string>
  createFolder(parent: string): Promise<string>
  duplicate(path: string): Promise<string>
  /** Renomeia ou move um arquivo ou uma pasta e atualiza os links. */
  move(from: string, to: string): Promise<MoveResult>
  /** Devolve o identificador do item na lixeira. */
  trash(path: string): Promise<string>
  listTrash(): Promise<TrashItem[]>
  restore(id: string): Promise<string>
  /** Apaga de vez. */
  purge(ids: string[]): Promise<void>
  showInFolder(path: string): Promise<void>
  /** Palavras e #tags. */
  search(query: string): Promise<SearchResult>
  backlinks(path: string): Promise<string[]>
  tags(): Promise<TagCount[]>
  /** Os arquivos com as propriedades deles, já com as últimas mudanças. Sem caminhos, todos. */
  pages(paths?: string[]): Promise<PageInfo[]>
  vaultSettings(): Promise<VaultSettings>
  /** Muda só os campos dados. Devolve todos. */
  saveVaultSettings(changes: Partial<VaultSettings>): Promise<VaultSettings>
  /** Abre a pasta do cofre no Explorador de Arquivos. */
  showVault(): Promise<void>
  theme(): Promise<Theme>
  setTheme(theme: Theme): Promise<Theme>
  version(): Promise<string>
  updateState(): Promise<UpdateState>
  onUpdate(listener: (state: UpdateState) => void): () => void
  checkUpdates(): Promise<void>
  /** Fecha o app, instala e abre de novo. Grave tudo antes. */
  installUpdate(): Promise<void>
  autoUpdate(): Promise<boolean>
  setAutoUpdate(on: boolean): Promise<boolean>
  /** As licenças dos componentes usados no app. */
  licenses(): Promise<string>
  onVaultEvent(listener: (event: VaultEvent) => void): () => void
  /** A versão faz a imagem ser lida de novo quando ela muda. */
  assetUrl(path: string, version?: string): string
}
