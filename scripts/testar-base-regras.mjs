// As regras das bases, sem abrir o app: expressões, filtros e o que é gravado no arquivo.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { rolldown } from 'rolldown'

const here = dirname(fileURLToPath(import.meta.url))
const out = mkdtempSync(join(tmpdir(), 'mynotion-regras-'))
const entry = 'regras'
const src = (name) => JSON.stringify(join(here, '../src', name).replaceAll('\\', '/'))
const bundle = await rolldown({
  input: entry,
  plugins: [
    {
      name: 'entrada',
      resolveId: (id) => (id === entry ? id : null),
      load: (id) =>
        id === entry
          ? `export * from ${src('base/expression.ts')}; export * from ${src('base/filters.ts')}; export * from ${src('base/base-doc.ts')}; export * from ${src('vault/links.ts')}; export * from ${src('vault/cover.ts')}; export * from ${src('vault/properties.ts')}`
          : null
    }
  ]
})
await bundle.write({ file: join(out, 'regras.mjs'), format: 'esm' })
const { parseExpression, evaluate, toText, passes, readFilter, readCondition, writeCondition, sourceOf, withSource, demands, BaseDoc, parseBase, LinkUpdater, changeNote, putProperty } = await import(
  pathToFileURL(join(out, 'regras.mjs')).href
)
rmSync(out, { recursive: true, force: true })

let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
}

// Uma página de exemplo
const prop = (key, type, value) => ({ key, type, value })
const page = (path, props, more = {}) => ({ path, size: 2048, mtime: new Date(2026, 5, 10, 15, 30).getTime(), ctime: new Date(2026, 0, 2).getTime(), tags: [], links: [], props, ...more })
const duna = page(
  'Livros/Ficção/Duna.md',
  [prop('nota', 'number', 9), prop('status', 'text', 'lido'), prop('título longo', 'text', 'Duna'), prop('lido', 'check', true), prop('quando', 'date', '2026-01-31'), prop('gêneros', 'list', ['ficção', 'épico']), prop('autor', 'text', '[[Frank Herbert|Frank]]'), prop('vazio', 'text', null), prop('preço', 'number', 40), prop('file', 'text', 'x')],
  { tags: ['livro/ficção', 'bom'], links: ['Frank Herbert'] }
)
const frank = page('Pessoas/Frank Herbert.md', [prop('país', 'text', 'EUA')])
const pages = new Map([duna, frank].map((item) => [item.path, item]))
const formulas = new Map(Object.entries({ dobro: 'nota * 2', quatro: 'formula.dobro * 2', laço: 'formula.laço + 1', errada: 'nota +' }).map(([name, text]) => {
  try {
    return [name, parseExpression(text)]
  } catch (error) {
    return [name, error]
  }
}))
const scope = {
  page: duna,
  self: page('Bases/Livros.base', []),
  formulas,
  resolve: (target) => [...pages.keys()].find((path) => path.toLowerCase().endsWith(`${target.toLowerCase().replace(/\.md$/, '')}.md`)) ?? null,
  pageAt: (path) => pages.get(path)
}
const value = (text) => {
  try {
    const result = evaluate(parseExpression(text), scope)
    return typeof result === 'object' && result !== null ? toText(result) : result
  } catch (error) {
    return `erro: ${error.message}`
  }
}
const all = (name, cases) => {
  const wrong = Object.entries(cases).filter(([text, wanted]) => value(text) !== wanted)
  check(name, !wrong.length, wrong.map(([text, wanted]) => `${text} deu ${JSON.stringify(value(text))} e não ${JSON.stringify(wanted)}`).join('; '))
}

