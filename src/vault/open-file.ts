import { platform } from '../platform'
import { toEditor, toFile } from './text'

export type SaveStatus = 'saved' | 'pending' | 'conflict' | { error: string }

const SAVE_DELAY = 800

/** Um arquivo de texto aberto. Grava uma vez por vez e nunca por cima de uma mudança de fora. */
export class OpenFile {
  onStatus: (status: SaveStatus) => void = () => {}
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

  get dirty() {
    return this.getText !== null
  }

  /** O texto só é montado na hora de gravar, para não pesar a cada tecla. */
  edit(getText: () => string) {
    if (!this.getText && !this.conflict) this.onStatus('pending')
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
          return this.onStatus('conflict')
        }
        this.raw = next
        this.hash = result.hash
        this.settled()
      } catch (error) {
        this.getText ??= getText
        this.onStatus({ error: error instanceof Error ? error.message : String(error) })
      }
    })
    return this.saving
  }

  private settled() {
    if (!this.getText) this.onStatus('saved')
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
