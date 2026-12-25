import type { ReactNode } from 'react'
import { ArrowIcon, ChevronIcon, FrameIcon, ImageIcon, NewNoteIcon, StickyIcon, TextToolIcon } from '../app/icons'
import type { MenuItem, MenuState } from '../app/Menu'

/** O que o próximo clique ou arrasto no quadro cria. */
export type Tool = 'text' | 'sticky' | 'group' | 'arrow'

/** As letras do Figma e do FigJam, onde existe uma ferramenta parecida. */
export const TOOL_KEYS: Record<string, Tool> = { t: 'text', s: 'sticky', f: 'group', l: 'arrow' }

interface ToolbarProps {
  tool: Tool | null
  onTool(tool: Tool | null): void
  pickPage(): void
  newPage(): void
  pickImage(): void
  pickVaultFile(): void
  showMenu(menu: MenuState): void
}

export function Toolbar({ tool, onTool, pickPage, newPage, pickImage, pickVaultFile, showMenu }: ToolbarProps) {
  const button = (label: string, key: string, icon: ReactNode, run: () => void, pressed?: boolean) => (
    <button
      className="icon"
      title={`${label} (${key})`}
      aria-label={label}
      aria-pressed={pressed}
      onClick={(event) => {
        run()
        // Com o mouse, o foco sai do botão: Espaço e Enter voltam a valer para o quadro.
        if (event.detail) event.currentTarget.closest<HTMLElement>('.board')?.focus()
      }}
    >
      {icon}
    </button>
  )
  const more = (label: string, items: MenuItem[]) => (
    <button
      className="more"
      title={label}
      aria-label={label}
      aria-haspopup="menu"
      onClick={(event) => {
        const { left, top } = event.currentTarget.parentElement!.getBoundingClientRect()
        showMenu({ x: left, y: top - 10, above: true, items })
      }}
    >
      <ChevronIcon />
    </button>
  )
  /** Clicar na ferramenta marcada solta ela. */
  const toolButton = (name: Tool, label: string, key: string, icon: ReactNode) =>
    button(label, key, icon, () => onTool(tool === name ? null : name), tool === name)
  return (
    <div className="tools" role="toolbar" aria-label="Ferramentas do canvas">
      {toolButton('group', 'Grupo', 'F', <FrameIcon />)}
      {toolButton('text', 'Texto', 'T', <TextToolIcon />)}
      {toolButton('sticky', 'Post-it', 'S', <StickyIcon />)}
      {toolButton('arrow', 'Seta', 'L', <ArrowIcon />)}
      <hr />
      <div>
        {button('Página', 'P', <NewNoteIcon />, pickPage)}
        {more('Opções de página', [
          { label: 'Página do cofre', shortcut: 'P', run: pickPage },
          { label: 'Página nova', run: newPage }
        ])}
      </div>
      <div>
        {button('Imagem ou arquivo', 'I', <ImageIcon />, pickImage)}
        {more('Opções de imagem', [
          { label: 'Do computador', shortcut: 'I', run: pickImage },
          { label: 'Do cofre', run: pickVaultFile }
        ])}
      </div>
    </div>
  )
}
