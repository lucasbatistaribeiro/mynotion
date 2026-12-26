/**
 * O arquivo .base, no formato do Obsidian. Cada mudança mexe só no trecho dela:
 * comentários e opções que o app não conhece continuam no arquivo.
 */
import { type Document, isMap, isSeq, parseDocument } from 'yaml'
import type { OpenFile } from '../vault/open-file'
import { type PropertyType, TYPES } from '../vault/properties'
import { type Node, parseExpression } from './expression'
import { type Group, readFilter, writeFilter } from './filters'

export interface Sort {
  id: string
  down: boolean
}
export interface View {
  name: string
  type: string
  /** As colunas, na ordem. */
  columns: string[]
  sort: Sort[]
  filter: Group
  widths: ReadonlyMap<string, number>
  limit: number | null
  /** O que o arquivo pede e o app ainda não mostra. */
  missing: string[]
}
export interface BaseData {
  filter: Group
  formulas: ReadonlyMap<string, Node | Error>
  /** Os nomes que aparecem no alto das colunas. */
  labels: ReadonlyMap<string, string>
  /** O tipo das propriedades criadas pela base, enquanto nenhuma página tem um valor. */
  types: ReadonlyMap<string, PropertyType>
  views: View[]
}

type Json = Record<string, unknown>
const NAME = 'file.name'

/** 'status' e 'note.status' são a mesma propriedade. */
export const fullId = (id: string) => (/^(file|note|formula)\../.test(id) ? id : `note.${id}`)
/** Como o Obsidian escreve: sem note., a não ser que o nome confunda. */
const shortId = (id: string) => (id.startsWith('note.') && !/^(file|note|formula)\./.test(id.slice(5)) ? id.slice(5) : id)

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const list = (value: unknown) => (Array.isArray(value) ? value : [])

function readView(data: unknown): View {
  if (!isObject(data)) throw new Error('Uma das tabelas desta base não pôde ser lida.')
  const columns = [...new Set(list(data.order).filter((id) => typeof id === 'string').map(fullId))]
  const missing = [
    data.type !== undefined && data.type !== 'table' && 'o formato que não é tabela',
    data.groupBy !== undefined && data.groupBy !== null && 'o agrupamento',
    isObject(data.summaries) && Object.keys(data.summaries).length > 0 && 'os resumos no fim das colunas'
  ].filter((text) => typeof text === 'string')
  return {
    name: typeof data.name === 'string' && data.name ? data.name : 'Tabela',
    type: typeof data.type === 'string' ? data.type : 'table',
    columns: columns.length ? columns : [NAME],
    sort: list(data.sort).flatMap((item) => (isObject(item) && typeof item.property === 'string' ? [{ id: fullId(item.property), down: item.direction === 'DESC' }] : [])),
    filter: readFilter(data.filters),
    widths: new Map(Object.entries(isObject(data.columnSize) ? data.columnSize : {}).flatMap(([id, size]) => (typeof size === 'number' && size > 0 ? [[fullId(id), size]] : []))),
    limit: typeof data.limit === 'number' && data.limit > 0 ? data.limit : null,
    missing
  }
}

function open(text: string) {
  const doc = parseDocument(text)
  if (doc.errors.length || (doc.contents !== null && !isMap(doc.contents))) throw new Error('O arquivo da base tem um erro.')
  return doc
}

