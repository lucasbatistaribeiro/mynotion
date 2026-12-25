/** Colar, arrastar ou escolher arquivos: eles vão para a pasta de anexos e o link entra no texto. */
import { type Extension, StateEffect, StateField } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

/** Guarda o arquivo no cofre e devolve o link, ou null se não deu certo. */
export type Attach = (file: File) => Promise<string | null>

const setPlace = StateEffect.define<{ id: number; pos: number | null }>()
/** Onde cada link vai entrar. Acompanha o que for digitado enquanto o arquivo é gravado. */
const places = StateField.define<ReadonlyMap<number, number>>({
  create: () => new Map(),
  update(old, tr) {
    const effects = tr.effects.filter((effect) => effect.is(setPlace))
    if (!effects.length && (!old.size || !tr.docChanged)) return old
    const next = new Map([...old].map(([id, pos]) => [id, tr.changes.mapPos(pos, 1)]))
    for (const { value } of effects) {
      if (value.pos === null) next.delete(value.id)
      else next.set(value.id, value.pos)
    }
    return next
  }
})
let nextId = 0

export async function insertFiles(view: EditorView, files: File[], pos: number, attach: Attach) {
  const id = nextId++
  view.dispatch({ effects: setPlace.of({ id, pos }) })
  const links: string[] = []
  // Um por vez, para os links ficarem na ordem.
  for (const file of files) {
    const link = await attach(file)
    if (link) links.push(link)
  }
  // A nota pode ter sido fechada enquanto isso. Os arquivos continuam na pasta de anexos.
  if (!view.dom.isConnected) return
  const at = view.state.field(places).get(id)
  view.dispatch({ effects: setPlace.of({ id, pos: null }) })
  if (at === undefined || !links.length) return
  const insert = links.join('\n')
  view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true, userEvent: 'input.paste' })
}

/** Abre a janela do sistema para escolher os arquivos. */
export function pickFiles(done: (files: File[]) => void, images = false) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = !images
  if (images) input.accept = '.png,.jpg,.jpeg,.gif,.webp,.svg'
  input.onchange = () => done([...(input.files ?? [])])
  input.click()
}

export const chooseFiles = (view: EditorView, attach: Attach) =>
  pickFiles((files) => {
    view.focus()
    void insertFiles(view, files, view.state.selection.main.head, attach)
  })

export const attachments = (attach: Attach): Extension => [
  places,
  EditorView.domEventHandlers({
    paste(event, view) {
      const data = event.clipboardData
      // Ao copiar do Word ou de uma planilha vem também uma imagem do texto. O texto vale mais.
      if (!data?.files.length || data.types.includes('text/plain')) return false
      event.preventDefault()
      const { from, to } = view.state.selection.main
      const files = [...data.files]
      if (from !== to) view.dispatch({ changes: { from, to }, userEvent: 'delete.selection' })
      void insertFiles(view, files, from, attach)
      return true
    },
    dragover(event) {
      if (!event.dataTransfer?.types.includes('Files')) return false
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      return true
    },
    drop(event, view) {
      const files = [...(event.dataTransfer?.files ?? [])]
      if (!files.length) return false
      event.preventDefault()
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head
      view.focus()
      void insertFiles(view, files, pos, attach)
      return true
    }
  })
]
