/**
 * O arquivo .timeline: a lista de páginas, no formato dos cartões de um canvas. Campos desconhecidos são mantidos.
 * A posição de cada uma vem da data, então não há x nem y.
 */
import type { OpenFile } from '../vault/open-file'

export interface TimelineItem {
  id: string
  type: string
  file?: string
  /** Escritas à mão nesta timeline. Valem mais que as propriedades da página. */
  date?: string
  end?: string
  [extra: string]: unknown
}
export interface TimelineData {
  nodes: TimelineItem[]
  /** As propriedades que têm a data. Sem elas, o app procura pelos nomes mais comuns. */
  startKey?: string
  endKey?: string
  [extra: string]: unknown
}

export function parseTimeline(text: string): TimelineData {
  const data = text.trim() ? JSON.parse(text) : {}
  const nodes = data?.nodes ?? []
  if (typeof data !== 'object' || data === null || Array.isArray(data) || !Array.isArray(nodes) || nodes.some((node) => typeof node?.id !== 'string'))
    throw new Error('O arquivo não é uma timeline')
  return { ...data, nodes }
}
const serialize = (data: TimelineData) => JSON.stringify(data, null, '\t')

const STEPS = 200

/** A timeline aberta: conteúdo, desfazer e gravação. Continua na memória do arquivo ao trocar de aba. */
export class TimelineDoc {
  data: TimelineData
  onChange: () => void = () => {}
  private past: TimelineData[] = []
  private future: TimelineData[] = []

  constructor(private file: OpenFile) {
    this.data = parseTimeline(file.text)
  }

  /** Se o arquivo mudou no disco, desfazer apagaria a mudança de fora. */
  static of(file: OpenFile, known?: TimelineDoc): TimelineDoc {
    if (!known || (known.file !== file && serialize(known.data) !== file.text)) return new TimelineDoc(file)
    known.file = file
    return known
  }

  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }

  private show(data: TimelineData) {
    this.data = data
    this.file.edit(() => serialize(this.data))
    this.onChange()
  }
  apply(data: TimelineData) {
    this.past = [...this.past, this.data].slice(-STEPS)
    this.future = []
    this.show(data)
  }
  undo() {
    const data = this.past.pop()
    if (!data) return
    this.future.push(this.data)
    this.show(data)
  }
  redo() {
    const data = this.future.pop()
    if (!data) return
    this.past.push(this.data)
    this.show(data)
  }

  /** Um campo vazio sai do arquivo. */
  change(id: string, fields: Partial<TimelineItem>) {
    this.apply({ ...this.data, nodes: this.data.nodes.map((node) => (node.id === id ? { ...node, ...fields } : node)) })
  }
}
