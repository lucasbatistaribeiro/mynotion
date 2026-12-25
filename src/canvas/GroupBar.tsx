import { NodeToolbar, Position, useViewportStore } from '@xyflow/react'
import { AlignIcon, ChevronIcon, EditIcon, ImageIcon, TrashIcon, ZoomToIcon } from '../app/icons'
import type { MenuItem, MenuState } from '../app/Menu'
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
  const button = (label: string, icon: React.ReactNode, run: () => void, disabled = false) => (
    <button className="icon" title={label} aria-label={label} disabled={disabled} onClick={run}>
      {icon}
    </button>
  )
  const menu = (label: string, icon: React.ReactNode, items: MenuItem[], className = 'icon') => (
    <button
      className={className}
      title={label}
      aria-label={label}
      aria-haspopup="menu"
      disabled={!items.length}
      onClick={(event) => {
        const { left } = event.currentTarget.getBoundingClientRect()
        const { top } = event.currentTarget.parentElement!.getBoundingClientRect()
        showMenu({ x: left, y: top - 8, above: true, items })
      }}
    >
      {icon}
    </button>
  )
  return (
    <NodeToolbar nodeId={groups.map((group) => group.id)} isVisible position={Position.Top} align="start" offset={34 * zoom + 10} style={{ zIndex: 1000 }} className="canvas-bar item-bar nodrag nopan">
      {menu(
        'Cor',
        <>
          <span style={{ background: same && color ? paperOf(color) : 'transparent' }} />
          <ChevronIcon />
        </>,
        colors,
        'color'
      )}
      {groups.length === 1 && button('Mudar o nome', <EditIcon />, onRename)}
      {menu(groups.length === 1 ? 'Alinhar o conteúdo' : 'Alinhar', <AlignIcon />, alignments)}
      {menu('Imagem de fundo', <ImageIcon />, backgrounds)}
      {button('Aproximar do grupo', <ZoomToIcon />, onZoom)}
      {button('Remover o grupo', <TrashIcon />, onRemove)}
    </NodeToolbar>
  )
}
