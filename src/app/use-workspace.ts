import { useMemo, useRef, useState } from 'react'
import { platform } from '../platform'
import { movedPath, titleOf } from '../vault/names'
import { OpenFile, type SaveStatus } from '../vault/open-file'
import { toEditor, toFile } from '../vault/text'
import { activeTab, emptyWorkspace, forgetPath, pathMoved, type Workspace } from './tabs'

export const messageOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

const unsavedText = (file: OpenFile) => `${titleOf(file.path)} ainda tem texto não salvo. Resolva isso antes.`

/** Liga as abas aos arquivos abertos. Só o arquivo da aba ativa fica na tela. */
export function useWorkspace(onError: (message: string) => void) {
  const [ws, setWs] = useState<Workspace>(emptyWorkspace)
  const [file, setFile] = useState<OpenFile | null>(null)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const latest = useRef(ws)
  const shown = useRef<OpenFile | null>(null)
  const files = useRef(new Map<string, OpenFile>())
  /** Notas em edição dentro de um canvas. */
  const borrowed = useRef(new Set<string>())
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const actions = useMemo(() => {
    const commit = (next: Workspace) => {
      latest.current = next
      setWs(next)
    }
    const show = (next: OpenFile | null) => {
      const old = shown.current
      if (old && old !== next) {
        // O que foi digitado durante a troca ainda é gravado, já fora da tela.
        old.onStatus = (state) => {
          if (state !== 'saved' && state !== 'pending') onError(unsavedText(old))
        }
      }
      shown.current = next
      if (next) {
        next.onStatus = setStatus
        files.current.set(next.path, next)
      }
      setStatus(next?.status ?? 'saved')
      setFile(next)
    }
    const prune = () => {
      const open = new Set(latest.current.tabs.map((tab) => tab.path))
      for (const [path, item] of files.current) if (!open.has(path) && !item.dirty && !borrowed.current.has(path)) files.current.delete(path)
    }
    /** Reaproveita o arquivo já aberto, com cursor e desfazer, se ele não mudou no disco. */
    const take = async (path: string) => {
      const known = files.current.get(path)
      if (known && (known.dirty || !(await known.changedOutside()))) return known
      const fresh = await OpenFile.open(path)
      // Alguém escreveu durante a leitura. A gravação vai perceber a mudança e perguntar.
      if (known?.dirty) return known
      if (known) fresh.memory = known.memory
      return fresh
    }
    const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
      const result = queue.current.then(task)
      queue.current = result.catch(() => {})
      return result
    }

    /** Muda as abas e carrega o arquivo da ativa. Falso se não deu para mudar. */
    const go = (change: (ws: Workspace) => Workspace) =>
      enqueue(async (): Promise<boolean> => {
        for (;;) {
          const next = change(latest.current)
          const path = activeTab(next).path
          const open = new Set(next.tabs.map((tab) => tab.path))
          const stays = path === (shown.current?.path ?? null)
          if (!stays) await shown.current?.flush()
          const atRisk = () => [...files.current.values()].filter((item) => item.dirty && (!open.has(item.path) || (item === shown.current && !stays)))
          await Promise.all(atRisk().map((item) => item.flush()))
          const [lost] = atRisk()
          if (lost) {
            onError(unsavedText(lost))
            return false
          }
          if (stays) {
            commit(next)
            prune()
            return true
          }
          let loaded: OpenFile | null = null
          let problem = ''
          try {
            if (path) loaded = await take(path)
          } catch (error) {
            problem = messageOf(error)
          }
          // Algo foi movido durante a leitura.
          const now = change(latest.current)
          if (activeTab(now).path !== path) continue
          if (problem) {
            const missing = problem.includes('ENOENT')
            onError(missing ? `${titleOf(path!)} não está mais no cofre.` : problem)
            // Uma aba que já existia continua lá, vazia. Uma navegação que falhou não acontece.
            if (!latest.current.tabs.some((tab) => tab.id === now.active && tab.path === path)) {
              if (missing) commit(forgetPath(latest.current, path!))
              return false
            }
          }
          commit(now)
          show(loaded)
          prune()
          return !problem
        }
      })

    /** Lê de novo do disco e larga o que não foi gravado. */
    const reload = (old: OpenFile) =>
      enqueue(async () => {
        if (shown.current !== old) return
        old.discard()
        try {
          const fresh = await OpenFile.open(old.path)
          fresh.memory = old.memory
          show(fresh)
        } catch (error) {
          onError(messageOf(error))
        }
      })

    return {
      go,
      reload,
      /** Abre uma nota para editar num cartão. É o mesmo arquivo das abas, com o mesmo histórico. */
      borrow(path: string): Promise<OpenFile> {
        borrowed.current.add(path)
        return enqueue(async () => {
          const item = await take(path)
          files.current.set(path, item)
          if (item.dirty) void item.flush()
          if (item !== shown.current) {
            item.onStatus = (state) => {
              if (state === 'conflict') onError(`${titleOf(path)} mudou fora do app enquanto você editava. Abra a nota numa aba para escolher a versão.`)
              else if (typeof state === 'object') onError(`${titleOf(path)} não foi salva: ${state.error}`)
            }
          }
          return item
        })
      },
      giveBack: (path: string) => void borrowed.current.delete(path),
      /** O texto de uma nota, já com o que acabou de ser escrito nela. */
      async readNote(path: string) {
        await files.current.get(path)?.flush()
        return (await platform.readFile(path)).text
      },
      /** Muda uma página que não está na tela. A aba dela lê o texto novo ao voltar. Devolve o texto, ou null se a mudança não é possível. */
      async editNote(path: string, change: (text: string) => string | null): Promise<string | null> {
        await files.current.get(path)?.flush()
        for (let attempt = 0; attempt < 5; attempt++) {
          const { text, hash } = await platform.readFile(path)
          const next = change(toEditor(text))
          if (next === null) return null
          const raw = toFile(text, next)
          // Se outro programa gravou enquanto isso, lê de novo.
          if (raw === text || (await platform.writeFile(path, raw, hash)).ok) return next
        }
        throw new Error(`${titleOf(path)} não para de mudar. Tente de novo.`)
      },
      /** Vale já, para a gravação seguinte ir para o lugar novo. */
      moved(from: string, to: string) {
        const all = [...files.current.values()]
        files.current.clear()
        for (const item of all) {
          item.path = movedPath(item.path, from, to)
          files.current.set(item.path, item)
        }
        commit(pathMoved(latest.current, from, to))
      },
      flushAll: () => Promise.all([...files.current.values()].map((item) => item.flush())),
      /** Grava tudo. Devolve o motivo se sobrou algo sem gravar. */
      async settle(): Promise<string | null> {
        await Promise.all([...files.current.values()].map((item) => item.flush()))
        const stuck = [...files.current.values()].find((item) => item.dirty)
        return stuck ? unsavedText(stuck) : null
      },
      /** Começa de novo, em outro cofre. */
      restart(next: Workspace) {
        files.current.clear()
        borrowed.current.clear()
        show(null)
        commit(next)
        return go((ws) => ws)
      }
    }
  }, [onError])

  return { ws, file, status, shown, ...actions }
}
