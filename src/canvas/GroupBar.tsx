import { NodeToolbar, Position, useViewportStore } from '@xyflow/react'
import { Bar } from '../ui/Bar'
import { ColorSample } from '../ui/ColorSample'
import { IconButton } from '../ui/IconButton'
import { AlignIcon, EditIcon, ImageIcon, TrashIcon, ZoomToIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { type CanvasNode, paperOf } from './json-canvas'

interface GroupBarProps {
  groups: CanvasNode[]
  colors: MenuItem[]
  /** Vazio quando não há o que alinhar. */
  alignments: MenuItem[]
  backgrounds: MenuItem[]
  onRemove(): void
  onZoom(): void
  onRename(): void
  showMenu(menu: MenuState): void
}

/** Os comandos dos grupos escolhidos, acima do nome deles. */
export function GroupBar({ groups, colors, alignments, backgrounds, onRemove, onZoom, onRename, showMenu }: GroupBarProps) {
  // O nome do grupo aumenta com o zoom, e a barra fica sempre acima dele.
  const zoom = useViewportStore((state) => state.transform[2])
  const [{ color }] = groups
  const same = groups.every((group) => group.color === color)
  const menu = (label: string, icon: React.ReactNode, items: MenuItem[], className?: string) => (
    <MenuButton label={label} items={items} showMenu={showMenu} above disabled={!items.length} className={className}>
      {icon}
    </MenuButton>
  )
  return (
    <NodeToolbar nodeId={groups.map((group) => group.id)} isVisible position={Position.Top} align="start" offset={34 * zoom + 10} style={{ zIndex: 1000 }} className="nodrag nopan">
      <Bar label="Grupo" className="item-bar">
        {menu('Cor', <ColorSample css={same && color ? paperOf(color) : 'transparent'} />, colors, 'color')}
        {groups.length === 1 && (
          <IconButton label="Mudar o nome" onClick={onRename}>
            <EditIcon />
          </IconButton>
        )}
        {menu(groups.length === 1 ? 'Alinhar o conteúdo' : 'Alinhar', <AlignIcon />, alignments)}
        {menu('Imagem de fundo', <ImageIcon />, backgrounds)}
        <IconButton label="Aproximar do grupo" onClick={onZoom}>
          <ZoomToIcon />
        </IconButton>
        <IconButton label="Remover o grupo" onClick={onRemove}>
          <TrashIcon />
        </IconButton>
      </Bar>
    </NodeToolbar>
  )
}
