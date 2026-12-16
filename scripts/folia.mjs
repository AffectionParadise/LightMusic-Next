import { build } from 'vite'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  realpathSync,
  statSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const vendor = join(root, 'third-party/folia')
const entry = join(root, 'src/folia')
const archive = join(vendor, 'folia-v0.8.2.tar.gz')

// Compile only the visualizers, using the same React and Vite already installed
// for the player. No upstream Electron entry, server, PWA or online services.
async function compile(work, outDir) {
  execFileSync(
    'tar',
    [
      '-xzf',
      archive,
      '-C',
      work,
      '--strip-components',
      '1',
      'folia-v0.8.2/src',
      'folia-v0.8.2/packages/folium-source-kit',
      'folia-v0.8.2/dev/icuFolia'
    ],
    { windowsHide: true }
  )
  const src = join(work, 'src')
  const { default: visualizers } = await import('../third-party/folia/build-renderer.mjs')
  const { icuFoliaDataPlugin } = await import(
    pathToFileURL(join(work, 'dev/icuFolia/icuFoliaDataPlugin.mjs')).href
  )
  const { default: tailwind } = await import('@tailwindcss/postcss')
  await build({
    configFile: false,
    root: entry,
    base: './',
    publicDir: false,
    worker: { format: 'es' },
    logLevel: 'error',
    resolve: {
      alias: { '@': src, '@folia/folium-source-kit': join(work, 'packages/folium-source-kit/src/index.ts') }
    },
    esbuild: { jsx: 'automatic' },
    build: {
      outDir,
      target: 'chrome140',
      reportCompressedSize: false,
      rollupOptions: {
        output: {
          // The upstream dynamic icon registry would emit ~1,800 tiny files.
          // Keep the icon factory with the icons. Importing it from the entry
          // creates a cycle before createLucideIcon has been initialized.
          onlyExplicitManualChunks: false,
          manualChunks(id) {
            if (id.includes('/lucide-react/')) return 'icons'
          }
        }
      }
    },
    css: { postcss: { plugins: [tailwind({ base: src })] } },
    plugins: [
      visualizers(),
      icuFoliaDataPlugin(),
      {
        name: 'lightmusic-folia-offline',
        enforce: 'pre',
        resolveId(id) {
          if (id === 'virtual:folia-locale-zh-TW') return join(src, 'i18n/locales/zh-CN.ts')
        },
        transform(code, id) {
          if (id.endsWith('/src/index.css') || /visualizer-(kinetic|prompt)\/.+\.mjs$/.test(id)) {
            // These stages embed their own @font-face declarations in srcdoc.
            code = code.replace(
              /url\(['"]?(?:https:\/\/cdn\.jsdmirror\.cn\/npm\/@fontsource\/|\$\{SERIF_CDN\})[^)]+\)\s*format\([^)]+\)/g,
              'local(SimSun),local(Songti SC),local(Noto Serif CJK SC)'
            )
            if (!id.endsWith('.css')) return code
            return code.replace(
              '@import "tailwindcss";',
              '@import "tailwindcss" source(none);\n@source "./components/visualizer";\n@source "./mods/folium";'
            )
          }
        }
      }
    ]
  })
}

// Never mutate a running snapshot or a partially built shared cache.
export async function buildFolia(output) {
  const hash = createHash('sha256')
  function include(path) {
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path).sort()) include(join(path, name))
    } else hash.update(path.slice(root.length)).update(readFileSync(path))
  }
  for (const path of [
    entry,
    join(root, 'src/shared/fonts.css'),
    archive,
    join(vendor, 'mods'),
    join(vendor, 'build-renderer.mjs'),
    join(vendor, 'visualizers.mjs'),
    join(root, 'package-lock.json'),
    fileURLToPath(import.meta.url)
  ])
    include(path)
  const cache = join(root, '.scratch/folia-build')
  const ready = join(cache, hash.digest('hex').slice(0, 20))
  if (!existsSync(ready)) {
    console.log('正在从本地源码编译 Folia 动效…')
    mkdirSync(cache, { recursive: true })
    const work = mkdtempSync(join(realpathSync(cache), 'build-'))
    try {
      const dist = join(work, 'dist')
      await compile(work, dist)
      try {
        renameSync(dist, ready)
      } catch (error) {
        if (!existsSync(ready)) throw error
      }
    } finally {
      if (realpathSync(work) === work) rmSync(work, { recursive: true, force: true, maxRetries: 3 })
    }
  }
  // Publish the entry last. Only prune stale generated chunks in our output.
  const assets = join(output, 'assets')
  const index = join(output, 'index.html')
  cpSync(ready, output, { recursive: true, filter: (file) => file !== join(ready, 'index.html') })
  cpSync(join(ready, 'index.html'), index)
  for (const name of readdirSync(assets)) {
    if (
      /^[\w.-]+-[\w-]{8}\.(?:js|css|woff2?|png|svg)$/.test(name) &&
      !existsSync(join(ready, 'assets', name))
    )
      rmSync(join(assets, name))
  }
}
if (import.meta.main) await buildFolia(resolve('out/folia'))
