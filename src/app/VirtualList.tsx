import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'

const MARGIN = 10

/** Lista que monta só as linhas visíveis. */
export function VirtualList<T>({ items, rowHeight, render }: { items: T[]; rowHeight: number; render(item: T): ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const [height, setHeight] = useState(600)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const first = Math.max(0, Math.floor(top / rowHeight) - MARGIN)
  const last = Math.min(items.length, Math.ceil((top + height) / rowHeight) + MARGIN)
  return (
    <div className="list" ref={box} onScroll={(event) => setTop(event.currentTarget.scrollTop)}>
      <div style={{ height: items.length * rowHeight, position: 'relative' }}>
        <div style={{ position: 'absolute', inset: 0, top: first * rowHeight, bottom: 'auto' }}>
          {items.slice(first, last).map(render)}
        </div>
      </div>
    </div>
  )
}
