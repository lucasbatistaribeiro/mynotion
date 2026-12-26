import { useEffect, useRef, useState } from 'react'
import { titleOf } from '../vault/names'
import { IconButton } from '../ui/IconButton'
import { CloseIcon, PlusIcon } from '../ui/icons'
import type { Tab } from './tabs'

const DRAG = 'application/x-mynotion-aba'

interface Props {
  tabs: Tab[]
  active: number
  onSelect(id: number): void
  onClose(id: number): void
  onNew(): void
  onMove(id: number, before: number | null): void
  onMenu(event: React.MouseEvent, id: number): void
}

export function TabBar({ tabs, active, onSelect, onClose, onNew, onMove, onMenu }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  useEffect(() => void box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }), [active, tabs.length])

  /** Na metade direita de uma aba, solta depois dela. */
  const slotAt = (event: React.DragEvent) => {
    const slots = [...box.current!.querySelectorAll('.tab')].map((tab) => tab.getBoundingClientRect())
    const index = slots.findIndex((rect) => event.clientX < rect.x + rect.width / 2)
    return index < 0 ? tabs.length : index
  }

  return (
    <div
      className="tabs"
      role="tablist"
      aria-label="Abas"
      ref={box}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(DRAG)) return
        event.preventDefault()
        setDropAt(slotAt(event))
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && setDropAt(null)}
      onDrop={(event) => {
        setDropAt(null)
        const id = Number(event.dataTransfer.getData(DRAG))
        if (id) onMove(id, tabs[slotAt(event)]?.id ?? null)
      }}
    >
      {tabs.map((tab, i) => {
        const name = tab.path ? titleOf(tab.path) : 'Nova aba'
        const drop = dropAt === i ? ' drop-before' : dropAt === tabs.length && i === tabs.length - 1 ? ' drop-after' : ''
        return (
          <div
            key={tab.id}
            className={`tab${drop}`}
            role="tab"
            aria-selected={tab.id === active}
            tabIndex={tab.id === active ? 0 : -1}
            title={tab.path ?? undefined}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData(DRAG, String(tab.id))
              event.dataTransfer.effectAllowed = 'move'
            }}
            onDragEnd={() => setDropAt(null)}
            onClick={() => onSelect(tab.id)}
            onMouseDown={(event) => event.button === 1 && event.preventDefault()}
            onAuxClick={(event) => event.button === 1 && onClose(tab.id)}
            onContextMenu={(event) => onMenu(event, tab.id)}
            onKeyDown={(event) => {
              const next = event.key === 'ArrowRight' ? tabs[i + 1] : event.key === 'ArrowLeft' ? tabs[i - 1] : null
              if (next && !event.altKey) onSelect(next.id)
            }}
          >
            <span className="ellipsis">{name}</span>
            <IconButton
              label="Fechar aba"
              shortcut="Ctrl+W"
              name={`Fechar aba ${name}`}
              tabIndex={-1}
              onClick={(event) => {
                event.stopPropagation()
                onClose(tab.id)
              }}
            >
              <CloseIcon />
            </IconButton>
          </div>
        )
      })}
      <IconButton label="Nova aba" shortcut="Ctrl+T" onClick={onNew}>
        <PlusIcon />
      </IconButton>
    </div>
  )
}
