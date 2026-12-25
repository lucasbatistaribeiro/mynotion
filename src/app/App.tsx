import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '../canvas/Canvas'
import { Editor } from '../editor/Editor'
import { type FileEntry, platform } from '../platform'
import { LinkResolver } from '../vault/links'
import { OpenFile, type SaveStatus } from '../vault/open-file'
import { FileTree } from './FileTree'
import { SearchPanel } from './SearchPanel'

const nameOf = (path: string) => path.replace(/^.*[\\/]/, '').replace(/\.md$/i, '')
const messageOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

const SYNC_TEXT = { syncing: 'Sincronizando…', synced: 'Sincronizado', offline: 'Sem internet', error: 'Erro ao sincronizar' }

export function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [files, setFiles] = useState<FileEntry[]>([])
  const [panel, setPanel] = useState<'files' | 'search'>('files')
  const [index, setIndex] = useState<{ busy: boolean; text: string }>({ busy: true, text: '' })
  const [open, setOpen] = useState<OpenFile | null>(null)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [backlinks, setBacklinks] = useState<string[]>([])
  const [sync, setSync] = useState<{ text: string; detail?: string } | null>(null)
  const [error, setError] = useState('')
  const current = useRef<OpenFile | null>(null)
  const request = useRef(0)

  const show = useCallback((file: OpenFile | null) => {
    if (current.current) current.current.onStatus = () => {}
    current.current = file
    if (file) file.onStatus = setStatus
    setStatus('saved')
    setOpen(file)
  }, [])

  const load = useCallback(
    async (path: string) => {
      const id = ++request.current
      setError('')
      try {
        await current.current?.flush()
        // Uma edição que não pôde ser gravada não é descartada ao trocar de nota.
        if (current.current?.dirty) return
        const file = await OpenFile.open(path)
        if (id === request.current) show(file)
      } catch (e) {
        setError(messageOf(e))
      }
    },
    [show]
  )

  const openPath = useCallback(
    (path: string) => {
      if (path === current.current?.path) return
      if (/\.(md|canvas)$/i.test(path)) void load(path)
      else setError(`Ainda não dá para abrir ${nameOf(path)} no app.`)
    },
    [load]
  )

  const reload = useCallback(async () => {
    const file = current.current
    if (!file) return
    file.discard()
    await load(file.path)
  }, [load])

  useEffect(() => {
    const stop = platform.onVaultEvent((event) => {
      if (event.type === 'files') setFiles(event.files)
      else if (event.type === 'progress') setIndex({ busy: true, text: `Indexando ${event.done} de ${event.total}` })
      else if (event.type === 'ready')
        setIndex({ busy: false, text: `${event.total} arquivos, ${event.indexed} lidos em ${event.ms} ms` })
      else if (event.type === 'sync') {
        setSync({ text: SYNC_TEXT[event.state], detail: event.message })
        if (event.copies?.length) setError(`Duas versões mudaram o mesmo trecho. A outra foi salva em ${event.copies.map(nameOf).join(', ')}.`)
      } else if (event.type === 'error') setError(event.message)
      else if (event.type === 'changed') {
        const file = current.current
        if (!file || !event.paths.includes(file.path)) return
        file.changedOutside().then(
          (changed) => {
            if (!changed || current.current !== file) return
            // Com edição pendente, a gravação percebe a mudança e pergunta.
            if (file.dirty) void file.flush()
            else void reload()
          },
          () => current.current === file && setError(`${nameOf(file.path)} foi apagado ou movido fora do app.`)
        )
      }
    })
    platform.openInitialVault().then(setVault, (e) => setError(messageOf(e)))
    return stop
  }, [reload])

  useEffect(() => {
    const flush = () => void current.current?.flush()
    window.addEventListener('beforeunload', flush)
    window.addEventListener('blur', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('blur', flush)
    }
  }, [])

  useEffect(() => {
    setBacklinks([])
    if (!open || index.busy) return
    let active = true
    platform.backlinks(open.path).then((paths) => active && setBacklinks(paths), () => {})
    return () => {
      active = false
    }
  }, [open, index.busy])

  const links = useMemo(() => new LinkResolver(files), [files])
  const preview = useMemo(
    () => ({
      imageUrl: (target: string) => {
        const path = links.resolve(target)
        return path && platform.assetUrl(path)
      },
      linkExists: (target: string) => links.resolve(target) !== null,
      openLink: (target: string) => {
        if (/^https?:\/\//i.test(target)) return void window.open(target)
        const path = links.resolve(target)
        if (path) openPath(path)
        else setError(`A nota "${target}" ainda não existe.`)
      }
    }),
    [links, openPath]
  )

  const pick = async () => {
    try {
      await current.current?.flush()
      if (current.current?.dirty) return
      const path = await platform.pickVault()
      if (!path) return
      show(null)
      setError('')
      setVault(path)
    } catch (e) {
      setError(messageOf(e))
    }
  }

  if (!vault) {
    return (
      <main className="welcome">
        <h1>mynotion</h1>
        <p>Escolha a pasta de um cofre.</p>
        <button className="primary" onClick={pick}>
          Abrir cofre
        </button>
        {error && <p role="alert">{error}</p>}
      </main>
    )
  }

  const statusText =
    status === 'saved' ? 'Salvo' : status === 'pending' ? 'Salvando…' : status === 'conflict' ? 'Não salvo' : status.error

  return (
    <div className="shell">
      <aside>
        <nav>
          <button aria-pressed={panel === 'files'} onClick={() => setPanel('files')}>
            Arquivos
          </button>
          <button aria-pressed={panel === 'search'} onClick={() => setPanel('search')}>
            Busca
          </button>
        </nav>
        {panel === 'files' ? (
          <FileTree files={files} current={open?.path} onOpen={openPath} />
        ) : (
          <SearchPanel indexing={index.busy} onOpen={openPath} />
        )}
        <button className="vault" onClick={pick} title={`${vault}\nTrocar de cofre`}>
          {nameOf(vault)}
        </button>
      </aside>
      <main>
        <header>
          <span className="ellipsis">{open ? nameOf(open.path) : ''}</span>
          {open && <span className="save-status">{statusText}</span>}
        </header>
        {error && (
          <div className="notice" role="alert">
            <span>{error}</span>
            <button onClick={() => setError('')}>Fechar</button>
          </div>
        )}
        {status === 'conflict' && (
          <div className="notice" role="alert">
            <span>Este arquivo mudou fora do app enquanto você editava.</span>
            <button onClick={() => void open?.keepMine()}>Manter a minha versão</button>
            <button onClick={() => void reload()}>Usar a versão de fora</button>
          </div>
        )}
        <section className="content">
          {!open ? (
            <p className="empty">Abra uma nota ou um canvas.</p>
          ) : /\.canvas$/i.test(open.path) ? (
            <CanvasOrError key={fileKey(open)} file={open} openFile={openPath} />
          ) : (
            <Editor file={open} preview={preview} />
          )}
        </section>
        <footer>
          <span className="index-status">{index.text}</span>
          {sync && (
            <span className="sync-status" title={sync.detail}>
              {sync.text}
            </span>
          )}
          {open && <span title={backlinks.map(nameOf).join('\n')}>{backlinks.length} links inversos</span>}
        </footer>
      </main>
    </div>
  )
}

const keys = new WeakMap<OpenFile, number>()
let nextKey = 0
function fileKey(file: OpenFile) {
  if (!keys.has(file)) keys.set(file, nextKey++)
  return keys.get(file)
}

function CanvasOrError({ file, openFile }: { file: OpenFile; openFile(path: string): void }) {
  const problem = useMemo(() => {
    try {
      JSON.parse(file.text || '{}')
      return ''
    } catch {
      return 'Este canvas tem um erro no arquivo e não pôde ser aberto. O arquivo não foi alterado.'
    }
  }, [file])
  return problem ? <p className="empty">{problem}</p> : <Canvas file={file} openFile={openFile} />
}
