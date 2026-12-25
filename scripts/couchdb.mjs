// Inicia um CouchDB só para os testes, acessível apenas neste computador.
// Espera os arquivos do instalador oficial extraídos em .tmp/couchdb/servidor (veja docs/fase-0.md).
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const base = resolve(dirname(fileURLToPath(import.meta.url)), '../.tmp/couchdb')
const server = join(base, 'servidor')
const slash = (path) => path.replaceAll('\\', '/')

const freePort = () =>
  new Promise((done, fail) => {
    const probe = createServer().once('error', fail)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => done(port))
    })
  })

export async function startCouch() {
  if (!existsSync(join(server, 'releases/start_erl.data'))) {
    throw new Error(`CouchDB não encontrado em ${server}. Veja como preparar em docs/fase-0.md.`)
  }
  const port = await freePort()
  const run = join(base, `execucao-${process.pid}`)
  mkdirSync(join(run, 'dados'), { recursive: true })
  const admin = { user: 'admin', password: randomUUID() }
  const ini = join(run, 'teste.ini')
  writeFileSync(
    ini,
    `[couchdb]
single_node = true
database_dir = ${slash(join(run, 'dados'))}
view_index_dir = ${slash(join(run, 'dados'))}
[chttpd]
port = ${port}
bind_address = 127.0.0.1
require_valid_user = true
[log]
level = warning
[admins]
${admin.user} = ${admin.password}
`
  )
  // Um nome por execução, para duas poderem rodar ao mesmo tempo.
  const args = join(run, 'vm.args')
  writeFileSync(args, readFileSync(join(server, 'etc/vm.args.dist'), 'utf8').replace(/^-name .*$/m, `-name mynotion${process.pid}@127.0.0.1`))
  const [erts] = readFileSync(join(server, 'releases/start_erl.data'), 'utf8').trim().split(/\s+/)
  const bin = join(server, `erts-${erts}`, 'bin')
  const child = spawn(
    join(bin, 'erl.exe'),
    [
      ...['-boot', slash(join(server, 'releases/couchdb'))],
      ...['-args_file', slash(args)],
      ...['-epmd', slash(join(bin, 'epmd.exe'))],
      ...['-config', slash(join(server, 'releases/sys.config'))],
      ...['-couch_ini', slash(join(server, 'etc/default.ini')), slash(ini)]
    ],
    {
      cwd: server,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        ERL_EPMD_ADDRESS: '127.0.0.1',
        BINDIR: bin,
        EMU: 'beam',
        PATH: `${join(server, 'bin')};${process.env.PATH}`,
        COUCHDB_QUERY_SERVER_JAVASCRIPT: './bin/couchjs ./share/server/main.js',
        COUCHDB_FAUXTON_DOCROOT: './share/www'
      }
    }
  )
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (log = (log + data).slice(-5000)))

  const url = `http://127.0.0.1:${port}`
  const request = async (method, path, body, auth = admin) => {
    const response = await fetch(url + path, {
      method,
      body: body && JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        authorization: `Basic ${Buffer.from(`${auth.user}:${auth.password}`).toString('base64')}`
      }
    })
    const json = await response.json()
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(json)}`)
    return json
  }
  const stop = () => {
    // Só os processos iniciados aqui.
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
    rmSync(run, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
  try {
    const end = Date.now() + 30_000
    for (;;) {
      if (child.exitCode !== null) throw new Error(`O CouchDB parou ao iniciar:\n${log}`)
      if (await request('GET', '/_users').then(() => true, () => false)) break
      if (Date.now() > end) throw new Error(`O CouchDB não respondeu:\n${log}`)
      await new Promise((done) => setTimeout(done, 100))
    }
    // Como na VPS: o app usa um usuário que não é administrador.
    const app = { user: 'mynotion-app', password: randomUUID() }
    await request('PUT', `/_users/org.couchdb.user:${app.user}`, { name: app.user, password: app.password, roles: [], type: 'user' })
    const createVault = async () => {
      const name = `vault_${randomUUID()}`
      await request('PUT', `/${name}`)
      await request('PUT', `/${name}/_security`, { admins: { names: [], roles: [] }, members: { names: [app.user], roles: [] } })
      return name
    }
    return { url, admin, app, request, createVault, stop, pid: child.pid }
  } catch (error) {
    stop()
    throw error
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const couch = await startCouch()
  console.log(`CouchDB em ${couch.url}`, await couch.request('GET', '/'))
  console.log('Cofre de teste:', await couch.createVault())
  couch.stop()
}
