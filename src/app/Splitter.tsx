import { useRef } from 'react'

export const MIN_WIDTH = 180
export const MAX_WIDTH = 560
const clamp = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)))

/** Borda que muda a largura de um painel, com o mouse ou com as setas. */
export function Splitter({ side, width, onChange }: { side: 'left' | 'right'; width: number; onChange(width: number): void }) {
  const start = useRef<{ x: number; width: number } | null>(null)
  const direction = side === 'left' ? 1 : -1
  return (
    <div
      className={`splitter ${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Largura do painel"
      aria-valuenow={width}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, width }
      }}
      onPointerMove={(event) => start.current && onChange(clamp(start.current.width + direction * (event.clientX - start.current.x)))}
      onLostPointerCapture={() => (start.current = null)}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0
        if (step && !event.altKey) onChange(clamp(width + direction * step))
      }}
    />
  )
}
