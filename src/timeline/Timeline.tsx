/** Páginas do cofre em ordem de data, numa pista em perspectiva. A roda do mouse anda no tempo. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Dialog } from '../app/dialogs'
import { DRAG } from '../app/FileTree'
import { CalendarOffIcon, ChevronIcon, NewNoteIcon, RedoIcon, SettingsIcon, UndoIcon } from '../app/icons'
import type { MenuState } from '../app/Menu'
import { FilePicker } from '../app/Picker'
import { Setting } from '../app/SettingsDialog'
import { type EditorTools, isNote, Note, ToolsContext } from '../canvas/cards'
import { newId } from '../canvas/operations'
import { type FileEntry, platform } from '../platform'
import { splitNote } from '../vault/cover'
import { folderOf, joinPath, titleOf } from '../vault/names'
import type { OpenFile } from '../vault/open-file'
import type { Property } from '../vault/properties'
import { endOf, type Moment, orderOf, parseMoment, startOf, textOf, yearOf } from './dates'
import { fadeAt, FAR, halfAt, heightAt, laneOf, NEAR, roadAt, scaleAt } from './perspective'
import { parseTimeline, TimelineDoc, type TimelineItem } from './timeline-doc'

export interface TimelineProps extends EditorTools {
  file: OpenFile
  files: FileEntry[]
  recent: string[]
  openFile(path: string, newTab?: boolean): void
  readNote(path: string): Promise<string>
  showMenu(menu: MenuState): void
  onError(error: unknown): void
}

/** null: o arquivo não existe mais ou não pôde ser lido. */
type Page = { text: string; items: Property[] } | null
interface Entry {
  id: string
  path: string
  page: Page
  start: Moment | null
  end: Moment | null
}
interface Memory {
  doc: TimelineDoc
  pages: Map<string, Page>
  /** A página da frente e quanto falta para a seguinte. */
  front?: { id: string; offset: number }
}

const STRIP = 60
const STRIP_GAP = 34
/** Quanto rolar para andar uma página. */
const WHEEL = 240

function usePages(paths: string[], known: Map<string, Page>, readNote: (path: string) => Promise<string>) {
  const [pages, setPages] = useState(known)
  const latest = useRef({ paths, readNote })
  latest.current = { paths, readNote }
  const load = useCallback(async (list: string[]) => {
    const read = await Promise.all(
      list.map(async (path): Promise<[string, Page]> => {
        const text = await latest.current.readNote(path).catch(() => null)
        return [path, text === null ? null : { text, items: splitNote(text).items ?? [] }]
      })
    )
    setPages((old) => new Map([...old, ...read]))
  }, [])
  const key = paths.join('\n')
  useEffect(() => {
    // Lidas de novo ao abrir: podem ter mudado enquanto a timeline estava fechada.
    if (key) void load(key.split('\n'))
  }, [key, load])
  useEffect(
    () =>
      platform.onVaultEvent((event) => {
        const changed = event.type === 'changed' ? event.paths.filter((path) => latest.current.paths.includes(path)) : []
        if (changed.length) void load(changed)
      }),
    [load]
  )
  return { pages, ready: paths.every((path) => pages.has(path)) }
}

const rangeOf = ({ start, end }: Entry) => (start ? textOf(start) + (end ? ` – ${textOf(end)}` : '') : '')

/** O mesmo cartão de página do canvas, com a data em cima. */
const PageCard = memo(function PageCard({ entry }: { entry: Entry }) {
  return (
    <div className="card">
      <div className="time-date">{rangeOf(entry)}</div>
      {entry.page ? (
        <Note path={entry.path} text={entry.page.text} />
      ) : (
        <div className="card-missing">
          <p>Arquivo não encontrado</p>
          <small>{entry.path}</small>
        </div>
      )}
    </div>
  )
})

