import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// No desenvolvimento, o Vite injeta scripts que esta regra bloquearia.
const csp =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: cofre:; font-src 'self'; connect-src 'self'"

export default defineConfig({
  main: {
    build: {
      // Vai dentro do código do app, para o instalador não levar mais uma pasta de módulos.
      externalizeDeps: { exclude: ['electron-updater'] },
      rollupOptions: {
        input: { main: resolve('electron/main.ts'), indexer: resolve('electron/indexer.ts'), sync: resolve('electron/sync.ts'), engine: resolve('electron/sync/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].js' }
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: { preload: resolve('electron/preload.ts') },
        // O sandbox do Electron só aceita preload em CommonJS.
        output: { format: 'cjs', entryFileNames: '[name].js' }
      }
    }
  },
  renderer: {
    root: 'src',
    plugins: [
      react(),
      {
        name: 'csp',
        apply: 'build',
        transformIndexHtml: () => [
          { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }
        ]
      }
    ],
    build: { outDir: resolve('out/renderer'), rollupOptions: { input: resolve('src/index.html') } }
  }
})
