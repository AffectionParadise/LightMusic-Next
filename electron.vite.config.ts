import { defineConfig } from 'electron-vite'
import { buildSync } from 'esbuild'
import react from '@vitejs/plugin-react'
import { randomBytes } from 'node:crypto'
import { debugMaps } from './scripts/debug-maps'
import { debugIcons } from './scripts/debug-icons'
import { rendererPortAvailable } from './scripts/debug-port'
const nonce = randomBytes(20).toString('base64')
export default defineConfig({
  main: {
    plugins: [{
      name: 'lightmusic-zod-comment-examples',
      enforce: 'pre',
      transform(code, id) {
        // Zod 4 的两段说明用反引号举例，Rollup 也会把示例当作优化指令。
        // 仅改写独立注释行内的示例，保留实际调用标记、行号和其他构建诊断。
        if (!/\/node_modules\/zod\/v4\/core\/(?:util|regexes)\.js$/.test(id)) return
        const text = code.replace(/^([ \t]*(?:\/\/|\*)[^\r\n]*?)`@__PURE__`/gm, '$1`__PURE__`')
        if (text !== code) return { code: text, map: null }
      }
    }],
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
          exitAssist: 'src/services/workers/exitAssist.ts',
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
    plugins: [{
      name: 'lightmusic-isolated-preloads',
      enforce: 'pre',
      resolveId(id, importer) {
        // 沙箱预加载只支持 Electron 提供的模块。给共用脚本分配入口内的模块标识，避免生成本地 require。
        if (id === './windowHints' && importer && /\/src\/preload\/(index|island)\.ts$/.test(importer))
          return importer.replace(/(index|island)\.ts$/, 'windowHints.ts?entry=$1')
      },
      generateBundle(_, bundle) {
        for (const output of Object.values(bundle)) {
          if (output.type === 'chunk' && output.isEntry &&
              (output.imports.some(file => file in bundle) || output.dynamicImports.length))
            this.error('沙箱预加载入口不能依赖其他产物：' + output.fileName)
        }
      }
    }],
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
      debugIcons(),
      debugMaps(),
      {
        name: 'lightmusic-hot-debug-port',
        apply: 'serve',
        async configureServer() {
          // electron-vite 在开发服务器就绪后才读取此变量并启动 Electron。
          const port = Number(process.env.REMOTE_DEBUGGING_PORT)
          if (process.env.LIGHTMUSIC_PROFILE && Number.isInteger(port) && port > 0 && port < 65536 &&
              !(await rendererPortAvailable(port))) delete process.env.REMOTE_DEBUGGING_PORT
        }
      },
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
