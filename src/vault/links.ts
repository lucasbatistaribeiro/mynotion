import { baseOf, movedPath } from './names'

const depth = (path: string) => path.split('/').length
/** Com nomes repetidos, vale o mais perto da raiz e depois a ordem alfabética, para o resultado ser sempre o mesmo. */
const isBetter = (path: string, other: string) => depth(path) - depth(other) || (path < other ? -1 : 1)

/** Encontra o arquivo de um [[link]] pelo caminho completo ou pelo nome. */
export class LinkResolver {
  private byPath = new Map<string, string>()
  private byName = new Map<string, string>()

  constructor(paths: Iterable<string>) {
    for (const path of paths) {
      const key = path.toLowerCase()
      const name = baseOf(key)
      for (const k of new Set([key, key.replace(/\.md$/, '')])) this.byPath.set(k, path)
      for (const k of new Set([name, name.replace(/\.md$/, '')])) {
        const other = this.byName.get(k)
        if (other === undefined || isBetter(path, other) < 0) this.byName.set(k, path)
      }
    }
  }

  resolve(target: string) {
    const key = target.split('#')[0].trim().toLowerCase()
    return this.byPath.get(key) ?? this.byName.get(key) ?? null
  }

  file(path: string) {
    return this.byPath.get(path.toLowerCase()) ?? null
  }
}

// Código fica de fora. Em tabelas, a barra do apelido vem escapada: [[Nota\|apelido]].
const TOKEN = /^(```|~~~)[\s\S]*?^\1|`[^`\n]*`|\[\[([^\]|#\n]+?)(\\?[|#][^\]\n]*)?\]\]/gm

/** Troca o destino de cada [[link]] do texto. Com null, o link fica como está, byte a byte. */
export function mapWikiLinks(text: string, change: (target: string) => string | null): string {
  const front = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)?.[0].length ?? 0
  return text.replace(TOKEN, (all: string, _fence, target: string | undefined, rest: string | undefined, offset: number) => {
    if (target === undefined) return all
    // Numa propriedade entre aspas simples, o YAML escreve ' como ''.
    const before = offset < front ? text.slice(text.lastIndexOf('\n', offset) + 1, offset) : ''
    const quoted = /^[^"']*'/.test(before)
    const next = change((quoted ? target.replaceAll("''", "'") : target).trim())
    return next === null ? all : `[[${quoted ? next.replaceAll("'", "''") : next}${rest ?? ''}]]`
  })
}

export function wikiLinks(text: string): Set<string> {
  const links = new Set<string>()
  mapWikiLinks(text, (target) => (links.add(target), null))
  return links
}

/** Atualiza os links de um arquivo depois que algo foi renomeado ou movido. */
export class LinkUpdater {
  private readonly before: LinkResolver
  private readonly after: LinkResolver

  constructor(
    paths: string[],
    private readonly from: string,
    private readonly to: string
  ) {
    this.before = new LinkResolver(paths)
    this.after = new LinkResolver(paths.map((path) => movedPath(path, from, to)))
  }

  /** O novo destino, ou null se o link continua levando ao mesmo arquivo. */
  private target = (target: string): string | null => {
    const old = this.before.resolve(target)
    if (!old) return null
    const now = movedPath(old, this.from, this.to)
    if (this.after.resolve(target) === now) return null
    const full = /\.md$/i.test(target) ? now : now.replace(/\.md$/i, '')
    // Só o nome, quando ele basta. Quem usava o caminho completo continua com ele.
    const name = baseOf(full)
    return !target.includes('/') && this.after.resolve(name) === now ? name : full
  }

  note(text: string) {
    return mapWikiLinks(text, this.target)
  }

  /** As pastas citadas nos filtros de uma base, e os links. */
  base(text: string) {
    const moved = text.replace(/(inFolder\(\s*)(\\?["'])(.*?)(\2\s*\))/g, (all: string, start: string, quote: string, folder: string, end: string) => {
      const next = movedPath(folder, this.from, this.to)
      // Uma aspa no nome novo poderia fechar o texto antes da hora.
      return next === folder || /["']/.test(next) ? all : start + quote + next + end
    })
    return this.note(moved)
  }

  /** Muda só os trechos necessários, para manter a formatação do arquivo. */
  canvas(text: string) {
    return text.replace(/("(file|text)"\s*:\s*)("(?:[^"\\]|\\.)*")/g, (all: string, key: string, kind: string, json: string) => {
      const value: string = JSON.parse(json)
      let next = value
      if (kind === 'text') next = this.note(value)
      else {
        const old = this.before.file(value)
        if (old) next = movedPath(old, this.from, this.to)
        if (next === old) next = value
      }
      return next === value ? all : key + JSON.stringify(next)
    })
  }
}