all('contas e prioridade', { '1 + 2 * 3': 7, '(1 + 2) * 3': 9, '-2 + 5': 3, '7 % 4': 3, '10 / 4 / 5': 0.5, 'nota * 2 + 1': 19, 'vazio + 1': null, '"a" + 1': 'a1' })
all('comparações', { 'nota > 8': true, 'nota >= 9 && nota < 10': true, 'nota == "9"': true, 'status != "lido"': false, 'sumiu == null': true, 'sumiu > 1': false, 'sumiu < 1': false, 'sumiu != "x"': true, '!sumiu': true, 'false || nota == 9': true })
all('nomes de propriedades', { 'note.nota': 9, 'note["título longo"]': 'Duna', 'note["file"]': 'x', 'preço': 40, 'file.properties.nota': 9 })
all('arquivo', {
  'file.name': 'Duna.md', 'file.basename': 'Duna', 'file.ext': 'md', 'file.folder': 'Livros/Ficção', 'file.size': 2048, 'this.file.folder': 'Bases',
  'file.inFolder("Livros")': true, 'file.inFolder("Livro")': false, 'file.inFolder("livros/ficção/")': true, 'file.hasTag("livro")': true, 'file.hasTag("#bom")': true, 'file.hasTag("liv")': false, 'file.hasTag("x", "bom")': true,
  'file.hasLink("Frank Herbert")': true, 'file.hasLink("Duna")': false, 'file.hasProperty("nota")': true, 'file.tags.contains("#bom")': true
})
all('textos', { 'status.contains("li")': true, 'sumiu.contains("a")': false, 'sumiu.isEmpty()': true, 'vazio.isEmpty()': true, 'status.isEmpty()': false, 'status.startsWith("l")': true, '"a:b:c".replace(/:/, "-")': 'a-b:c', '"a:b:c".replace(":", "-")': 'a-b-c', '"hello world".title()': 'Hello World', '"a,b,c".split(",", 2)': 'a, b', '/^li/.matches(status)': true, 'status.length': 4 })
all('listas', { 'note["gêneros"].contains("épico")': true, '[1,2,3,4].filter(value > 2)': '3, 4', '[1,2].map(value + index)': '1, 3', '[1,2,3].reduce(acc + value, 0)': 6, '[3,1,2].sort()[0]': 1, '[1,[2,[3]]].flat().length': 3, '[1,1,2].unique().length': 2, 'list("a").length': 1, '[1,2,3].slice(1).join("-")': '2-3' })
all('números', { '(2.5).round()': 3, '(2.3333).round(2)': 2.33, '(1.005).round(2)': 1.01, '(3.14159).toFixed(2)': '3.14', 'max(1, nota, 3)': 9, 'number("3.4")': 3.4, 'number(true)': 1 })
all('datas', {
  'quando + "1M"': '2026-02-28', 'quando + "1d"': '2026-02-01', 'date("2024-12-01") + "1M" + "4h" + "3m"': '2025-01-01 04:03:00', 'quando > "2026-01-01"': true, 'quando == date("2026-01-31")': true, 'quando.year': 2026, 'quando.format("DD/MM/YYYY")': '31/01/2026',
  '(date("2026-02-01") - quando).days': 1, 'file.mtime > date("2026-06-10")': true, 'file.mtime.date() == date("2026-06-10")': true, 'now() - "1d" < now()': true, 'quando.format("[dia] D")': 'dia 31', 'date("2026-02-31")': 'erro: "2026-02-31" não é uma data', "duration('5h') * 2 > '9h'": true
})
all('links', { 'autor == link("Frank Herbert")': true, 'autor.asFile().país': 'EUA', 'autor.contains("Frank")': true, 'link("x", "y")': 'y', 'autor == file("Pessoas/Frank Herbert.md")': true })
all('if e fórmulas', { 'if(nota > 5, "bom", "ruim")': 'bom', 'if(sumiu, 1)': null, 'formula.quatro': 36, 'formula.laço': 'erro: A fórmula "laço" depende dela mesma', 'formula.errada': 'erro: A expressão está incompleta', 'formula.outra': 'erro: A fórmula "outra" não existe' })
all('o que não existe avisa', { 'html("a")': 'erro: html() ainda não funciona no mynotion', 'file.backlinks': 'erro: file.backlinks ainda não funciona no mynotion', 'nota +': 'erro: A expressão está incompleta', 'nota ==== 1': 'erro: Não esperava "=="', 'constructor.constructor("return 1")()': 'erro: Isso não é uma função', '"a".constructor': null, 'file.__proto__': null })
check('uma expressão funda demais avisa', value(`${'('.repeat(5000)}1${')'.repeat(5000)}`) === 'erro: A expressão é longa demais', value(`${'('.repeat(5000)}1${')'.repeat(5000)}`))