function DateDialog({ entry, item, onSave, onRemove, onClose }: { entry: Entry; item: TimelineItem; onSave(date?: string, end?: string): void; onRemove(): void; onClose(): void }) {
  const [date, setDate] = useState(String(item.date ?? ''))
  const [end, setEnd] = useState(String(item.end ?? ''))
  const wrong = [date, end].some((text) => text.trim() && !parseMoment(text))
  const field = (label: string, value: string, set: (value: string) => void, found: Moment | null) => (
    <label>
      {label}
      <input value={value} placeholder={found ? `Da página: ${textOf(found)}` : 'Sem data'} spellCheck={false} onChange={(event) => set(event.target.value)} />
    </label>
  )
  return (
    <Dialog title={`Data de ${titleOf(entry.path)}`} onClose={onClose}>
      <form
        className="time-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!wrong) onSave(date.trim() || undefined, end.trim() || undefined)
        }}
      >
        {field('Início', date, setDate, item.date ? null : entry.start)}
        {field('Fim (se tiver)', end, setEnd, item.end ? null : entry.end)}
        <p className="hint" role={wrong ? 'alert' : undefined}>
          {wrong ? 'Não entendi essa data. ' : ''}Escreva como 1796, 07/1796, 02/07/1796 ou 44 a.C. A data fica só nesta timeline, e a página não muda. Vazio, vale a data
          da página.
        </p>
        <div className="time-buttons">
          <button type="button" className="danger" onClick={onRemove}>
            Remover da timeline
          </button>
          <button type="submit" disabled={wrong}>
            Salvar
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function TimelineOrError(props: TimelineProps) {
  const { file } = props
  const wrong = useMemo(() => {
    try {
      parseTimeline(file.text)
      return false
    } catch {
      return true
    }
  }, [file])
  return wrong ? <p className="empty">Esta timeline tem um erro no arquivo e não pôde ser aberta. O arquivo não foi alterado.</p> : <Timeline {...props} />
}

