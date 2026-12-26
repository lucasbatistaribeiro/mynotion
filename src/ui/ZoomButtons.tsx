import type { ReactNode } from 'react'
import { IconButton } from './IconButton'
import { FitIcon, MinusIcon, PlusIcon } from './icons'

interface Props {
  /** O zoom de agora, como 80%. */
  children: ReactNode
  onIn(): void
  onOut(): void
  /** Volta a 100%. */
  onReset(): void
  onFit(): void
  fitLabel: string
  fitShortcut?: string
}

/** Os botões de zoom de uma barra, iguais no canvas e nas imagens. */
export const ZoomButtons = ({ children, onIn, onOut, onReset, onFit, fitLabel, fitShortcut }: Props) => (
  <>
    <IconButton label="Aproximar" onClick={onIn}>
      <PlusIcon />
    </IconButton>
    <button className="zoom" title="Voltar a 100%" aria-label="Voltar a 100%" onClick={onReset}>
      {children}
    </button>
    <IconButton label="Afastar" onClick={onOut}>
      <MinusIcon />
    </IconButton>
    <IconButton label={fitLabel} shortcut={fitShortcut} onClick={onFit}>
      <FitIcon />
    </IconButton>
  </>
)
