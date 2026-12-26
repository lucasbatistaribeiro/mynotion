/** Processo separado: lê o cofre e mantém o índice SQLite sem travar a interface. */
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import Database from 'better-sqlite3'
import { LinkResolver } from '../src/vault/links'
import { splitNote } from '../src/vault/cover'
import { baseOf, isBase, isBoard, isNote, movedPath } from '../src/vault/names'
import { parseCanvasFile, parseNote } from './parse-note'
import type { FileEntry, PageInfo, SearchResult, TagCount, VaultEvent } from '../src/platform/types'

export type IndexerRequest =
  | { type: 'open'; root: string; db: string }
  | { type: 'paths'; paths: string[] }
  | { type: 'rescan' }
  | { type: 'search'; id: number; query: string }
  | { type: 'backlinks'; id: number; path: string }
  | { type: 'tags'; id: number }
  /** Entra na fila, para responder com o que acabou de ser gravado. */
  | { type: 'pages'; id: number; paths?: string[] }
  /** Os arquivos do cofre e quais têm links que podem mudar se from virar to. */
  | { type: 'linking'; id: number; from: string; to: string }
  | { type: 'move'; from: string; to: string }

export type IndexerMessage = { event: VaultEvent } | { id: number; result?: unknown; error?: string }

export interface Linking {
  paths: string[]
  sources: string[]
}

interface Found {
  path: string
  size: number
  mtime: number
  ctime: number
}

const SCHEMA_VERSION = 4
const BATCH = 200

let root = ''
let db: Database.Database
let queue: Promise<unknown> = Promise.resolve()

const send = (message: IndexerMessage) => process.parentPort.postMessage(message)
const emit = (event: VaultEvent) => send({ event })
const linkName = (path: string) => baseOf(path).replace(/\.md$/i, '').toLowerCase()

function openDatabase(file: string) {
  db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = NORMAL')
  if (db.pragma('user_version', { simple: true }) !== SCHEMA_VERSION) {
    db.exec(`
      DROP TABLE IF EXISTS files; DROP TABLE IF EXISTS notes;
      DROP TABLE IF EXISTS links; DROP TABLE IF EXISTS tags; DROP TABLE IF EXISTS props;
      DROP TABLE IF EXISTS folders;
      CREATE TABLE folders (path TEXT PRIMARY KEY);
      CREATE TABLE files (id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, size INTEGER, mtime REAL, ctime REAL, data TEXT);
      CREATE VIRTUAL TABLE notes USING fts5(name, body, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
      CREATE TABLE links (file INTEGER NOT NULL, target TEXT NOT NULL, link TEXT NOT NULL);
      CREATE INDEX links_target ON links (target);
      CREATE INDEX links_file ON links (file);
      CREATE TABLE tags (file INTEGER NOT NULL, tag TEXT NOT NULL);
      CREATE INDEX tags_tag ON tags (tag);
      CREATE INDEX tags_file ON tags (file);
      CREATE TABLE props (file INTEGER NOT NULL, key TEXT NOT NULL, value TEXT);
      CREATE INDEX props_key ON props (key, value);
      CREATE INDEX props_file ON props (file);
    `)
    db.pragma(`user_version = ${SCHEMA_VERSION}`)
  }
}

let resolver: LinkResolver | null = null

const emitFiles = () => {
  resolver = null
  emit({
    type: 'files',
    files: db.prepare('SELECT path, size, mtime FROM files').all() as FileEntry[],
    folders: db.prepare('SELECT path FROM folders').pluck().all() as string[]
  })
}

