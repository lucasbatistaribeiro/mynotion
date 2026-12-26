import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bar } from '../ui/Bar'
import { Empty } from '../ui/messages'
import { ZoomButtons } from '../ui/ZoomButtons'

const STEP = 1.25
const MIN = 0.05
const MAX = 20

interface Size {
  width: number
  height: number
}

/** Uma imagem do cofre numa aba, só para ver. Rolar move, e Ctrl + rolar muda o zoom, como no canvas. */
export function ImageView({ src, name }: { src: string; name: string }) {
  const box = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const [natural, setNatural] = useState<Size | null>(null)
  const [room, setRoom] = useState<Size | null>(null)
  /** null: do tamanho que cabe na tela. */
  const [zoom, setZoom] = useState<number | null>(null)
  const [broken, setBroken] = useState(false)
  /** O ponto da imagem que fica parado durante o zoom. */
  const anchor = useRef<{ x: number; y: number; across: number; down: number } | null>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  useEffect(() => {
    if (broken) return
    const observer = new ResizeObserver(([{ contentRect }]) => setRoom({ width: contentRect.width, height: contentRect.height }))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [broken])

  // Uma imagem pequena não é esticada.
  const fit = natural && room ? Math.max(MIN, Math.min(1, room.width / natural.width, room.height / natural.height)) : 1
  const scale = zoom ?? fit
  const live = useRef(scale)
  live.current = scale

  /** Sem um ponto, vale o meio da tela. */
  const zoomTo = (next: number, point?: { clientX: number; clientY: number }) => {
    const { left, top, width, height } = box.current!.getBoundingClientRect()
    const { clientX: x, clientY: y } = point ?? { clientX: left + width / 2, clientY: top + height / 2 }
    const shown = image.current!.getBoundingClientRect()
    anchor.current = { x, y, across: (x - shown.left) / shown.width, down: (y - shown.top) / shown.height }
    live.current = Math.min(MAX, Math.max(MIN, next))
    setZoom(live.current)
  }
  useLayoutEffect(() => {
    if (!anchor.current || !image.current) return
    const { x, y, across, down } = anchor.current
    anchor.current = null
    const shown = image.current.getBoundingClientRect()
    box.current!.scrollBy({ left: shown.left + across * shown.width - x, top: shown.top + down * shown.height - y })
  }, [zoom])

  const onWheel = useRef<(event: WheelEvent) => void>(() => {})
  onWheel.current = (event) => {
    if (!event.ctrlKey) return
    event.preventDefault()
    zoomTo(live.current * Math.exp(-event.deltaY * 0.002), event)
  }
  useEffect(() => {
    const target = box.current
    // O React não deixa impedir o zoom do app neste evento.
    const wheel = (event: WheelEvent) => onWheel.current(event)
    target?.addEventListener('wheel', wheel, { passive: false })
    return () => target?.removeEventListener('wheel', wheel)
  }, [broken])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key === '+' || event.key === '=') zoomTo(scale * STEP)
    else if (event.key === '-') zoomTo(scale / STEP)
    else if (event.key === '1') zoomTo(1)
    else if (event.key === '0') setZoom(null)
    else return
    event.preventDefault()
  }

  if (broken) return <Empty>Não deu para mostrar {name}. O arquivo pode estar com defeito.</Empty>
  return (
    <div className="image-view">
      <div
        ref={box}
        className="image-box"
        tabIndex={0}
        role="group"
        aria-label={name}
        data-larger={(natural && room && (natural.width * scale > room.width + 1 || natural.height * scale > room.height + 1)) || undefined}
        onKeyDown={onKeyDown}
        onDoubleClick={(event) => (zoom === null || zoom === fit ? zoomTo(fit < 1 ? 1 : 2, event) : setZoom(null))}
        onPointerDown={(event) => {
          const { currentTarget: target, clientX: x, clientY: y } = event
          const { left, top } = target.getBoundingClientRect()
          // As barras de rolagem ficam fora desta área.
          if (event.button !== 0 || x - left >= target.clientWidth || y - top >= target.clientHeight) return
          target.setPointerCapture(event.pointerId)
          drag.current = { x, y, left: target.scrollLeft, top: target.scrollTop }
        }}
        onPointerMove={(event) => {
          if (!drag.current) return
          event.currentTarget.scrollLeft = drag.current.left + drag.current.x - event.clientX
          event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <img
          ref={image}
          src={src}
          alt={name}
          draggable={false}
          style={natural ? { width: natural.width * scale, height: natural.height * scale } : { visibility: 'hidden' }}
          // Um SVG pode não dizer o tamanho.
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setNatural({ width: naturalWidth || 300, height: naturalHeight || 300 })}
          onError={() => setBroken(true)}
        />
      </div>
      <Bar label="Zoom" vertical className="image-bar">
        <ZoomButtons onIn={() => zoomTo(scale * STEP)} onOut={() => zoomTo(scale / STEP)} onReset={() => zoomTo(1)} onFit={() => setZoom(null)} fitLabel="Ver inteira" fitShortcut="0">
          {Math.round(scale * 100)}%
        </ZoomButtons>
      </Bar>
    </div>
  )
}
