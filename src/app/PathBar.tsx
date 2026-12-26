import { IconButton } from '../ui/IconButton'
import { BackIcon, ForwardIcon, MoreIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { NameInput } from '../ui/NameInput'
import { folderOf, titleOf } from '../vault/names'
import type { SaveStatus } from '../vault/open-file'

interface Props {
  /** null: a aba está vazia. */
  path: string | null
  status: SaveStatus
  /** false: não há para onde ir. */
  back: false | (() => void)
  forward: false | (() => void)
  /** O nome está sendo escrito aqui. O de uma página é escrito no topo dela. */
  editing: boolean
  onEdit(): void
  onRename(name: string): Promise<string | null>
  onDone(): void
  menu(): MenuItem[]
  showMenu(menu: MenuState): void
}

const textOf = (status: SaveStatus) => (status === 'saved' ? 'Salvo' : status === 'pending' ? 'Salvando…' : status === 'conflict' ? 'Não salvo' : status.error)

/** A barra de cima, igual em todo tipo de arquivo: voltar, avançar, o caminho e as opções. */
export const PathBar = ({ path, status, back, forward, editing, onEdit, onRename, onDone, menu, showMenu }: Props) => (
  <header>
    <IconButton label="Voltar" shortcut="Alt+←" disabled={!back} onClick={() => back && back()}>
      <BackIcon />
    </IconButton>
    <IconButton label="Avançar" shortcut="Alt+→" disabled={!forward} onClick={() => forward && forward()}>
      <ForwardIcon />
    </IconButton>
    {path && (
      <>
        {folderOf(path) && <span className="crumbs ellipsis">{folderOf(path).replaceAll('/', ' / ')} /</span>}
        {editing ? (
          <NameInput name={titleOf(path)} label="Título" onSubmit={onRename} onClose={onDone} />
        ) : (
          <button className="title ellipsis" title={`${path}\nRenomear (F2)`} onClick={onEdit}>
            {titleOf(path)}
          </button>
        )}
        <span className="header-end">
          <span className="save-status">{textOf(status)}</span>
          <MenuButton label="Mais opções" showMenu={showMenu} items={menu}>
            <MoreIcon />
          </MenuButton>
        </span>
      </>
    )}
  </header>
)
