/** O que o aparelho sabe sobre a última sincronização de cada arquivo. */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'

export interface Row {
  id: string
  /** Onde o arquivo está neste aparelho. */
  path: string
  /** Onde ele estava na última sincronização. */
  remotePath: string
  /** Vazio enquanto o servidor não confirmou a criação. */
  rev: string
  /** Hash e conteúdo da última versão em comum com o servidor. */
  hash: string
  base: Buffer | null
  /** Tamanho e data de alteração (ctime) do arquivo no disco quando ele tinha esse hash. */
  size: number
  ctime: number
  /** Versão enviada que ainda pode não ter sido confirmada. */
  sentHash: string
  sentBase: Buffer | null
}

/** Windows e Android tratam maiúsculas e acentos de formas diferentes. A comparação ignora isso. */
export const keyOf = (path: string) => path.normalize('NFC').toLowerCase()

const COLUMNS = 'id, path, remotePath, rev, hash, base, size, ctime, sentHash, sentBase'
const LIGHT = COLUMNS.replace('base,', 'NULL AS base,').replace('sentBase', 'NULL AS sentBase')

export class SyncState {
  private readonly db: Database.Database
  private readonly statements = new Map<string, Database.Statement>()

  constructor(file: string) {
    mkdirSync(dirname(file), { recursive: true })
    this.db = new Database(file)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('synchronous = NORMAL')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, path TEXT NOT NULL, remotePath TEXT NOT NULL,
        rev TEXT NOT NULL, hash TEXT NOT NULL, base BLOB, size INTEGER NOT NULL, ctime REAL NOT NULL,
        sentHash TEXT NOT NULL, sentBase BLOB
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    // Antes guardava a data de modificação. Com o valor antigo, cada arquivo é lido de novo uma vez.
    if ((this.db.pragma('table_info(files)') as { name: string }[]).some(({ name }) => name === 'mtime')) this.db.exec('ALTER TABLE files RENAME COLUMN mtime TO ctime')
  }

  private prepare(sql: string) {
    let statement = this.statements.get(sql)
    if (!statement) this.statements.set(sql, (statement = this.db.prepare(sql)))
    return statement
  }

  get(key: 'instance' | 'seq') {
    return this.prepare('SELECT value FROM meta WHERE key = ?').pluck().get(key) as string | undefined
  }

  set(key: 'instance' | 'seq', value: string) {
    this.prepare('INSERT INTO meta VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value').run(key, value)
  }

  byId(id: string) {
    return this.prepare(`SELECT ${COLUMNS} FROM files WHERE id = ?`).get(id) as Row | undefined
  }

  byPath(path: string) {
    return this.prepare(`SELECT ${COLUMNS} FROM files WHERE key = ?`).get(keyOf(path)) as Row | undefined
  }

  /** Todos os arquivos, sem o conteúdo. Para gravar um deles, leia de novo com byId. */
  all() {
    return this.prepare(`SELECT ${LIGHT} FROM files`).all() as Row[]
  }

  save(row: Row) {
    this
      .prepare(
        `INSERT INTO files (${COLUMNS}, key) VALUES (@id, @path, @remotePath, @rev, @hash, @base, @size, @ctime, @sentHash, @sentBase, @key)
         ON CONFLICT (id) DO UPDATE SET path = @path, remotePath = @remotePath, rev = @rev, hash = @hash, base = @base,
           size = @size, ctime = @ctime, sentHash = @sentHash, sentBase = @sentBase, key = @key`
      )
      .run({ ...row, key: keyOf(row.path) })
  }

  move(id: string, path: string) {
    this.prepare('UPDATE files SET path = ?, key = ? WHERE id = ?').run(path, keyOf(path), id)
  }

  /** O arquivo foi tocado, mas o conteúdo é o mesmo. */
  touch(id: string, size: number, ctime: number) {
    this.prepare('UPDATE files SET size = ?, ctime = ? WHERE id = ?').run(size, ctime, id)
  }

  remove(id: string) {
    this.prepare('DELETE FROM files WHERE id = ?').run(id)
  }

  transaction(task: () => void) {
    this.db.transaction(task)()
  }

  reset(instance: string) {
    this.transaction(() => {
      this.db.exec('DELETE FROM files; DELETE FROM meta;')
      this.set('instance', instance)
    })
  }

  close() {
    this.db.close()
  }
}
