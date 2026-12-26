/** Tabelas do Markdown como texto: achar as células, trocar uma e mudar linhas e colunas. */

export interface Cell {
  /** O espaço entre as barras. */
  from: number
  to: number
  /** Sem os espaços das pontas. */
  text: string
}

/** Citações e recuo antes da tabela. */
const START = /^(?:\s*>)*\s*/

/** As células de uma linha, com posições dentro dela. */
export function cellsOf(line: string): Cell[] {
  let from = START.exec(line)![0].length
  if (line[from] === '|') from++
  const cells: Cell[] = []
  const push = (to: number) => cells.push({ from, to, text: line.slice(from, to).trim() })
  for (let i = from; i < line.length; i++) {
    if (line[i] === '\\') i++
    else if (line[i] === '|') {
      push(i)
      from = i + 1
    }
  }
  if (line.slice(from).trim() || !cells.length) push(line.length)
  return cells
}

/** Do arquivo para a tela: as barras sem escape e as quebras de linha de verdade. */
export const toCell = (text: string) => text.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n')
export const fromCell = (text: string) =>
  text
    .trim()
    .replace(/\\?\|/g, '\\|')
    .replace(/\s*\n\s*/g, '<br>')

const joined = (start: string, cells: string[]) => `${start}| ${cells.join(' | ')} |`

/** A troca que põe um texto numa célula, mexendo só nela. */
export function setCell(line: string, column: number, text: string): { from: number; to: number; insert: string } {
  const cells = cellsOf(line)
  const cell = cells[column]
  if (!cell) {
    // A linha tem menos células do que o cabeçalho.
    const texts = Array.from({ length: column + 1 }, (_, i) => cells[i]?.text ?? '')
    texts[column] = text
    return { from: 0, to: line.length, insert: joined(START.exec(line)![0], texts) }
  }
  if (!cell.text) return { from: cell.from, to: cell.to, insert: text ? ` ${text} ` : '  ' }
  const from = cell.from + line.slice(cell.from, cell.to).search(/\S/)
  return { from, to: from + cell.text.length, insert: text }
}

export type TableChange = 'row-above' | 'row-below' | 'row-up' | 'row-down' | 'row-delete' | 'column-left' | 'column-right' | 'column-back' | 'column-on' | 'column-delete'

/** Muda as linhas de uma tabela. Devolve null se não sobrar nada. A linha 0 é o cabeçalho, e a 1, a primeira depois dos traços. */
export function changeTable(lines: string[], change: TableChange, row: number, column: number): { lines: string[]; row: number; column: number } | null {
  const start = START.exec(lines[0])![0]
  const [header, dashes, ...body] = lines
  const width = cellsOf(header).length
  const rows = [header, ...body]
  const blank = (size: number) => joined(start, Array<string>(size).fill(''))
  const done = (all: string[], row: number, column: number) => ({ lines: [all[0], dashes, ...all.slice(1)], row, column })
  switch (change) {
    case 'row-above':
    case 'row-below': {
      const at = change === 'row-below' ? row + 1 : row
      if (at === 0) return done([blank(width), ...rows], 0, column)
      rows.splice(at, 0, blank(width))
      return done(rows, at, column)
    }
    case 'row-up':
    case 'row-down': {
      const to = change === 'row-up' ? row - 1 : row + 1
      if (to < 0 || to >= rows.length) return done(rows, row, column)
      ;[rows[row], rows[to]] = [rows[to], rows[row]]
      return done(rows, to, column)
    }
    case 'row-delete':
      rows.splice(row, 1)
      return rows.length ? done(rows, Math.min(row, rows.length - 1), column) : null
  }
  // Nas colunas, todas as linhas mudam.
  const edit = (line: string, fill: string) => {
    const cells = cellsOf(line).map(({ text }) => text)
    while (cells.length < width) cells.push(fill)
    if (change === 'column-left') cells.splice(column, 0, fill)
    else if (change === 'column-right') cells.splice(column + 1, 0, fill)
    else if (change === 'column-delete') cells.splice(column, 1)
    else {
      const to = change === 'column-back' ? column - 1 : column + 1
      if (to >= 0 && to < width) [cells[column], cells[to]] = [cells[to], cells[column]]
    }
    return joined(START.exec(line)![0], cells)
  }
  if (change === 'column-delete' && width < 2) return null
  const to = { 'column-left': column, 'column-right': column + 1, 'column-delete': Math.min(column, width - 2), 'column-back': Math.max(column - 1, 0), 'column-on': Math.min(column + 1, width - 1) }[change]
  return { lines: [edit(header, ''), edit(dashes, '---'), ...body.map((line) => edit(line, ''))], row, column: to }
}
