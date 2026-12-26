import type { UpdateState } from '../platform'
import { plural } from '../vault/names'

interface Props {
  index: string
  sync: { text: string; detail?: string } | null
  update: UpdateState
  onInstall(): void
  /** null: não há um texto aberto. */
  size: { words: number; characters: number } | null
  /** Quantas notas têm link para o arquivo aberto. null: a aba está vazia. */
  links: number | null
  onLinks(): void
}

/** A barra de baixo, igual em todo tipo de arquivo. */
export const StatusBar = ({ index, sync, update, onInstall, size, links, onLinks }: Props) => (
  <footer>
    <span className="index-status">{index}</span>
    {sync && (
      <span className="sync-status" title={sync.detail}>
        {sync.text}
      </span>
    )}
    {update.step === 'ready' && (
      <button className="update" title="Grava tudo, fecha, instala e abre de novo" onClick={onInstall}>
        Versão {update.version} pronta: reiniciar
      </button>
    )}
    {size && (
      <span className="size">
        {plural(size.words, 'palavra', 'palavras')}, {plural(size.characters, 'caractere', 'caracteres')}
      </span>
    )}
    {links !== null && <button onClick={onLinks}>{plural(links, 'link inverso', 'links inversos')}</button>}
  </footer>
)
