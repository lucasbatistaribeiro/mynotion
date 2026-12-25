// Mede o app com o cofre de teste. Uso: npm run medir, ou node scripts/medir.mjs uso (ou canvas, ou reabrir)
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'

const here = dirname(fileURLToPath(import.meta.url))
const tmp = resolve(here, '../.tmp')
const vault = join(tmp, 'cofre-teste')
if (!existsSync(join(vault, '.gerado-pelo-mynotion'))) {
  console.error('Gere o cofre antes: npm run gerar-cofre')
  process.exit(1)
}
const data = join(tmp, 'dados-medicao')
const phases = process.argv[2] ? [process.argv[2]] : ['primeira', 'reabrir', 'reabrir', 'reabrir', 'uso']
if (phases[0] === 'primeira') rmSync(data, { recursive: true, force: true, maxRetries: 5 }) // dados deste script: força a indexação completa
for (const phase of phases) {
  const result = spawnSync(electron, [join(here, 'medir-app.cjs'), phase], {
    stdio: 'inherit',
    timeout: 120_000,
    env: { ...process.env, MYNOTION_COFRE: vault, MYNOTION_DADOS: data, INICIO: String(Date.now()) }
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
