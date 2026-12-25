import { NodeToolbar, Position } from '@xyflow/react'
import { ChevronIcon } from '../app/icons'
import type { MenuItem, MenuState } from '../app/Menu'
import { type CanvasNode, colorOf, lookOf, paperOf, TEXT_FONTS, textStyleOf, type TextStyle } from './json-canvas'

const SIZES = [12, 14, 16, 20, 24, 32, 48, 64, 96, 128]
const WEIGHTS: [number, string][] = [
  [300, 'Leve'],
  [400, 'Normal'],
  [600, 'Seminegrito'],
  [700, 'Negrito'],
  [900, 'Preto']
]

interface TextStyleProps {
  cards: CanvasNode[]
  onChange(style: Partial<TextStyle>): void
  /** A lista de cores, a mesma do botão direito. */
  colors: MenuItem[]
  showMenu(menu: MenuState): void
}

/** Cor, fonte, tamanho e peso dos textos livres e post-its escolhidos, acima deles. */
export function TextStyleBar({ cards, onChange, colors, showMenu }: TextStyleProps) {
  const styles = cards.map(textStyleOf)
  /** Vazio quando os textos escolhidos são diferentes. */
  const common = <K extends keyof TextStyle>(name: K): TextStyle[K] | '' => (styles.every((style) => style[name] === styles[0][name]) ? styles[0][name] : '')
  const choice = (label: string, value: string | number, options: [string | number, string][], choose: (value: string) => void) => (
    <select aria-label={label} title={label} value={value} onChange={(event) => choose(event.target.value)}>
      {/* Um valor escrito por fora, ou textos diferentes. */}
      {!options.some(([option]) => option === value) && (
        <option value={value} disabled={value === ''}>
          {value === '' ? 'Vários' : value}
        </option>
      )}
      {options.map(([option, name]) => (
        <option key={option} value={option}>
          {name}
        </option>
      ))}
    </select>
  )
  const [first] = cards
  const same = cards.every((card) => card.color === first.color && lookOf(card) === lookOf(first))
  const color = !same ? 'transparent' : lookOf(first) === 'sticky' ? paperOf(first.color) : (colorOf(first.color) ?? 'var(--text)')
  return (
    <NodeToolbar nodeId={cards.map((card) => card.id)} isVisible position={Position.Top} align="start" offset={14} style={{ zIndex: 1000 }} className="canvas-bar item-bar text-style nodrag nopan">
      <button
        className="color"
        title="Cor"
        aria-label="Cor"
        aria-haspopup="menu"
        onClick={(event) => {
          const { left, top } = event.currentTarget.parentElement!.getBoundingClientRect()
          showMenu({ x: left, y: top - 8, above: true, items: colors })
        }}
      >
        <span style={{ background: color }} />
        <ChevronIcon />
      </button>
      {choice('Fonte', common('font'), Object.entries(TEXT_FONTS).map(([key, { label }]) => [key, label]), (font) => onChange({ font: font as TextStyle['font'] }))}
      {choice('Tamanho', common('size'), SIZES.map((size) => [size, String(size)]), (size) => onChange({ size: Number(size) }))}
      {choice('Peso', common('weight'), WEIGHTS, (weight) => onChange({ weight: Number(weight) }))}
    </NodeToolbar>
  )
}
