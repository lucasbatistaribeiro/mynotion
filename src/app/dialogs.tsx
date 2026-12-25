import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { platform, type TrashItem } from '../platform'
import { baseOf, folderOf, titleOf } from '../vault/names'
import type { TreeItem } from './FileTree'

function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    box.current!.showModal()
    // showModal leva o foco para o primeiro botão.
    box.current!.querySelector('input')?.focus()
  }, [])
  return (
    <dialog ref={box} aria-label={title} onClose={onClose} onClick={(event) => event.target === box.current && onClose()}>
      <div className="dialog">
        <div className="dialog-title">
          <h2>{title}</h2>
          <button onClick={onClose}>Fechar</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function MoveDialog({ item, folders, onMove, onClose }: { item: TreeItem; folders: string[]; onMove(folder: string): void; onClose(): void }) {
  const [filter, setFilter] = useState('')
  const options = useMemo(
    () =>
      ['', ...[...folders].sort(new Intl.Collator('pt-BR', { numeric: true }).compare)].filter(
        (folder) => folder !== folderOf(item.path) && !(item.folder && `${folder}/`.startsWith(`${item.path}/`))
      ),
    [folders, item]
  )
  const shown = options.filter((folder) => plain(folder).includes(plain(filter)))
  return (
    <Dialog title={`Mover ${titleOf(item.path)}`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (shown.length) onMove(shown[0])
        }}
      >
        <input placeholder="Filtrar pastas" aria-label="Filtrar pastas" value={filter} onChange={(event) => setFilter(event.target.value)} />
      </form>
      <div className="dialog-list">
        {shown.slice(0, 200).map((folder) => (
          <button key={folder} className="ellipsis" onClick={() => onMove(folder)}>
            {folder || 'Raiz do cofre'}
          </button>
        ))}
        {!shown.length && <p className="hint">Nenhuma pasta com esse nome.</p>}
        {shown.length > 200 && <p className="hint">Mostrando 200 de {shown.length}. Digite para filtrar.</p>}
      </div>
    </Dialog>
  )
}

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function TrashDialog({ onRestore, onClose }: { onRestore(item: TrashItem): Promise<string | null>; onClose(): void }) {
  const [items, setItems] = useState<TrashItem[] | null>(null)
  const [confirming, setConfirming] = useState<TrashItem[] | null>(null)
  const [error, setError] = useState('')
  const refresh = () => platform.listTrash().then(setItems, (e) => setError(String(e)))
  useEffect(() => void refresh(), [])

  const purge = async (list: TrashItem[]) => {
    setConfirming(null)
    try {
      await platform.purge(list.map((item) => item.id))
    } catch {
      setError('Alguns itens não puderam ser apagados. Feche os programas que usam esses arquivos e tente de novo.')
    }
    await refresh()
  }

  return (
    <Dialog title="Lixeira" onClose={onClose}>
      {error && <p role="alert">{error}</p>}
      {confirming ? (
        <div className="confirm">
          <p>
            {confirming.length === 1 ? `Apagar "${titleOf(confirming[0].path)}" de vez?` : `Apagar ${confirming.length} itens de vez?`} Não dá para
            desfazer.
          </p>
          <button autoFocus onClick={() => setConfirming(null)}>
            Cancelar
          </button>
          <button className="danger" onClick={() => void purge(confirming)}>
            Apagar de vez
          </button>
        </div>
      ) : (
        <>
          <div className="dialog-list">
            {items?.map((item) => (
              <div className="trash-item" key={item.id}>
                <span className="ellipsis" title={item.path}>
                  {item.folder ? `Pasta ${baseOf(item.path)}` : titleOf(item.path)}
                  <small>
                    {folderOf(item.path) || 'Raiz do cofre'}, {dateTime.format(item.deletedAt)}
                  </small>
                </span>
                <button onClick={() => void onRestore(item).then((problem) => (setError(problem ?? ''), refresh()))}>Restaurar</button>
                <button className="danger" onClick={() => setConfirming([item])}>
                  Apagar de vez
                </button>
              </div>
            ))}
            {items?.length === 0 && <p className="hint">A lixeira está vazia.</p>}
          </div>
          {!!items?.length && (
            <button className="danger" onClick={() => setConfirming(items)}>
              Esvaziar lixeira
            </button>
          )}
        </>
      )}
    </Dialog>
  )
}