// Filtros
const problems = new Map()
const pass = (data) => passes(readFilter(data), scope, problems)
check('sem filtro, tudo passa', pass(undefined) && pass({ and: [] }))
check('todas, qualquer uma e nenhuma', pass({ and: ['nota > 1', 'lido == true'] }) && !pass({ and: ['nota > 1', 'nota > 100'] }) && pass({ or: ['nota > 100', 'nota > 1'] }) && !pass({ not: ['nota > 100', 'nota > 1'] }) && pass({ not: ['nota > 100'] }))
check('o exemplo do Obsidian', pass({ or: ['file.hasTag("tag")', { and: ['file.hasTag("livro")', 'file.hasLink("Frank Herbert")'] }, { not: ['file.hasTag("livro")', 'file.inFolder("Leitura")'] }] }))
check('nenhum problema até aqui', !problems.size, [...problems])
check('uma condição com erro avisa e não esconde nada', pass({ and: ['html("x")', 'nota > 1'] }) && !pass({ and: ['html("x")', 'nota > 100'] }) && pass({ not: ['nota +'] }) && problems.size === 2, [...problems])
let wrong = ''
try {
  readFilter({ xor: ['a'] })
} catch (error) {
  wrong = error.message
}
check('um grupo desconhecido dá erro', wrong.includes('xor'))

const conditions = [
  [{ id: 'note.status', op: 'is', value: 'lido' }, 'text', 'status == "lido"'],
  [{ id: 'note.status', op: 'hasNot', value: 'a "b"' }, 'text', '!status.contains("a \\"b\\"")'],
  [{ id: 'note.título longo', op: 'starts', value: 'D' }, 'text', 'note["título longo"].startsWith("D")'],
  [{ id: 'note.file', op: 'filled', value: '' }, 'text', '!note["file"].isEmpty()'],
  [{ id: 'note.nota', op: 'gte', value: '-3' }, 'number', 'nota >= -3'],
  [{ id: 'note.quando', op: 'lt', value: '2026-01-01' }, 'date', 'quando < date("2026-01-01")'],
  [{ id: 'note.lido', op: 'off', value: '' }, 'check', 'lido != true'],
  [{ id: 'file.mtime', op: 'is', value: '2026-06-10' }, 'date', 'file.mtime.date() == date("2026-06-10")'],
  [{ id: 'file.name', op: 'has', value: 'x' }, 'text', 'file.basename.contains("x")'],
  [{ id: 'file.folder', op: 'out', value: 'A/B' }, 'folder', '!file.inFolder("A/B")'],
  [{ id: 'file.tags', op: 'has', value: 'livro' }, 'tags', 'file.hasTag("livro")'],
  [{ id: 'formula.dobro', op: 'gt', value: '3' }, 'number', 'formula.dobro > 3']
]
for (const [condition, kind, text] of conditions)
  if (writeCondition(condition, kind) !== text || JSON.stringify(readCondition(text)) !== JSON.stringify(condition)) check(`ida e volta de ${text}`, false, [writeCondition(condition, kind), readCondition(text)])
check('as condições vão e voltam do texto', true)
check('o resto fica como foi escrito', ['nota > 1 && lido', 'file.hasTag("a", "b")', 'nota + 1 > 2', '!nota', 'file.name == "a"', '-nota'].every((text) => readCondition(text) === null))

const mixed = readFilter({ and: ['file.ext == "md"', 'file.inFolder("Livros")', 'nota > 1'] })
check('acha de onde vêm as páginas', JSON.stringify(sourceOf(mixed)) === '{"folders":["Livros"],"tags":[],"onlyPages":true,"rest":["nota > 1"]}', sourceOf(mixed))
check('e troca sem perder os outros filtros', JSON.stringify(withSource(mixed, { tag: 'bom' }).items) === '["file.ext == \\"md\\"","file.hasTag(\\"bom\\")","nota > 1"]')
check('com "qualquer uma", o filtro antigo vira um grupo', JSON.stringify(withSource(readFilter({ or: ['a', 'b'] }), { folder: 'X' }).items.at(-1)) === '{"join":"or","items":["a","b"]}')
check('uma página nova já cumpre os filtros simples', JSON.stringify(demands(mixed, readFilter({ and: ['status == "ler"', 'lido != true'] })).map(({ id, value }) => [id, value])) === '[["file.folder","Livros"],["note.status","ler"]]')

