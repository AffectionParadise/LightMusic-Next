import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { randomBytes } from 'node:crypto'
const nonce = randomBytes(20).toString('base64')
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        external: ['onnxruntime-web', 'koffi', 'kuromoji', 'node-taglib-sharp', 'undici', 'cheerio'],
        input: {
          metadata: 'src/services/metadata.ts',
          json5Worker: 'src/services/json5Worker.ts',
          foliaNative: 'src/services/foliaNative.ts',
          mixWorker: 'src/services/mixWorker.ts',
          chorusWorker: 'src/services/chorusWorker.ts',
          language: 'src/services/language.ts',
          index: 'src/main/index.ts',
          scan: 'src/services/scan.ts'
        }
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: 'src/preload/index.ts',
          wallpaper: 'src/preload/wallpaper.ts',
          island: 'src/preload/island.ts',
          meTransport: 'src/preload/meTransport.ts'
        },
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    worker: {format:'es'},
    plugins: [
      react(),
      {
        name: 'lightmusic-dev-csp',
        apply: 'serve',
        transformIndexHtml(html) {
          return html
            .replace("script-src 'self'", "script-src 'self' 'nonce-" + nonce + "'")
            .replace(/<script type="module">/g, '<script nonce="' + nonce + '" type="module">')
        }
      }
    ],
    server: {
      // The main window dynamically imports App after the renderer entry runs.
      warmup: { clientFiles: ['./src/index.tsx', './src/App.tsx', './src/ui/Controls.tsx'] },
      watch: { ignored: ['**/LightMusic-Java/**'] }
    }
  }
})
