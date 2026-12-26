/** Regras de nomes. Valem as do Windows em todos os aparelhos, para o cofre funcionar em qualquer um. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i

/** O que o sistema de arquivos não aceita, ou null se o nome serve. */
export function fileNameProblem(name: string): string | null {
  if (!name.trim()) return 'O nome não pode ficar vazio.'
  if (name.startsWith('.')) return 'O nome não pode começar com ponto.'
  if (/[\\/:*?"<>|\0-\x1f]/.test(name)) return 'O nome não pode ter \\ / : * ? " < > |'
  if (/[. ]$/.test(name)) return 'O nome não pode terminar com ponto ou espaço.'
  if (RESERVED.test(name)) return 'O Windows reserva esse nome. Escolha outro.'
  if (name.length > 200) return 'O nome é longo demais.'
  return null
}

/** Para nomes escolhidos no app: também recusa o que quebraria um [[link]]. */
export const nameProblem = (name: string) =>
  fileNameProblem(name) ?? (/[#^[\]]/.test(name) ? 'O nome não pode ter # ^ [ ], porque os links deixariam de funcionar.' : null)

export const invalidPath = (path: unknown) =>
  typeof path !== 'string' || path.split('/').some((part) => fileNameProblem(part) !== null)

/** Para comparar sem acentos nem maiúsculas. */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const baseOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
export const joinPath = (folder: string, name: string) => (folder ? `${folder}/${name}` : name)
/** Só notas, canvas e timelines escondem a extensão. */
export const titleOf = (path: string) => baseOf(path).replace(/\.(md|canvas|timeline)$/i, '')
export const isNote = (path = '') => /\.md$/i.test(path)
export const isImage = (path = '') => /\.(png|jpe?g|gif|webp|svg)$/i.test(path)
/** O caminho depois que from virou to, também para o que está dentro de uma pasta movida. */
export const movedPath = (path: string, from: string, to: string) =>
  path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : path

/** '1 arquivo', '2 arquivos'. */
export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