// O arquivo
const original = `# minha base
filters:
  and:
    - file.hasTag("livro") # só livros
formulas:
  dobro: nota * 2
properties:
  note.nota:
    displayName: Nota
views:
  - type: table
    name: Lidos
    groupBy:
      property: status
      direction: ASC
    order:
      - file.name
      - note.nota
      - formula.dobro
    sort:
      - property: nota
        direction: DESC
    columnSize:
      note.nota: 90
    novidade: 1
  - type: cards
    name: Capas
`
let written = original
const doc = new BaseDoc({ text: original, edit: (get) => (written = get()) })
const view = () => doc.data.views[0]
check('lê a base do Obsidian', view().columns.join() === 'file.name,note.nota,formula.dobro' && view().sort[0].down && view().widths.get('note.nota') === 90 && doc.data.labels.get('note.nota') === 'Nota' && doc.data.views.length === 2 && view().missing.length === 1 && doc.data.views[1].missing.length === 1, doc.data)
doc.setSort(0, [{ id: 'note.nota', down: false }])
check('uma mudança mexe só no trecho dela', written === original.replace('direction: DESC', 'direction: ASC'), written)
await doc.undo()
check('desfazer devolve o texto original', written === original, written)
await doc.redo()
await doc.undo()
doc.setWidth(0, 'note.nota', 120.4)
doc.setWidth(0, 'file.name', 300)
check('as larguras usam a chave que já existe', written.includes('note.nota: 120\n      file.name: 300'), written)
doc.addColumn(0, 'note.páginas', 'number')
check('uma coluna nova guarda o tipo', written.includes('      - páginas\n') && doc.data.types.get('note.páginas') === 'number', written)
doc.setFilter(0, { join: 'and', items: ['a'] }, 'filtro')
doc.setFilter(0, { join: 'and', items: ['ab'] }, 'filtro')
await doc.undo()
check('letras seguidas são um passo só', view().filter.items.length === 0, view().filter)
check('comentários e opções desconhecidas ficam', written.includes('# minha base') && written.includes('# só livros') && written.includes('novidade: 1') && written.includes('groupBy:'))
const empty = new BaseDoc({ text: '', edit: (get) => (written = get()) })
check('um arquivo vazio é uma base com o nome das páginas', empty.data.views[0].columns.join() === 'file.name')
empty.setColumns(0, ['file.name', 'note.file.x', 'note.a'])
check('e ganha uma tabela na primeira mudança', written === 'views:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n      - note.file.x\n      - a\n' && parseBase(written).views[0].columns.join() === 'file.name,note.file.x,note.a', written)
const errors = ['- a\n', 'views: 3\n', 'a: [1\n', 'filters:\n  xor: []\n', 'views:\n  - 1\n'].map((text) => {
  try {
    parseBase(text)
    return false
  } catch {
    return true
  }
})
check('um arquivo errado dá erro', errors.every(Boolean), errors)

// Renomear uma pasta
const updater = new LinkUpdater(['Livros/A.md', 'Outra/B.md'], 'Livros', 'Estante')
check('renomear a pasta corrige o filtro', updater.base('- file.inFolder("Livros")\n- file.inFolder(\'Livros/Bons\')\n- "file.inFolder(\\"Livros\\")"\n- file.inFolder("Livrosx")\n') ===  '- file.inFolder("Estante")\n- file.inFolder(\'Estante/Bons\')\n- "file.inFolder(\\"Estante\\")"\n- file.inFolder("Livrosx")\n')

// A página
const put = (text, ...change) => changeNote(text, (yaml) => putProperty(yaml, ...change))
check('a primeira propriedade cria o topo', put('texto\n', 'nota', 3, 'number') === '---\nnota: 3\n---\ntexto\n', put('texto\n', 'nota', 3, 'number'))
check('mudar uma não mexe nas outras', put('---\na:   1 # x\nb: 2\n---\nt', 'b', 5, 'number') === '---\na:   1 # x\nb: 5\n---\nt')
check('uma página com erro no topo não é mudada', put('---\na: [1\n---\nt', 'b', 5, 'number') === null)
check('sem propriedades, o topo sai', changeNote('---\na: 1\n---\nt', () => '') === 't')

console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
process.exit(failed ? 1 : 0)
