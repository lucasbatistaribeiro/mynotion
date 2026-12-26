import { platform } from '../platform'
import { toEditor, toFile } from './text'

export type SaveStatus = 'saved' | 'pending' | 'conflict' | { error: string }

const SAVE_DELAY = 800

/** O que o editor usa de um arquivo. O texto de um cartão do canvas também serve. */
export type Editable = Pick<OpenFile, 'path' | 'text' | 'dirty' | 'memory' | 'edit' | 'flush'>

/** Um arquivo aberto. Grava uma vez por vez e nunca por cima de uma mudança de fora. Uma imagem não tem texto e nunca é gravada. */
export class OpenFile {
  onStatus: (status: SaveStatus) => void = () => {}
  status: SaveStatus = 'saved'
  /** Cursor, rolagem e desfazer, guardados pelo editor ou pelo canvas ao sair da tela. */
  memory: { view?: unknown } = {}
  private getText: (() => string) | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private saving: Promise<void> = Promise.resolve()
  private conflict = false

  private constructor(
    /** Muda quando o app renomeia ou move o arquivo aberto. */
    public path: string,
    private raw: string,
    private hash: string
  ) {}

  static async open(path: string) {
    const { text, hash } = await platform.readFile(path)
    return new OpenFile(path, text, hash)
  }

  get text() {
    return toEditor(this.raw)
  }

  /** Muda quando o conteúdo muda. */
  get version() {
    return this.hash
  }

  get dirty() {
    return this.getText !== null
  }

  /** O texto só é montado na hora de gravar, para não pesar a cada tecla. */
  edit(getText: () => string) {
    if (!this.getText && !this.conflict) this.report('pending')
    this.getText = getText
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY)
  }

  flush(): Promise<void> {
    clearTimeout(this.timer)
    const getText = this.getText
    if (!getText || this.conflict) return this.saving
    this.getText = null
    // O texto é lido já, porque o editor pode fechar logo depois.
    const edited = getText()
    this.saving = this.saving.then(async () => {
      const next = toFile(this.raw, edited)
      if (next === this.raw) return this.settled()
      try {
        const result = await platform.writeFile(this.path, next, this.hash)
        if (!result.ok) {
          this.getText ??= getText
          this.conflict = true
          return this.report('conflict')
        }
        this.raw = next
        this.hash = result.hash
        this.settled()
      } catch (error) {
        this.getText ??= getText
        this.report({ error: error instanceof Error ? error.message : String(error) })
      }
    })
    return this.saving
  }

  private settled() {
    if (!this.getText) this.report('saved')
  }

  private report(status: SaveStatus) {
    this.status = status
    this.onStatus(status)
  }

  /** Mantém o texto do editor e grava por cima da versão de fora. */
  async keepMine() {
    this.hash = (await platform.readFile(this.path)).hash
    this.conflict = false
    await this.flush()
  }

  /** Verdadeiro se o arquivo no disco não é mais o que está aberto. */
  async changedOutside() {
    await this.saving
    return (await platform.readFile(this.path)).hash !== this.hash
  }

  discard() {
    clearTimeout(this.timer)
    this.getText = null
  }
}