async function walk(folder: string, found: Found[], folders: string[]) {
  const entries = await readdir(join(root, folder), { withFileTypes: true })
  await Promise.all(
    entries.map(async (entry) => {
      if (entry.name.startsWith('.')) return
      const path = folder ? `${folder}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        folders.push(path)
        return walk(path, found, folders)
      }
      if (!entry.isFile()) return
      const info = await stat(join(root, path)).catch(() => null)
      if (info) found.push({ path, size: info.size, mtime: info.mtimeMs, ctime: info.birthtimeMs })
    })
  )
}

function removeIds(ids: number[]) {
  const statements = [
    'DELETE FROM files WHERE id = ?',
    'DELETE FROM notes WHERE rowid = ?',
    'DELETE FROM links WHERE file = ?',
    'DELETE FROM tags WHERE file = ?',
    'DELETE FROM props WHERE file = ?'
  ].map((sql) => db.prepare(sql))
  db.transaction(() => ids.forEach((id) => statements.forEach((s) => s.run(id))))()
}

async function indexFiles(files: Found[], onProgress?: (done: number) => void) {
  const findId = db.prepare('SELECT id FROM files WHERE path = ?').pluck()
  const addFile = db.prepare('INSERT INTO files (path, size, mtime, ctime, data) VALUES (?, ?, ?, ?, ?)')
  const addNote = db.prepare('INSERT INTO notes (rowid, name, body) VALUES (?, ?, ?)')
  const addLink = db.prepare('INSERT INTO links VALUES (?, ?, ?)')
  const addTag = db.prepare('INSERT INTO tags VALUES (?, ?)')
  const addProp = db.prepare('INSERT INTO props VALUES (?, ?, ?)')

  for (let start = 0; start < files.length; start += BATCH) {
    const batch = files.slice(start, start + BATCH)
    const texts = await Promise.all(
      batch.map((f) => (isNote(f.path) || isBoard(f.path) ? readFile(join(root, f.path), 'utf8').catch(() => null) : ''))
    )
    db.transaction(() => {
      batch.forEach((file, i) => {
        const text = texts[i]
        if (text === null) return // apagado ou em uso: a próxima conferência tenta de novo
        const old = findId.get(file.path) as number | undefined
        if (old !== undefined) removeIds([old])
        const id = addFile.run(file.path, file.size, file.mtime, file.ctime, isNote(file.path) ? JSON.stringify(splitNote(text).items) : '[]').lastInsertRowid
        const note = isNote(file.path) ? parseNote(text) : isBoard(file.path) ? parseCanvasFile(text) : null
        addNote.run(id, baseOf(file.path).replace(/\.md$/i, ''), note?.body ?? '')
        if (!note) return
        for (const link of note.links) addLink.run(id, linkName(link), link)
        for (const tag of note.tags) addTag.run(id, tag)
        for (const [key, value] of note.props) addProp.run(id, key, value)
      })
    })()
    onProgress?.(Math.min(start + BATCH, files.length))
    // Deixa as buscas passarem entre um lote e outro.
    await new Promise((next) => setImmediate(next))
  }
}

function saveFolders(folders: string[]) {
  const known = new Set(db.prepare('SELECT path FROM folders').pluck().all() as string[])
  if (known.size === folders.length && folders.every((path) => known.has(path))) return false
  db.transaction(() => {
    db.exec('DELETE FROM folders')
    const add = db.prepare('INSERT INTO folders VALUES (?)')
    for (const path of folders) add.run(path)
  })()
  return true
}

async function rescan() {
  const start = performance.now()
  const found: Found[] = []
  const folders: string[] = []
  await walk('', found, folders)
  const foldersChanged = saveFolders(folders)
  const known = new Map(
    (db.prepare('SELECT id, path, size, mtime FROM files').all() as (Found & { id: number })[]).map((f) => [f.path, f])
  )
  const changed = found.filter((f) => {
    const old = known.get(f.path)
    return !old || old.size !== f.size || old.mtime !== f.mtime
  })
  const present = new Set(found.map((f) => f.path))
  const removed = [...known.values()].filter((f) => !present.has(f.path)).map((f) => f.id)

  // A árvore já pode ser usada enquanto o texto é indexado.
  if (changed.length || removed.length || foldersChanged) emit({ type: 'files', files: found.map(({ path, size, mtime }) => ({ path, size, mtime })), folders })
  removeIds(removed)
  await indexFiles(changed, (done) => emit({ type: 'progress', done, total: changed.length }))
  emit({
    type: 'ready',
    indexed: changed.length,
    removed: removed.length,
    total: found.length,
    ms: Math.round(performance.now() - start)
  })
}

const hasExactName = async (path: string) =>
  relative(await realpath(root), await realpath(join(root, path)).catch(() => '')) === path.split('/').join(sep)

async function updatePaths(paths: string[]) {
  const find = db.prepare('SELECT id, size, mtime FROM files WHERE path = ?')
  const isFolder = db.prepare('SELECT 1 FROM folders WHERE path = ?').pluck()
  const files: Found[] = []
  const gone: number[] = []
  let listChanged = false
  for (const path of paths) {
    let info = await stat(join(root, path)).catch(() => null)
    const old = find.get(path) as { id: number; size: number; mtime: number } | undefined
    // No Windows, "Nota.md" ainda é encontrada depois de virar "nota.md". Só o nome real conta.
    if (info && !(await hasExactName(path))) info = null
    if (info?.isDirectory()) {
      // Uma pasta conhecida avisa quando algo muda dentro dela. O próprio arquivo também avisa.
      if (isFolder.get(path)) continue
      return rescan()
    }
    if (info) {
      if (old?.size === info.size && old.mtime === info.mtimeMs) continue
      files.push({ path, size: info.size, mtime: info.mtimeMs, ctime: info.birthtimeMs })
      listChanged ||= !old
    } else if (old) {
      gone.push(old.id)
      listChanged = true
    } else if (isFolder.get(path)) {
      return rescan() // uma pasta inteira saiu do lugar
    }
  }
  removeIds(gone)
  await indexFiles(files)
  if (listChanged) emitFiles()
}

/** O app moveu um arquivo ou uma pasta. O conteúdo é o mesmo, então nada precisa ser lido de novo. */
function applyMove(from: string, to: string) {
  const inside = 'path = @from OR substr(path, 1, length(@from) + 1) = @from || \'/\''
  const setPath = "path = @to || substr(path, length(@from) + 1)"
  db.transaction(() => {
    // Sobras de um arquivo que já não existe no destino.
    const stale = db.prepare('SELECT id FROM files WHERE path = ?').pluck().get(to) as number | undefined
    if (stale !== undefined && from.toLowerCase() !== to.toLowerCase()) removeIds([stale])
    db.prepare(`UPDATE files SET ${setPath} WHERE ${inside}`).run({ from, to })
    db.prepare(`UPDATE OR REPLACE folders SET ${setPath} WHERE ${inside}`).run({ from, to })
    const file = db.prepare('SELECT id FROM files WHERE path = ?').pluck().get(to)
    if (file) db.prepare('UPDATE notes SET name = ? WHERE rowid = ?').run(baseOf(to).replace(/\.md$/i, ''), file)
  })()
  emitFiles()
}

function linking(from: string, to: string): Linking {
  const paths = db.prepare('SELECT path FROM files').pluck().all() as string[]
  const names = new Set<string>()
  for (const path of paths) {
    const moved = movedPath(path, from, to)
    if (moved !== path) names.add(linkName(path)).add(linkName(moved))
  }
  const find = db.prepare('SELECT DISTINCT f.path FROM links l JOIN files f ON f.id = l.file WHERE l.target = ?').pluck()
  // Uma base cita pastas nos filtros. São poucas, então todas são conferidas.
  const bases = paths.filter(isBase)
  return { paths, sources: [...new Set([...[...names].flatMap((name) => find.all(name) as string[]), ...bases])] }
}

function search(query: string): SearchResult {
  const start = performance.now()
  const tags: string[] = []
  const words = query.replace(/(^|\s)#([\p{L}\p{N}_/-]+)/gu, (_, space, tag) => {
    tags.push(tag.toLowerCase())
    return space
  })
  const terms = words.match(/[\p{L}\p{N}]+/gu) ?? []
  if (!terms.length && !tags.length) return { hits: [], ms: 0 }
  // #projeto também acha #projeto/casa.
  const tagged = tags.map(() => "f.id IN (SELECT file FROM tags WHERE tag = ? OR substr(tag, 1, length(?) + 1) = ? || '/')").join(' AND ')
  const tagValues = tags.flatMap((tag) => [tag, tag, tag])
  if (!terms.length) {
    const hits = db
      .prepare(`SELECT f.path AS path, '' AS snippet FROM files f WHERE ${tagged} ORDER BY f.mtime DESC LIMIT 50`)
      .all(...tagValues) as SearchResult['hits']
    return { hits, ms: performance.now() - start }
  }
  const match = terms.map((term) => `"${term}"*`).join(' ')
  // O nome da nota pesa mais. O trecho só é montado para as 50 melhores.
  const hits = db
    .prepare(
      `SELECT f.path AS path, snippet(notes, 1, char(1), char(2), '…', 14) AS snippet
       FROM notes JOIN files f ON f.id = notes.rowid
       WHERE notes MATCH ? AND rank MATCH 'bm25(10.0, 1.0)' ${tagged && `AND ${tagged}`} ORDER BY rank LIMIT 50`
    )
    .all(match, ...tagValues) as SearchResult['hits']
  return { hits, ms: performance.now() - start }
}

function backlinks(path: string): string[] {
  const rows = db
    .prepare('SELECT f.path AS path, l.link AS link FROM links l JOIN files f ON f.id = l.file WHERE l.target = ? ORDER BY f.path')
    .all(linkName(path)) as { path: string; link: string }[]
  if (!rows.length) return []
  // Com nomes repetidos, só contam os links que levam a este arquivo.
  resolver ??= new LinkResolver(db.prepare('SELECT path FROM files').pluck().all() as string[])
  const links = resolver
  return [...new Set(rows.filter((row) => links.resolve(row.link) === path).map((row) => row.path))]
}

type Row = { id: number; path: string; size: number; mtime: number; ctime: number; data: string }

function pages(paths?: string[]): PageInfo[] {
  const fields = 'SELECT id, path, size, mtime, ctime, data FROM files'
  const find = db.prepare(`${fields} WHERE path = ?`)
  const rows = (paths ? paths.flatMap((path) => find.all(path)) : db.prepare(fields).all()) as Row[]
  const lists = { tags: new Map<number, string[]>(), links: new Map<number, string[]>() }
  for (const [name, column] of [['tags', 'tag'], ['links', 'link']] as const) {
    const all = paths ? db.prepare(`SELECT file, ${column} AS text FROM ${name} WHERE file = ?`) : null
    const found = (all ? rows.flatMap(({ id }) => all.all(id)) : db.prepare(`SELECT file, ${column} AS text FROM ${name}`).all()) as { file: number; text: string }[]
    for (const { file, text } of found) lists[name].get(file)?.push(text) ?? lists[name].set(file, [text])
  }
  return rows.map(({ id, data, ...file }) => ({ ...file, tags: lists.tags.get(id) ?? [], links: lists.links.get(id) ?? [], props: JSON.parse(data) }))
}

const tags = () => db.prepare('SELECT tag, COUNT(*) AS count FROM tags GROUP BY tag ORDER BY tag').all() as TagCount[]

/** Uma tarefa de indexação por vez. */
function enqueue(task: () => Promise<unknown>) {
  queue = queue.then(task).catch((error) => emit({ type: 'error', message: String(error?.message ?? error) }))
}

process.parentPort.on('message', ({ data }: { data: IndexerRequest }) => {
  if (data.type === 'open') {
    root = data.root
    openDatabase(data.db)
    emitFiles()
    enqueue(rescan)
  } else if (data.type === 'paths') {
    enqueue(() => updatePaths(data.paths))
  } else if (data.type === 'rescan') {
    enqueue(rescan)
  } else if (data.type === 'move') {
    enqueue(async () => applyMove(data.from, data.to))
  } else if (data.type === 'linking' || data.type === 'pages') {
    // Entra na fila, para responder só com o índice em dia.
    enqueue(async () => {
      try {
        send({ id: data.id, result: data.type === 'pages' ? pages(data.paths) : linking(data.from, data.to) })
      } catch (error) {
        send({ id: data.id, error: String(error) })
      }
    })
  } else {
    try {
      send({ id: data.id, result: data.type === 'search' ? search(data.query) : data.type === 'tags' ? tags() : backlinks(data.path) })
    } catch (error) {
      send({ id: data.id, error: String(error) })
    }
  }
})
