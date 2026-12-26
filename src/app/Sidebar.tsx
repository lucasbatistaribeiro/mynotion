import type { ReactNode } from 'react'
import { IconButton } from '../ui/IconButton'
import { CollapseIcon, NewCanvasIcon, NewFolderIcon, NewNoteIcon, SettingsIcon, SortIcon, TrashIcon } from '../ui/icons'
import type { MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { Splitter } from '../ui/Splitter'
import { type Sort, SORTS } from './FileTree'
import { vaultName } from './VaultList'

export type LeftView = 'files' | 'search'

interface SidebarProps {
  width: number
  onWidth(width: number): void
  panel: LeftView
  onPanel(panel: LeftView): void
  vault: string
  onVaults(): void
  onTrash(): void
  onSettings(): void
  children: ReactNode
}

/** O painel esquerdo. O conteúdo é a árvore de arquivos ou a busca. */
export const Sidebar = ({ width, onWidth, panel, onPanel, vault, onVaults, onTrash, onSettings, children }: SidebarProps) => (
  <aside>
    <Splitter side="left" width={width} onChange={onWidth} />
    <nav>
      <button aria-pressed={panel === 'files'} onClick={() => onPanel('files')}>
        Arquivos
      </button>
      <button aria-pressed={panel === 'search'} onClick={() => onPanel('search')}>
        Busca
      </button>
    </nav>
    {children}
    <div className="side-foot">
      <button className="vault ellipsis" onClick={onVaults} title={`${vault}\nTrocar de cofre`}>
        {vaultName(vault)}
      </button>
      <IconButton label="Lixeira" onClick={onTrash}>
        <TrashIcon />
      </IconButton>
      <IconButton label="Configurações" shortcut="Ctrl+," onClick={onSettings}>
        <SettingsIcon />
      </IconButton>
    </div>
  </aside>
)

interface ToolbarProps {
  sort: Sort
  onSort(sort: Sort): void
  onNote(): void
  onCanvas(): void
  onFolder(): void
  onCollapse(): void
  showMenu(menu: MenuState): void
}

/** Os botões acima da árvore. */
export const FileToolbar = ({ sort, onSort, onNote, onCanvas, onFolder, onCollapse, showMenu }: ToolbarProps) => (
  <div className="toolbar">
    <IconButton label="Nova nota" shortcut="Ctrl+N" onClick={onNote}>
      <NewNoteIcon />
    </IconButton>
    <IconButton label="Novo canvas" onClick={onCanvas}>
      <NewCanvasIcon />
    </IconButton>
    <IconButton label="Nova pasta" onClick={onFolder}>
      <NewFolderIcon />
    </IconButton>
    <MenuButton label="Ordenar" showMenu={showMenu} items={(Object.keys(SORTS) as Sort[]).map((key) => ({ label: SORTS[key], checked: key === sort, run: () => onSort(key) }))}>
      <SortIcon />
    </MenuButton>
    <IconButton label="Recolher tudo" onClick={onCollapse}>
      <CollapseIcon />
    </IconButton>
  </div>
)
