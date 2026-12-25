import type { Editable, OpenFile } from '../vault/open-file'
import { type CanvasData, type CanvasNode, type CanvasSettings, parseCanvas, serializeCanvas, settingsOf, withSettings } from './json-canvas'
import { type Ids, patchNodes, removeItems } from './operations'

type Size = Pick<CanvasNode, 'width' | 'height'>
const STEPS = 200
const TOGETHER = 1000

/** O canvas aberto: conteúdo, histórico de desfazer e gravação. Continua na memória do arquivo ao trocar de aba. */
export class CanvasDoc {
  data: CanvasData
  /** Avisa a tela. Se vierem ids, eles passam a ser a seleção. */
  onChange: (select?: Ids) => void = () => {}
  private past: CanvasData[] = []
  private future: CanvasData[] = []
  private last: { tag?: string; time: number } = { time: 0 }
  /** O canvas com o texto que está sendo escrito num cartão. */
  private draft: (() => CanvasData) | null = null

  constructor(private file: OpenFile) {
    this.data = parseCanvas(file.text)
  }

  /** Se o arquivo mudou no disco, o histórico antigo não vale mais: desfazer apagaria a mudança de fora. */
  static of(file: OpenFile, known?: CanvasDoc): CanvasDoc {
    if (!known || (known.file !== file && serializeCanvas(known.data) !== file.text)) return new CanvasDoc(file)
    known.file = file
    return known
  }

  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }

  private save() {
    this.file.edit(() => serializeCanvas(this.draft?.() ?? this.data))
  }

  /** Mudanças seguidas com a mesma etiqueta são desfeitas de uma vez. */
  apply(change: (data: CanvasData) => CanvasData, { select, tag }: { select?: Ids; tag?: string } = {}) {
    const next = change(this.data)
    if (next === this.data) return
    const time = Date.now()
    if (!tag || tag !== this.last.tag || time - this.last.time > TOGETHER) this.past = [...this.past, this.data].slice(-STEPS)
    this.last = { tag, time }
    this.future = []
    this.show(next, select)
  }

  undo() {
    const data = this.past.pop()
    if (!data) return
    this.future.push(this.data)
    this.last = { time: 0 }
    this.show(data)
  }

  redo() {
    const data = this.future.pop()
    if (!data) return
    this.past.push(this.data)
    this.last = { time: 0 }
    this.show(data)
  }

  get settings() {
    return settingsOf(this.data)
  }

  /** Fica fora do histórico: desfazer um cartão não muda as configurações. */
  setSettings(settings: CanvasSettings) {
    const change = (data: CanvasData) => withSettings(data, settings)
    this.past = this.past.map(change)
    this.future = this.future.map(change)
    this.show(change(this.data))
  }

  /** Um acerto que faz parte do passo anterior, como a altura depois de mudar a letra. */
  amend(change: (data: CanvasData) => CanvasData) {
    const next = change(this.data)
    if (next !== this.data) this.show(next)
  }

  /** Tira um texto que ficou vazio. Se ele acabou de ser criado, é como se nunca tivesse existido. */
  dropEmpty(id: string) {
    const nodeIn = (data: CanvasData) => data.nodes.find((node) => node.id === id)
    // Volta para antes de ele existir, passando pelas mudanças de estilo.
    let at = this.past.length - 1
    while (at >= 0 && nodeIn(this.past[at])?.text === '') at--
    if (at >= 0 && !nodeIn(this.past[at])) {
      const before = this.past[at]
      this.past = this.past.slice(0, at)
      this.last = { time: 0 }
      this.show(before)
    } else this.apply((data) => removeItems(data, new Set([id])))
  }

  private show(data: CanvasData, select?: Ids) {
    this.data = data
    this.save()
    this.onChange(select)
  }

  /**
   * O texto de um cartão, para o editor. Grava enquanto se escreve e vira um só passo no histórico, ao sair.
   * Num texto livre e num post-it, o tamanho acompanha o que foi escrito.
   */
  textOf(id: string, sizeOf?: () => Partial<Size>): Editable {
    let read: (() => string) | null = null
    const withText = (data: CanvasData, text: string) => patchNodes(data, (node) => (node.id === id ? { text, ...sizeOf?.() } : undefined))
    return {
      path: '',
      text: this.data.nodes.find((node) => node.id === id)?.text ?? '',
      dirty: false,
      memory: {},
      edit: (getText) => {
        read = getText
        this.draft = () => withText(this.data, getText())
        this.save()
      },
      flush: async () => {
        if (!read) return
        const text = read()
        read = null
        this.draft = null
        this.apply((data) => withText(data, text))
      }
    }
  }
}
