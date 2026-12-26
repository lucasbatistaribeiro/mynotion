import { ChevronIcon } from './icons'

/** A cor em uso, dentro do botão que abre a lista de cores. */
export const ColorSample = ({ css }: { css: string }) => (
  <>
    <span style={{ background: css }} />
    <ChevronIcon />
  </>
)
