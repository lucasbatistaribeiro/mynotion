import { IconButton } from '../ui/IconButton'
import { CommandIcon, LeftPanelIcon, NewBaseIcon, NewCanvasIcon, NewTimelineIcon, QuickIcon } from '../ui/icons'

interface Props {
  /** O painel esquerdo está aberto. */
  open: boolean
  onToggle(): void
  onOpen(): void
  onCanvas(): void
  onTimeline(): void
  onBase(): void
  onCommands(): void
}

/** A coluna de botões na ponta esquerda da janela. */
export const Ribbon = ({ open, onToggle, onOpen, onCanvas, onTimeline, onBase, onCommands }: Props) => (
  <div className="ribbon" role="toolbar" aria-label="Ações" aria-orientation="vertical">
    <IconButton label="Painel esquerdo" aria-pressed={open} onClick={onToggle}>
      <LeftPanelIcon />
    </IconButton>
    <IconButton label="Abrir nota" shortcut="Ctrl+O" onClick={onOpen}>
      <QuickIcon />
    </IconButton>
    <IconButton label="Novo canvas" name="Criar canvas" onClick={onCanvas}>
      <NewCanvasIcon />
    </IconButton>
    <IconButton label="Nova timeline" name="Criar timeline" onClick={onTimeline}>
      <NewTimelineIcon />
    </IconButton>
    <IconButton label="Nova base" name="Criar base" onClick={onBase}>
      <NewBaseIcon />
    </IconButton>
    <IconButton label="Paleta de comandos" shortcut="Ctrl+P" onClick={onCommands}>
      <CommandIcon />
    </IconButton>
  </div>
)
