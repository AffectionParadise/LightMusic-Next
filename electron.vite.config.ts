import { defineConfig } from 'electron-vite'
import { buildSync } from 'esbuild'
import react from '@vitejs/plugin-react'
import { randomBytes } from 'node:crypto'
const nonce = randomBytes(20).toString('base64')
export default defineConfig({
  main: {
    define: {
      // 未分发 ws 的两个可选原生扩展。构建时排除探测，避免热更新将缺失模块提升为启动异常。
      'process.env.WS_NO_BUFFER_UTIL': 'true',
      'process.env.WS_NO_UTF_8_VALIDATE': 'true',
      // 随应用编译已有 HTML 解析库的浏览器版，插件工作线程不接触 Node 或宿主 DOM。
      LX_HTML_PARSER: JSON.stringify(buildSync({
        stdin: { contents: "import { load } from 'cheerio/slim'; globalThis.cheerio = { load }", resolveDir: process.cwd() },
        platform: 'browser', bundle: true, minify: true, write: false
      }).outputFiles[0].text)
    },
    build: {
      rollupOptions: {
        external: ['onnxruntime-web', 'koffi', 'kuromoji', 'node-taglib-sharp', 'undici', 'cheerio'],
        input: {
          metadata: 'src/services/workers/metadata.ts',
          json5Worker: 'src/services/workers/json5Worker.ts',
          foliaNative: 'src/services/workers/foliaNative.ts',
          mixWorker: 'src/services/workers/mixWorker.ts',
          chorusWorker: 'src/services/workers/chorusWorker.ts',
          language: 'src/services/workers/language.ts',
          index: 'src/main/index.ts',
          scan: 'src/services/workers/scan.ts'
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
      // 主窗口在渲染入口运行后动态导入 App。
      warmup: { clientFiles: ['./src/index.tsx', './src/App.tsx', './src/ui/Controls.tsx'] },
      watch: { ignored: ['**/LightMusic-Java/**'] }
    }
  }
})
