import { Annotation, EditorState, Facet, type Extension, StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view'
import { createRoot, type Root } from 'react-dom/client'
import { type Cover, coverOf, setCover } from '../vault/cover'
import { type Property, readProperties } from '../vault/properties'
import { type Attach, pickFiles } from './attachments'
import { frontmatterEnd } from './live-preview'
import type { PageHead } from './PageTitle'
import { Properties } from './Properties'

const setRaw = StateEffect.define<boolean>()
const setAdding = StateEffect.define<boolean>()
/** O nome da página mudou. */
export const refreshPage = StateEffect.define<null>()
/** Mudanças feitas pelo painel, as únicas que podem mexer nas propriedades escondidas. */
const fromPanel = Annotation.define<boolean>()

interface Panel {
  /** Fim da segunda linha ---, ou 0 se a nota não tem propriedades. */
  end: number
  yaml: string
  /** null se o YAML não pode ser editado pelo painel. */
  items: Property[] | null
  /** Aparece como texto, porque a pessoa está editando ali. */
  raw: boolean
  adding: boolean
  page: PageHead | null
  decorations: DecorationSet
}

const roots = new WeakMap<HTMLElement, Root>()
interface Options {
  /** O nome, que aparece no topo. */
  page?(): PageHead
  tags(): Promise<string[]>
  /** Endereço de uma imagem do cofre, ou null se ela não existir. */
  imageUrl(target: string): string | null
  attach: Attach
}
const options = Facet.define<Options, Options>({ combine: ([first]) => first })

class PanelWidget extends WidgetType {
  constructor(
    readonly page: PageHead | null,
    readonly yaml: string,
    readonly items: Property[] | null,
    readonly adding: boolean,
    readonly cover: (Cover & { url: string | null }) | null
  ) {
    super()
  }
  eq(other: PanelWidget) {
    const [page, old] = [this.page, other.page]
    return page?.name === old?.name && page?.editing === old?.editing && page?.coversHidden === old?.coversHidden && !other.items === !this.items && other.yaml === this.yaml && other.adding === this.adding && other.cover?.url === this.cover?.url
  }
  get estimatedHeight() {
    return (this.page ? 140 : 40) + (this.items?.length ?? 0) * 38 + (this.cover && !this.page?.coversHidden ? 220 : 0)
  }
  toDOM(view: EditorView) {
    const box = document.createElement('div')
    box.className = 'page-head'
    roots.set(box, createRoot(box))
    this.updateDOM(box, view)
    return box
  }
  updateDOM(box: HTMLElement, view: EditorView) {
    const root = roots.get(box)
    if (!root) return false
    root.render(
      <Properties
        page={this.page}
        items={this.items}
        adding={this.adding}
        cover={this.cover}
        chooseCover={() => chooseCover(view)}
        edit={(change) => editYaml(view, change)}
        stopAdding={() => {
          view.dispatch({ effects: setAdding.of(false) })
          view.focus()
        }}
        leaveTitle={() => {
          view.state.facet(options).page?.().onDone()
          view.focus()
        }}
        editAsText={() => {
          view.dispatch({ effects: setRaw.of(true), selection: { anchor: Math.min(4, view.state.doc.length) }, annotations: fromPanel.of(true) })
          view.focus()
        }}
        onLayout={() => view.requestMeasure()}
        loadTags={() => view.state.facet(options).tags()}
      />
    )
    return true
  }
  destroy(box: HTMLElement) {
    // O React não deixa desmontar enquanto ele mesmo está montando outra tela.
    setTimeout(() => roots.get(box)?.unmount())
  }
  ignoreEvent() {
    return true
  }
}

class WarningWidget extends WidgetType {
  eq() {
    return true
  }
  toDOM() {
    const box = document.createElement('div')
    box.className = 'props-warning'
    box.setAttribute('role', 'note')
    box.textContent = 'O painel não consegue ler estas propriedades. Corrija o texto abaixo.'
    return box
  }
}

/** Troca só o trecho que mudou, para o desfazer e o cursor continuarem certos. */
function editYaml(view: EditorView, change: (yaml: string) => string | null): boolean {
  const { end, yaml } = view.state.field(panel)
  const next = change(yaml)
  if (next === null) return false
  if (next === yaml) return true
  let changes
  if (!end) changes = { from: 0, insert: `---\n${next}---\n` }
  else if (!next.trim()) changes = { from: 0, to: Math.min(end + 1, view.state.doc.length) }
  else {
    let start = 0
    while (start < yaml.length && yaml[start] === next[start]) start++
    let tail = 0
    while (tail < Math.min(yaml.length, next.length) - start && yaml.at(-1 - tail) === next.at(-1 - tail)) tail++
    changes = { from: 4 + start, to: 4 + yaml.length - tail, insert: next.slice(start, next.length - tail) }
  }
  view.dispatch({ changes, annotations: fromPanel.of(true), userEvent: 'input.property' })
  return true
}

const yamlOf = (state: EditorState, end: number) => (end ? state.doc.sliceString(4, state.doc.lineAt(end).from) : '')

const decorate = (value: Omit<Panel, 'decorations'>, state: EditorState): Panel => {
    const { end, items, raw, adding, yaml, page } = value
    let decorations = Decoration.none
    if (items && !raw && (end || adding || page)) {
      const cover = coverOf(items)
      const widget = new PanelWidget(page, yaml, items, adding, cover && { ...cover, url: state.facet(options).imageUrl(cover.target) })
      decorations = Decoration.set(end ? Decoration.replace({ widget, block: true }).range(0, end) : Decoration.widget({ widget, block: true, side: -1 }).range(0))
    } else {
      const above = (widget: WidgetType, side: number) => Decoration.widget({ widget, block: true, side }).range(0)
      decorations = Decoration.set([
        ...(page ? [above(new PanelWidget(page, '', null, false, null), -2)] : []),
        ...(end && !items && !raw ? [above(new WarningWidget(), -1)] : [])
      ])
    }
    return { ...value, decorations }
  }
const panel = StateField.define<Panel>({
    create(state) {
      const end = frontmatterEnd(state)
      const yaml = yamlOf(state, end)
      // Uma aba que volta com o cursor nas propriedades estava com elas em texto.
      const raw = state.selection.main.from > 0 && state.selection.main.from <= end && end < state.doc.length
      return decorate({ end, yaml, items: readProperties(yaml), raw, adding: false, page: state.facet(options).page?.() ?? null }, state)
    },
    update(old, tr) {
      if (!tr.docChanged && !tr.selection && !tr.effects.length) return old
      let { end, yaml, items, raw, adding, page } = old
      if (tr.docChanged) {
        end = frontmatterEnd(tr.state)
        const next = yamlOf(tr.state, end)
        if (next !== yaml) items = readProperties(next)
        yaml = next
        // Quem escreve as linhas --- à mão continua em texto até sair dali.
        if (!old.end && end && tr.isUserEvent('input') && !tr.annotation(fromPanel)) raw = true
        if (tr.annotation(fromPanel)) adding = false
      }
      for (const effect of tr.effects) {
        if (effect.is(setRaw)) raw = effect.value
        if (effect.is(setAdding)) adding = effect.value
        if (effect.is(refreshPage)) page = tr.state.facet(options).page?.() ?? null
      }
      if (raw && (!end || tr.state.selection.main.from > end)) raw = false
      return decorate({ end, yaml, items, raw, adding, page }, tr.state)
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.decorations)
  })

const isHidden = ({ end, items, raw }: Panel) => end > 0 && items !== null && !raw

/** Com o painel na tela, o cursor e a digitação ficam fora do texto que ele esconde. */
const guard = EditorState.transactionFilter.of((tr: Transaction) => {
  const value = tr.startState.field(panel)
  if (!isHidden(value) || tr.annotation(fromPanel) || tr.isUserEvent('undo') || tr.isUserEvent('redo')) return tr
  if (tr.effects.some((effect) => effect.is(setRaw))) return tr
  const body = value.end + 1
  let touches = false
  tr.changes.iterChangedRanges((from) => (touches ||= from < body))
  if (touches) {
    // Apara a mudança em vez de recusar, para nunca perder o que foi escrito. Ao receber várias linhas
    // de uma vez, o CodeMirror relê a tela toda e pode começar na quebra de linha depois do painel.
    const changes: { from: number; to: number; insert: string }[] = []
    tr.changes.iterChanges((from, to, _, __, text) => {
      const insert = text.toString()
      changes.push({ from: Math.max(from, body), to: Math.max(to, body), insert: from < body ? insert.replace(/^\n/, '') : insert })
    })
    const set = tr.startState.changes(changes)
    // O cursor fica à mesma distância do fim.
    const place = (pos: number) => Math.min(Math.max(set.newLength - (tr.changes.newLength - pos), body), set.newLength)
    const { anchor, head } = tr.newSelection.main
    return {
      changes: set,
      selection: { anchor: place(anchor), head: place(head) },
      effects: tr.effects,
      scrollIntoView: tr.scrollIntoView,
      userEvent: tr.annotation(Transaction.userEvent)
    }
  }
  if (!tr.newSelection.ranges.some((range) => range.from < body)) return tr
  const { anchor, head } = tr.newSelection.main
  return [tr, { selection: { anchor: Math.max(anchor, body), head: Math.max(head, body) }, sequential: true }]
})

export const propertiesPanel = (given: Options): Extension => [options.of(given), panel, guard]

/** Escolhe uma imagem do computador, que é copiada para os anexos e vira a capa. */
export function chooseCover(view: EditorView) {
  if (!view.state.field(panel).items) return
  pickFiles(async ([file]) => {
    if (!file || !/\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)) return
    const link = await view.state.facet(options).attach(file)
    // A nota pode ter sido fechada enquanto isso. A imagem continua na pasta de anexos.
    if (!link || !view.dom.isConnected) return
    editYaml(view, (yaml) => setCover(yaml, link.replace(/^!/, '')))
    // Quem acabou de escolher uma capa quer vê-la.
    const page = view.state.facet(options).page?.()
    if (page?.coversHidden) page.hideCovers(false)
    view.scrollDOM.scrollTop = 0
  }, true)
}

/** Uma nota que termina no --- precisa de uma linha para escrever. Ela só vai para o arquivo com a primeira edição. */
export const withBody = (text: string) => (/^---\n(?:(?!---[ \t]*\n)[^\n]*\n)*---[ \t]*$/.test(text) ? `${text}\n` : text)

export function startAdding(view: EditorView) {
  const value = view.state.field(panel)
  if (!value.items) return
  view.dispatch({ effects: [setRaw.of(false), setAdding.of(true)], scrollIntoView: false })
  view.scrollDOM.scrollTop = 0
}