export function parseBase(text: string): BaseData {
  const data = (open(text).toJS() ?? {}) as Json
  if (data.views !== undefined && data.views !== null && !Array.isArray(data.views)) throw new Error('As tabelas desta base não puderam ser lidas.')
  const properties = Object.entries(isObject(data.properties) ? data.properties : {}).flatMap(([id, item]) => (isObject(item) ? [[fullId(id), item] as const] : []))
  const views = list(data.views).map(readView)
  return {
    filter: readFilter(data.filters),
    formulas: new Map(
      Object.entries(isObject(data.formulas) ? data.formulas : {}).map(([name, text]): [string, Node | Error] => {
        try {
          return [name, parseExpression(String(text))]
        } catch (error) {
          return [name, error as Error]
        }
      })
    ),
    labels: new Map(properties.flatMap(([id, item]) => (typeof item.displayName === 'string' && item.displayName ? [[id, item.displayName]] : []))),
    types: new Map(properties.flatMap(([id, item]) => (typeof item.type === 'string' && Object.hasOwn(TYPES, item.type) ? [[id, item.type as PropertyType]] : []))),
    views: views.length ? views : [readView({ order: [NAME] })]
  }
}

const print = (doc: Document) => doc.toString({ lineWidth: 0 })

/** O que dá para desfazer: uma mudança na base ou numa página. */
export interface Step {
  undo(): void | Promise<void>
  redo(): void | Promise<void>
}
const STEPS = 200

/** A base aberta: conteúdo, desfazer e gravação. Continua na memória do arquivo ao trocar de aba. */
export class BaseDoc {
  data: BaseData
  onChange: () => void = () => {}
  onError: (error: unknown) => void = () => {}
  private text: string
  private past: Step[] = []
  private future: Step[] = []
  /** Letras seguidas num mesmo campo são um passo só. */
  private last: { key: string; time: number } | null = null
  private running: Promise<void> = Promise.resolve()

  constructor(private file: OpenFile) {
    this.text = file.text
    this.data = parseBase(this.text)
  }