function Timeline({ file, files, recent, openFile, readNote, showMenu, onError, preview, suggest, attach }: TimelineProps) {
  const [memory] = useState<Memory>(() => {
    const before = file.memory.view as Memory | undefined
    const doc = TimelineDoc.of(file, before?.doc)
    const now = { doc, pages: before?.pages ?? new Map(), front: before?.front }
    file.memory.view = now
    return now
  })
  const { doc } = memory
  const [data, setData] = useState(doc.data)
  useEffect(() => {
    doc.onChange = () => setData(doc.data)
    return () => {
      doc.onChange = () => {}
      void file.flush()
    }
  }, [doc, file])

  const pathOf = (item: TimelineItem) => (typeof item.file === 'string' ? item.file : '')
  const paths = useMemo(() => [...new Set(data.nodes.map(pathOf))].filter(isNote), [data])
  const { pages, ready } = usePages(paths, memory.pages, readNote)
  memory.pages = pages

  const { dated, undated } = useMemo(() => {
    const all = data.nodes.flatMap((item): Entry[] => {
      const path = pathOf(item)
      if (!isNote(path)) return []
      const page = pages.get(path) ?? null
      const items = page?.items ?? []
      return [{ id: item.id, path, page, start: parseMoment(item.date) ?? startOf(items, data.startKey), end: parseMoment(item.end) ?? endOf(items, data.endKey) }]
    })
    return {
      dated: all.filter((entry) => entry.start).sort((a, b) => orderOf(a.start!) - orderOf(b.start!) || a.path.localeCompare(b.path, 'pt-BR')),
      undated: all.filter((entry) => !entry.start)
    }
  }, [data, pages])

  // A posição é contada em páginas. A tela segue o destino aos poucos.
  const last = Math.max(0, dated.length - 1)
  const [position, setPosition] = useState(0)
  const at = useRef({ position: 0, target: 0, last, frame: 0 })
  at.current.last = last
  const goTo = useCallback((target: number, jump = false) => {
    const now = at.current
    now.target = Math.max(0, Math.min(now.last, target))
    if (jump || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cancelAnimationFrame(now.frame)
      now.frame = 0
      setPosition((now.position = now.target))
      return
    }
    if (now.frame) return
    let before = performance.now()
    const step = (time: number) => {
      const gap = now.target - now.position
      const passed = Math.min(50, Math.max(0, time - before))
      before = time
      const done = Math.abs(gap) < 0.002
      now.position = done ? now.target : now.position + gap * (1 - Math.exp(-passed / 90))
      now.frame = done ? 0 : requestAnimationFrame(step)
      setPosition(now.position)
    }
    now.frame = requestAnimationFrame(step)
  }, [])
  useEffect(() => () => cancelAnimationFrame(at.current.frame), [])

  // Quando a lista muda, a mesma página continua na frente. Uma recém-adicionada vem para a frente.
  const wanted = useRef<string | null>(null)
  const order = dated.map((entry) => entry.id).join()
  /** A lista para a qual a posição de agora vale. */
  const placed = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!ready) return
    placed.current = order
    const find = (id?: string | null) => dated.findIndex((entry) => entry.id === id)
    const kept = find(memory.front?.id)
    goTo(kept < 0 ? at.current.position : kept + memory.front!.offset, true)
    const added = find(wanted.current)
    if (added >= 0) {
      wanted.current = null
      goTo(added)
    }
  }, [order, ready])
  const front = dated[Math.round(position)] as Entry | undefined
  if (ready && front && placed.current === order) memory.front = { id: front.id, offset: position - Math.round(position) }

  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const measure = () => setSize({ width: box.current!.clientWidth, height: box.current!.clientHeight - STRIP })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const { width, height } = size

  const [selected, setSelected] = useState<string | null>(null)
  const [dating, setDating] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  const [picking, setPicking] = useState<{ label: string; files: FileEntry[]; run(path: string): void } | null>(null)

  const remove = (id: string) => {
    setSelected(null)
    setDating(null)
    doc.apply({ ...doc.data, nodes: doc.data.nodes.filter((item) => item.id !== id) })
  }
  const known = () => new Map(doc.data.nodes.map((item) => [pathOf(item).toLowerCase(), item.id]))
  const add = (list: string[]) => {
    const nodes = list.map((path) => ({ id: newId(), type: 'file', file: path }))
    if (nodes.length) doc.apply({ ...doc.data, nodes: [...doc.data.nodes, ...nodes] })
    return nodes
  }
  const dateIn = async (path: string) => startOf(splitNote(await readNote(path)).items ?? [], doc.data.startKey)
  /** Uma página sem data pede a data logo, porque sem ela não há onde ficar. */
  const addPage = async (path: string) => {
    try {
      const old = known().get(path.toLowerCase())
      if (old) {
        const index = dated.findIndex((entry) => entry.id === old)
        setSelected(old)
        return index < 0 ? setDating(old) : goTo(index)
      }
      const start = await dateIn(path)
      const [{ id }] = add([path])
      wanted.current = id
      setSelected(id)
      if (!start) setDating(id)
    } catch (error) {
      onError(error)
    }
  }
  const addFolder = async (folder: string) => {
    const have = known()
    const list = files.map(({ path }) => path).filter((path) => isNote(path) && path.startsWith(`${folder}/`) && !have.has(path.toLowerCase()))
    const starts = await Promise.all(list.map((path) => dateIn(path).catch(() => null)))
    add(list.filter((_, i) => starts[i]))
    const out = starts.filter((start) => !start).length
    if (!list.length) onError(new Error(`Não há páginas novas em ${folder}.`))
    else if (out) onError(new Error(out === 1 ? '1 página ficou de fora, porque não tem data.' : `${out} páginas ficaram de fora, porque não têm data.`))
  }
  const newPage = async () => {
    try {
      await addPage(await platform.createFile(joinPath(folderOf(file.path), 'Sem título.md')))
    } catch (error) {
      onError(error)
    }
  }
  const pickPage = () => setPicking({ label: 'Escolha uma página do cofre', files: files.filter(({ path }) => isNote(path)), run: (path) => void addPage(path) })
  const pickFolder = () => {
    const folders = new Set<string>()
    for (const { path } of files) if (isNote(path)) for (let folder = folderOf(path); folder; folder = folderOf(folder)) folders.add(folder)
    setPicking({ label: 'Escolha uma pasta: entram as páginas que têm data', files: [...folders].sort().map((path) => ({ path, size: 0, mtime: 0 })), run: (path) => void addFolder(path) })
  }
  const open = (id: string) => {
    const entry = dated.find((entry) => entry.id === id)
    if (entry?.page) openFile(entry.path, true)
  }
  const choose = (id: string) => {
    setSelected(id)
    goTo(dated.findIndex((entry) => entry.id === id))
  }
  const cardMenu = (event: React.MouseEvent, entry: Entry) => {
    event.preventDefault()
    setSelected(entry.id)
    showMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        ...(entry.page
          ? [
              { label: 'Abrir', run: () => openFile(entry.path) },
              { label: 'Abrir em outra aba', run: () => openFile(entry.path, true) }
            ]
          : []),
        { label: 'Mudar a data', run: () => setDating(entry.id) },
        'line',
        { label: 'Remover da timeline', danger: true, run: () => remove(entry.id) }
      ]
    })
  }
  /** O menu abaixo de um botão. */
  const below = (event: React.MouseEvent, items: MenuState['items']) => {
    const { left, bottom } = event.currentTarget.getBoundingClientRect()
    showMenu({ x: left, y: bottom + 6, items })
  }

  const onKey = (event: KeyboardEvent) => {
    const { key, ctrlKey, shiftKey, altKey, metaKey } = event
    if (altKey || metaKey) return
    const { target } = at.current
    const steps: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 }
    if (ctrlKey && key.toLowerCase() === 'z') shiftKey ? doc.redo() : doc.undo()
    else if (ctrlKey && key.toLowerCase() === 'y') doc.redo()
    else if (ctrlKey) return
    else if (key in steps) goTo(Math.round(target) + steps[key])
    else if (key === 'Home') goTo(0)
    else if (key === 'End') goTo(last)
    else if (key === 'Escape') setSelected(null)
    else if (key === 'Enter' && selected) open(selected)
    else if (key === 'Delete' && selected) remove(selected)
    else return
    event.preventDefault()
  }
  const listener = useRef(onKey)
  listener.current = onKey
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (document.querySelector('dialog[open], .menu')) return
      if (event.key === 'Enter' && target.closest('button')) return
      if (target === document.body || box.current!.contains(target)) listener.current(event)
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  // A faixa de baixo mostra tudo. Com muitas páginas, ela anda junto.
  const gap = Math.max(STRIP_GAP, width / Math.max(1, dated.length))
  const long = gap * dated.length - width
  const natural = Math.max(0, Math.min(long, (position + 2) * gap - width / 2))
  /** Enquanto se arrasta, a faixa fica parada. */
  const [held, setHeld] = useState<number | null>(null)
  const shift = held ?? natural
  const seek = (event: React.PointerEvent, from: number) => goTo((event.clientX - box.current!.getBoundingClientRect().left + from) / gap - 0.5)
  /** Só o que está à vista, para o tamanho da lista não pesar em cada quadro. */
  const part = (from: number, to: number) => {
    const start = Math.max(0, from)
    return dated.slice(start, Math.max(start, to)).map((entry, i) => ({ entry, index: start + i, distance: start + i - position }))
  }
  const inStrip = part(Math.floor(shift / gap) - 1, Math.ceil((shift + width) / gap) + 1)
  const every = Math.ceil(90 / gap)

  const road = useMemo(() => roadAt(position, width, height), [position, width, height])
  const near = part(Math.ceil(position + NEAR), Math.floor(position + FAR) + 1)
  const cardScale = Math.max(0.3, Math.min(height / 1150, width * 0.0005))
  const yearSize = Math.min(height * 0.116, width * 0.042)
  const tools = useMemo(() => ({ preview, suggest, attach }), [preview, suggest, attach])
  const entryOf = (id: string) => [...dated, ...undated].find((entry) => entry.id === id)
  const datingEntry = dating && ready ? entryOf(dating) : undefined
  const keys = useMemo(
    () => [...new Set([...pages.values()].flatMap((page) => page?.items.map((item) => item.key) ?? []))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [pages]
  )
  const lastClick = useRef<string | null>(null)
  const icon = (label: string, picture: React.ReactNode, run: () => void, disabled = false) => (
    <button className="icon" title={label} aria-label={label.replace(/ \(.*/, '')} disabled={disabled} onClick={run}>
      {picture}
    </button>
  )
  const keyPicker = (id: string, name: 'startKey' | 'endKey') => (
    <select id={id} value={data[name] ?? ''} onChange={(event) => doc.apply({ ...doc.data, [name]: event.target.value || undefined })}>
      <option value="">Automática</option>
      {[...new Set([...(data[name] ? [data[name]] : []), ...keys])].map((key) => (
        <option key={key}>{key}</option>
      ))}
    </select>
  )

  return (
    <ToolsContext value={tools}>
      <div
        ref={box}
        className="board timeline"
        data-status-bar="false"
        tabIndex={-1}
        onWheel={(event) => goTo(at.current.target - event.deltaY / WHEEL)}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(DRAG)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={(event) => {
          const path = event.dataTransfer.getData(DRAG)
          if (!path) return
          event.preventDefault()
          if (isNote(path)) void addPage(path)
          else if (!files.some((item) => item.path === path)) void addFolder(path)
        }}
        onClick={(event) => {
          // No segundo clique o cartão já está andando, então vale o do primeiro.
          if (event.detail === 2 && lastClick.current) return open(lastClick.current)
          if (event.detail > 1) return
          const target = event.target as HTMLElement
          lastClick.current = target.closest<HTMLElement>('.time-card')?.dataset.id ?? null
          if (lastClick.current) choose(lastClick.current)
          else if (target.closest('.time-road')) setSelected(null)
        }}
      >
        <div className="time-road" style={{ height }}>
          <svg width={width} height={height} aria-hidden="true">
            <path className="time-floor" d={road.floor} />
            <path className="time-lines" d={road.rungs + road.lanes} />
            <path className="time-ticks" d={road.ticks} />
            <path className="time-edges" d={road.edges} />
            {near.map(({ entry, distance }) => (
              <text
                key={entry.id}
                className="time-year"
                x={width * (0.5 + halfAt(distance) + 0.056 * scaleAt(distance))}
                y={height * heightAt(distance)}
                fontSize={yearSize * scaleAt(distance)}
                opacity={fadeAt(distance)}
                dominantBaseline="middle"
              >
                {yearOf(entry.start!)}
              </text>
            ))}
          </svg>
          {near.map(({ entry, index, distance }) => {
            const [scale, fade] = [scaleAt(distance), fadeAt(distance)]
            return (
              <div
                key={entry.id}
                data-id={entry.id}
                className={`time-card ${selected === entry.id ? 'selected' : ''} ${distance < 2.5 ? 'mirrored' : ''}`}
                title="Dois cliques abrem a página em outra aba"
                style={{
                  transform: `translate(${width * (0.5 + laneOf(index) * halfAt(distance))}px, ${height * heightAt(distance)}px) scale(${scale * cardScale})`,
                  opacity: fade,
                  zIndex: 1000 - Math.round(distance * 100),
                  pointerEvents: fade < 0.3 ? 'none' : undefined
                }}
                onContextMenu={(event) => cardMenu(event, entry)}
              >
                <div className="time-face">
                  <PageCard entry={entry} />
                </div>
              </div>
            )
          })}
        </div>
        {front && (
          <div className="time-now">
            <strong>{yearOf(front.start!)}</strong>
            <span>
              {Math.round(position) + 1} de {dated.length}
            </span>
          </div>
        )}
        {ready && !dated.length && (
          <p className="time-empty">{undated.length ? 'As páginas daqui ainda não têm data.' : 'Adicione páginas que tenham uma data, ou arraste da árvore.'}</p>
        )}
        <div className="canvas-bar time-bar" role="toolbar" aria-label="Timeline">
          <button
            className="time-add"
            aria-haspopup="menu"
            onClick={(event) =>
              below(event, [
                { label: 'Página do cofre', run: pickPage },
                { label: 'Páginas de uma pasta', run: pickFolder },
                { label: 'Página nova', run: () => void newPage() }
              ])
            }
          >
            <NewNoteIcon /> Adicionar <ChevronIcon />
          </button>
          {ready && undated.length > 0 && (
            <button
              className="time-add"
              title="Páginas sem data"
              aria-haspopup="menu"
              onClick={(event) => below(event, undated.map((entry) => ({ label: titleOf(entry.path), run: () => setDating(entry.id) })))}
            >
              <CalendarOffIcon /> {undated.length} sem data
            </button>
          )}
          {icon('Desfazer (Ctrl+Z)', <UndoIcon />, () => doc.undo(), !doc.canUndo)}
          {icon('Refazer (Ctrl+Y)', <RedoIcon />, () => doc.redo(), !doc.canRedo)}
          {icon('Configurações da timeline', <SettingsIcon />, () => setSettings(true))}
        </div>
        <div
          className="time-strip"
          style={{ height: STRIP }}
          role="slider"
          aria-label="Posição na timeline"
          aria-valuemin={1}
          aria-valuemax={Math.max(1, dated.length)}
          aria-valuenow={Math.round(position) + 1}
          aria-valuetext={front && `${yearOf(front.start!)}, ${titleOf(front.path)}`}
          onPointerDown={(event) => {
            if (event.button !== 0 || !dated.length) return
            event.currentTarget.setPointerCapture(event.pointerId)
            setHeld(natural)
            seek(event, natural)
          }}
          onPointerMove={(event) => held !== null && seek(event, held)}
          onPointerUp={() => setHeld(null)}
          onPointerCancel={() => setHeld(null)}
        >
          {front && <div className="time-window" style={{ left: position * gap - shift, width: gap * Math.min(FAR, dated.length - position) }} />}
          {inStrip.map(({ entry, index }) => (
            <div key={entry.id} className="time-mark" style={{ left: (index + 0.5) * gap - shift }} data-front={entry === front}>
              {index % every === 0 && <small>{yearOf(entry.start!)}</small>}
              <i style={{ top: 28 + laneOf(index) * 10 }} title={`${titleOf(entry.path)}, ${rangeOf(entry)}`} />
            </div>
          ))}
        </div>
      </div>
      {picking && <FilePicker label={picking.label} files={picking.files} recent={recent} onPick={picking.run} onClose={() => setPicking(null)} />}
      {datingEntry && (
        <DateDialog
          key={datingEntry.id}
          entry={datingEntry}
          item={data.nodes.find((item) => item.id === datingEntry.id)!}
          onSave={(date, end) => {
            wanted.current = datingEntry.id
            setSelected(datingEntry.id)
            setDating(null)
            doc.change(datingEntry.id, { date, end })
          }}
          onRemove={() => remove(datingEntry.id)}
          onClose={() => setDating(null)}
        />
      )}
      {settings && (
        <Dialog title="Configurações da timeline" onClose={() => setSettings(false)}>
          <div className="settings">
            <Setting label="Propriedade do início" hint="Automática procura nomes como data, início, nascimento e ano.">
              {(id) => keyPicker(id, 'startKey')}
            </Setting>
            <Setting label="Propriedade do fim" hint="Automática procura nomes como fim e morte.">
              {(id) => keyPicker(id, 'endKey')}
            </Setting>
            <p className="hint">Vale só para esta timeline.</p>
          </div>
        </Dialog>
      )}
    </ToolsContext>
  )
}
