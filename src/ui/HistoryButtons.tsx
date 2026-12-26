import { IconButton } from './IconButton'
import { RedoIcon, UndoIcon } from './icons'

/** O que um arquivo com histórico oferece. */
interface History {
  canUndo: boolean
  canRedo: boolean
  undo(): void
  redo(): void
}

export const HistoryButtons = ({ doc }: { doc: History }) => (
  <>
    <IconButton label="Desfazer" shortcut="Ctrl+Z" disabled={!doc.canUndo} onClick={() => doc.undo()}>
      <UndoIcon />
    </IconButton>
    <IconButton label="Refazer" shortcut="Ctrl+Y" disabled={!doc.canRedo} onClick={() => doc.redo()}>
      <RedoIcon />
    </IconButton>
  </>
)