  /** Se o arquivo mudou no disco, desfazer apagaria a mudança de fora. */
  static of(file: OpenFile, known?: BaseDoc): BaseDoc {
    if (!known || (known.file !== file && known.text !== file.text)) return new BaseDoc(file)
    known.file = file
    return known
  }

  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }

  private show(text: string) {
    this.data = parseBase(text)
    this.text = text
    this.file.edit(() => this.text)
    this.onChange()
  }

  private record(step: Step) {
    this.past = [...this.past, step].slice(-STEPS)
    this.future = []
    this.last = null
    this.onChange()
  }

  /** key: mudanças seguidas com a mesma chave contam como uma. */
  private apply(change: (doc: Document) => void, key = '') {
    const doc = open(this.text)
    if (doc.contents === null) doc.contents = doc.createNode({}) as never
    change(doc)
    const [before, after] = [this.text, print(doc)]
    if (before === after) return
    const joins = key && this.last?.key === key && Date.now() - this.last.time < 2000 && this.past.length
    this.show(after)
    if (joins) this.past = [...this.past.slice(0, -1), { ...this.past.at(-1)!, redo: () => this.show(after) }]
    else this.record({ undo: () => this.show(before), redo: () => this.show(after) })
    this.last = key ? { key, time: Date.now() } : null
  }

  /** Um passo numa página espera a gravação do anterior, e nenhuma tecla se perde. */
  private enqueue(task: () => Promise<void>) {
    this.running = this.running.then(task).catch((error) => this.onError(error))
    return this.running
  }

  /** Faz uma mudança numa página, que depois pode ser desfeita. */
  perform = (step: Step) =>
    this.enqueue(async () => {
      await step.redo()
      this.record(step)
    })

  private move = (from: 'past' | 'future', to: 'past' | 'future', run: (step: Step) => void | Promise<void>) =>
    this.enqueue(async () => {
      // Um passo que não dá mais certo sai da lista, para não travar os outros.
      const step = this[from].pop()
      if (!step) return
      this.last = null
      try {
        await run(step)
        this[to].push(step)
      } finally {
        this.onChange()
      }
    })
  undo = () => this.move('past', 'future', (step) => step.undo())
  redo = () => this.move('future', 'past', (step) => step.redo())

  // Mudanças

  private inView(at: number, change: (doc: Document, path: (string | number)[]) => void, key?: string) {
    this.apply((doc) => {
      const views = doc.get('views')
      if (!isSeq(views) || !views.items.length) doc.set('views', doc.createNode([{ type: 'table', name: this.data.views[0].name, order: this.data.views[0].columns.map(shortId) }]))
      change(doc, ['views', at])
    }, key)
  }

  setColumns(at: number, columns: string[]) {
    this.inView(at, (doc, path) => doc.setIn([...path, 'order'], doc.createNode(columns.map(shortId))))
  }

  /** O tipo fica no arquivo, para a base lembrar da propriedade e ela poder voltar. */
  hideColumn(at: number, id: string, type: PropertyType) {
    this.inView(at, (doc, path) => {
      doc.setIn([...path, 'order'], doc.createNode(this.data.views[at].columns.filter((other) => other !== id).map(shortId)))
      if (id.startsWith('note.')) this.setOption(doc, id, 'type', type)
    })
  }

  /** A base esquece a propriedade. Nas páginas, ela continua. */
  dropColumn(id: string) {
    this.apply((doc) => {
      this.data.views.forEach((view, at) => {
        const left = view.columns.filter((other) => other !== id)
        if (left.length < view.columns.length) doc.setIn(['views', at, 'order'], doc.createNode((left.length ? left : [NAME]).map(shortId)))
      })
      this.setOption(doc, id, 'type', null)
      this.setOption(doc, id, 'displayName', null)
    })
  }

  /** Uma coluna nova. */
  addColumn(at: number, id: string, type: PropertyType) {
    this.inView(at, (doc, path) => {
      doc.setIn([...path, 'order'], doc.createNode([...this.data.views[at].columns.filter((other) => other !== id), id].map(shortId)))
      this.setOption(doc, id, 'type', type)
    })
  }

  setSort(at: number, sort: Sort[]) {
    this.inView(at, (doc, path) => {
      if (sort.length) doc.setIn([...path, 'sort'], doc.createNode(sort.map(({ id, down }) => ({ property: shortId(id), direction: down ? 'DESC' : 'ASC' }))))
      else doc.deleteIn([...path, 'sort'])
    })
  }

  setWidth(at: number, id: string, width: number) {
    this.inView(at, (doc, path) => {
      const sizes = doc.getIn([...path, 'columnSize'])
      const key = isMap(sizes) ? sizes.items.map((item) => String(item.key)).find((key) => fullId(key) === id) : undefined
      if (isMap(sizes)) sizes.set(key ?? id, Math.round(width))
      else doc.setIn([...path, 'columnSize'], doc.createNode({ [id]: Math.round(width) }))
    })
  }

  /** Sem número, o filtro vale para a base toda. */
  setFilter(at: number | null, filter: Group, key?: string) {
    const change = (doc: Document, path: (string | number)[]) => {
      if (filter.items.length) doc.setIn([...path, 'filters'], doc.createNode(writeFilter(filter)))
      else doc.deleteIn([...path, 'filters'])
    }
    if (at === null) this.apply((doc) => change(doc, []), key)
    else this.inView(at, change, key)
  }

  /** O nome no alto da coluna. A propriedade das páginas continua com o nome dela. */
  setLabel(id: string, label: string | null) {
    this.apply((doc) => this.setOption(doc, id, 'displayName', label))
  }

  private setOption(doc: Document, id: string, name: string, value: string | null) {
    const all = doc.get('properties')
    const key = (isMap(all) ? all.items.map((item) => String(item.key)).find((key) => fullId(key) === id) : undefined) ?? shortId(id)
    const own = isMap(all) ? all.get(key) : undefined
    if (value === null) {
      if (!isMap(all) || !isMap(own)) return
      own.delete(name)
      if (!own.items.length) all.delete(key)
      if (!all.items.length) doc.delete('properties')
    } else if (isMap(own)) own.set(name, value)
    else if (isMap(all)) all.set(key, doc.createNode({ [name]: value }))
    else doc.set('properties', doc.createNode({ [key]: { [name]: value } }))
  }
}
