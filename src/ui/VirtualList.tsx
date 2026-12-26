import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'

const MARGIN = 10

interface Props<T> {
  items: T[]
  rowHeight: number
  render(item: T): ReactNode
  /** Traz esta linha para a tela quando ela muda. */
  show?: number
  /** Fica parado no alto, com a altura de uma linha. */
  header?: ReactNode
}

/** Lista que monta só as linhas visíveis. */
export function VirtualList<T>({ items, rowHeight, render, show = -1, header }: Props<T>) {
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const [height, setHeight] = useState(600)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (show < 0) return
    const list = box.current!
    const y = show * rowHeight
    const room = list.clientHeight - (header ? rowHeight : 0)
    if (y < list.scrollTop || y + rowHeight > list.scrollTop + room) list.scrollTop = y - room / 2
  }, [show, rowHeight])
  const first = Math.max(0, Math.floor(top / rowHeight) - MARGIN)
  const last = Math.min(items.length, Math.ceil((top + height) / rowHeight) + MARGIN)
  return (
    <div className="list" ref={box} onScroll={(event) => setTop(event.currentTarget.scrollTop)}>
      {header}
      <div style={{ height: items.length * rowHeight, position: 'relative' }}>
        <div style={{ position: 'absolute', inset: 0, top: first * rowHeight, bottom: 'auto' }}>
          {items.slice(first, last).map(render)}
        </div>
      </div>
    </div>
  )
}
