/** Processo separado: lê o cofre e mantém o índice SQLite sem travar a interface. */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { parseNote } from './parse-note'
import type { FileEntry, SearchResult, VaultEvent } from '../src/platform/types'

export type IndexerRequest =
  | { type: 'open'; root: string; db: string }
  | { type: 'paths'; paths: string[] }
  | { type: 'rescan' }
  | { type: 'search'; id: number; query: string }
  | { type: 'backlinks'; id: number; path: string }

export type IndexerMessage = { event: VaultEvent } | { id: number; result?: unknown; error?: string }

interface Found {
  path: string
  size: number
  mtime: number
}

const SCHEMA_VERSION = 1
const BATCH = 200

let root = ''
let db: Database.Database
let queue: Promise<unknown> = Promise.resolve()

const send = (message: IndexerMessage) => process.parentPort.postMessage(message)
const emit = (event: VaultEvent) => send({ event })
const isNote = (path: string) => /\.md$/i.test(path)
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const linkName = (path: string) => baseName(path).replace(/\.md$/i, '').toLowerCase()

function openDatabase(file: string) {
  db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = NORMAL')
  if (db.pragma('user_version', { simple: true }) !== SCHEMA_VERSION) {
    db.exec(`
      DROP TABLE IF EXISTS files; DROP TABLE IF EXISTS notes;
      DROP TABLE IF EXISTS links; DROP TABLE IF EXISTS tags; DROP TABLE IF EXISTS props;
      CREATE TABLE files (id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, size INTEGER, mtime REAL);
      CREATE VIRTUAL TABLE notes USING fts5(name, body, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
      CREATE TABLE links (file INTEGER NOT NULL, target TEXT NOT NULL);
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

const emitFiles = () =>
  emit({ type: 'files', files: db.prepare('SELECT path, size FROM files').all() as FileEntry[] })

async function walk(folder: string, found: Found[]) {
  const entries = await readdir(join(root, folder), { withFileTypes: true })
  await Promise.all(
    entries.map(async (entry) => {
      if (entry.name.startsWith('.')) return
      const path = folder ? `${folder}/${entry.name}` : entry.name
      if (entry.isDirectory()) return walk(path, found)
      if (!entry.isFile()) return
      const info = await stat(join(root, path)).catch(() => null)
      if (info) found.push({ path, size: info.size, mtime: info.mtimeMs })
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
  const addFile = db.prepare('INSERT INTO files (path, size, mtime) VALUES (?, ?, ?)')
  const addNote = db.prepare('INSERT INTO notes (rowid, name, body) VALUES (?, ?, ?)')
  const addLink = db.prepare('INSERT INTO links VALUES (?, ?)')
  const addTag = db.prepare('INSERT INTO tags VALUES (?, ?)')
  const addProp = db.prepare('INSERT INTO props VALUES (?, ?, ?)')

  for (let start = 0; start < files.length; start += BATCH) {
    const batch = files.slice(start, start + BATCH)
    const texts = await Promise.all(
      batch.map((f) => (isNote(f.path) ? readFile(join(root, f.path), 'utf8').catch(() => null) : ''))
    )
    db.transaction(() => {
      batch.forEach((file, i) => {
        const text = texts[i]
        if (text === null) return // apagado ou em uso: a próxima conferência tenta de novo
        const old = findId.get(file.path) as number | undefined
        if (old !== undefined) removeIds([old])
        const id = addFile.run(file.path, file.size, file.mtime).lastInsertRowid
        const note = isNote(file.path) ? parseNote(text) : null
        addNote.run(id, baseName(file.path).replace(/\.md$/i, ''), note?.body ?? '')
        if (!note) return
        for (const link of note.links) addLink.run(id, linkName(link))
        for (const tag of note.tags) addTag.run(id, tag)
        for (const [key, value] of note.props) addProp.run(id, key, value)
      })
    })()
    onProgress?.(Math.min(start + BATCH, files.length))
    // Deixa as buscas passarem entre um lote e outro.
    await new Promise((next) => setImmediate(next))
  }
}

async function rescan() {
  const start = performance.now()
  const found: Found[] = []
  await walk('', found)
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
  if (changed.length || removed.length) emit({ type: 'files', files: found.map(({ path, size }) => ({ path, size })) })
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

async function updatePaths(paths: string[]) {
  const findId = db.prepare('SELECT id FROM files WHERE path = ?').pluck()
  const files: Found[] = []
  const gone: number[] = []
  let listChanged = false
  for (const path of paths) {
    const info = await stat(join(root, path)).catch(() => null)
    const id = findId.get(path) as number | undefined
    if (info?.isDirectory()) return rescan()
    if (info) {
      files.push({ path, size: info.size, mtime: info.mtimeMs })
      listChanged ||= id === undefined
    } else if (id !== undefined) {
      gone.push(id)
      listChanged = true
    } else if (db.prepare("SELECT 1 FROM files WHERE substr(path, 1, ?) = ? LIMIT 1").get(path.length + 1, `${path}/`)) {
      return rescan() // uma pasta inteira saiu do lugar
    }
  }
  removeIds(gone)
  await indexFiles(files)
  if (listChanged) emitFiles()
}

function search(query: string): SearchResult {
  const start = performance.now()
  const terms = query.match(/[\p{L}\p{N}]+/gu) ?? []
  if (!terms.length) return { hits: [], ms: 0 }
  const match = terms.map((term) => `"${term}"*`).join(' ')
  // O nome da nota pesa mais. O trecho só é montado para as 50 melhores.
  const hits = db
    .prepare(
      `SELECT f.path AS path, snippet(notes, 1, char(1), char(2), '…', 14) AS snippet
       FROM notes JOIN files f ON f.id = notes.rowid
       WHERE notes MATCH ? AND rank MATCH 'bm25(10.0, 1.0)' ORDER BY rank LIMIT 50`
    )
    .all(match) as SearchResult['hits']
  return { hits, ms: performance.now() - start }
}

const backlinks = (path: string) =>
  db
    .prepare('SELECT DISTINCT f.path FROM links l JOIN files f ON f.id = l.file WHERE l.target = ? ORDER BY f.path')
    .pluck()
    .all(linkName(path))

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
  } else {
    try {
      send({ id: data.id, result: data.type === 'search' ? search(data.query) : backlinks(data.path) })
    } catch (error) {
      send({ id: data.id, error: String(error) })
    }
  }
})
