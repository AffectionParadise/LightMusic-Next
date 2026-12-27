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
import { join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { adaptVisualizerStartup } from '../src/folia/visualizerStartup.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const vendor = join(root, 'third-party/folia')
const entry = join(root, 'src/folia')
const archive = join(vendor, 'folia-v0.8.6.tar.gz')
const upstream = 'folia-major-770fe5c925249bd1ae43b91cf067cfd819c777ed'

// Compile only the visualizers, using the same React and Vite already installed
// for the player. No upstream Electron entry, server, PWA or online services.
async function compile(work, outDir) {
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex')
  if (digest !== '0947e49660ef15a75068cc2b452c0cebe29ce5222ab66a5711c965876348e5b0')
    throw Error('Folia v0.8.6 archive checksum mismatch')
  execFileSync(
    'tar',
    [
      '-xzf',
      archive,
      '-C',
      work,
      '--strip-components',
      '1',
      upstream + '/src',
      upstream + '/packages/folium-source-kit',
      upstream + '/dev/icuFolia'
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
      { name: 'lightmusic-visualizer-startup', enforce: 'pre', transform: adaptVisualizerStartup },
      visualizers(),
      icuFoliaDataPlugin(),
      {
        name: 'lightmusic-embedded-clock',
        // Run after the offline plugin has inlined each bundled stage.
        transform(code, id) {
          const path = id.replaceAll('\\', '/')
          if (
            !/\/mods\/(lizi\/shared\/bridge|(lizi\/lizi-[^/]+|community\/visualizer-(prompt|kinetic))\/client)\.mjs$/.test(path) ||
            code.includes('import { registerLiziStage }')
          )
            return
          const adapter = JSON.stringify(join(entry, 'embeddedFrames.js').replaceAll('\\', '/'))
          const patched = code.replace(/frame\.srcdoc = ([\s\S]*?);(?=\r?\n)/, 'mountEmbedded(frame, $1);')
          if (patched === code) throw Error('Folia frame mount changed: ' + path)
          return 'import { mountEmbedded } from ' + adapter + '\n' + patched
        }
      },
      {
        name: 'lightmusic-folia-offline',
        enforce: 'pre',
        resolveId(id) {
          if (id === 'virtual:folia-locale-zh-TW') return join(src, 'i18n/locales/zh-CN.ts')
        },
        transform(code, id) {
          // Community entries are resolved as native paths on Windows.
          id = id.replaceAll('\\', '/')
          // Report the style committed inside the lazy boundary. The harmony layer
          // outside it can mount long before the main renderer has loaded.
          if (id.endsWith('/visualizer/VisualizerRenderer.tsx')) {
            const anchor = '<React.Suspense fallback={null}>'
            if (code.split(anchor).length !== 2) throw Error('Folia style boundary changed')
            return code.replace(anchor, anchor + '{props.stageMarker?.(shownMode)}')
          }
          if (id.endsWith('/services/db.ts')) {
            // The sandbox needs the picture cache only. Avoid pulling in the
            // upstream library, metadata parser workers and account sessions.
            const start = code.indexOf('export const saveToCache =')
            const end = code.indexOf('export const getCacheEntriesByPrefix =')
            if (start < 0 || end < start) throw Error('Folia picture cache changed')
            return "import { putCacheEntry, readCacheEntry, removeCacheEntry } from './repositories/cacheRepository';\n" +
              code.slice(start, end) + 'export { removeCacheEntry as removeFromCache };'
          }
          if (id.endsWith('/services/fontStrokes/index.ts')) {
            return 'export * from ' + JSON.stringify(join(entry, 'stageInk.js').replaceAll('\\', '/'))
          }
          if (id.endsWith('/nebbia/NebbiaSettingsPanel.tsx')) {
            // Keep the session-only model action beside the writing controls, outside the saved tuning.
            const props = 'VisualizerSettingsPanelProps<NebbiaTuning>> = ({'
            const group = '<Group def={WRITING_GROUP}>'
            if (!code.includes(props) || !code.includes(group)) throw Error('Folia Nebbia writing panel changed')
            return code.replace(props, props + ' settings,').replace(group, group + '{settings.strokeControl}')
          }
          if (id.endsWith('/nebbia/nebbiaGl.ts')) {
            const retire = JSON.stringify(join(entry, 'retireStage.ts').replaceAll('\\', '/'))
            const release = "this.gl.getExtension('WEBGL_lose_context')?.loseContext();"
            const destroy = '    destroy() {'
            if (!code.includes(destroy) || !code.includes(release)) throw Error('Nebbia GL disposal changed')
            return 'import { retireStage } from ' + retire + ';\n' + code.replace(destroy, `
    releaseWhenReady() {
        try {
            if (!this.build.poll()) return false;
        } catch {
            // A failed program cannot be used either.
        }
        ${release}
        return true;
    }

    destroy() {
        if (this.gl.isContextLost()) return;
        if (!this.linked && this.gl.getExtension('KHR_parallel_shader_compile')) {
            retireStage(this);
            return;
        }`)
          }
          if (id.endsWith('/three/examples/jsm/controls/OrbitControls.js')) {
            // Machi unmounts the canvas before disposing its controls. At
            // that point getRootNode() returns the detached subtree.
            const down = "document.addEventListener( 'keydown', this._interceptControlDown"
            const off = "document.removeEventListener( 'keydown', this._interceptControlDown, { capture: true } );"
            if (!code.includes(down) || !code.includes(off)) throw Error('OrbitControls keyboard hooks changed')
            return code.replace(down, 'this._foliaKeyRoot = document; ' + down).replace(off, [
              "this._foliaKeyRoot?.removeEventListener( 'keydown', this._interceptControlDown, true );",
              "this._foliaKeyRoot?.removeEventListener( 'keyup', this._interceptControlUp, true );",
              'this._foliaKeyRoot = null;',
              'this._controlActive = false;'
            ].join('\n'))
          }
          if (id.endsWith('/nebbia/nebbiaGlyphs.ts') || id.endsWith('/nebbia/createNebbiaRuntime.ts')) {
            const module = JSON.stringify(join(entry, 'handwriting.ts').replaceAll('\\', '/'))
            if (id.endsWith('/nebbiaGlyphs.ts')) {
              // Only the built-in Lucide geometry is independent of the song,
              // theme font and random warping. Do not cache unresolved icons.
              const marker = 'const iconPolys = (name: string): Pt[][] | null => {'
              const result = 'return polys.length ? polys : null;'
              if (!code.includes(marker) || !code.includes(result)) throw Error('Nebbia icon sampling changed')
              return 'import { ink } from ' + module + ';\n' + code
                .replace(marker, `
const iconPaths = new Map<string, Pt[][]>();
${marker}
    const cached = iconPaths.get(name);
    if (cached) return cached;`)
                .replace(result, `
    if (!polys.length) return null;
    if (iconPaths.size >= 128) iconPaths.delete(iconPaths.keys().next().value!);
    iconPaths.set(name, polys);
    return polys;`)
                .replace('polys = skeletonPolys(ch,', 'polys = ink(ch, this.fontFamily, this.fontWeight) ?? skeletonPolys(ch,')
            }
            // Register built-in fonts as well. Nebbia now updates individual lines,
            // leaving strokes already in motion undisturbed when outlines arrive.
            const key = 'theme.fontFamily?.trim() ? fontStrokesKeyOf(theme, resolveThemeFontWeight(theme, NEBBIA_FONT_WEIGHT)) : null'
            if (!code.includes(key)) throw Error('Nebbia glyph subscription changed')
            return code.replace(key, 'fontStrokesKeyOf(theme, resolveThemeFontWeight(theme, NEBBIA_FONT_WEIGHT))')
          }
          // Only the host supplies analysis. The upstream stores must not schedule
          // separation or read other songs from this offline export context.
          if (/\/services\/analysis\/(drumHits|vocalEnvelope)\.ts$/.test(id)) {
            const adapter = JSON.stringify(join(entry, 'analysisSnapshot.ts').replaceAll('\\', '/'))
            const name = id.endsWith('drumHits.ts') ? 'getDrumHits' : 'getVocalEnvelope'
            const line = new RegExp('export const ' + name + ' = [^\\n]+')
            if (!line.test(code)) throw Error('Folia analysis adapter changed: ' + name)
            return code.replace(line, 'import { ' + name + ' } from ' + adapter + '; export { ' + name + ' };')
          }
          // The inspector lives in a separate document. Delegate the kit's
          // wrapper to its own instance of the shared window hint layer.
          if (id.endsWith('/settings/kit/Tooltip.tsx')) {
            const adapter = join(entry, 'Tooltip.jsx').replaceAll('\\', '/')
            return 'export { default, Tooltip } from ' + JSON.stringify(adapter)
          }
          // Keep document names and action descriptions separate. Only
          // rewrite native attributes in the pinned upstream components.
          if (id.endsWith('/monet/VisualizerMonet.tsx'))
            return code.replace("title={t('ui.reset')}", "aria-label={t('ui.reset')}")
          if (id.endsWith('/tempera/TemperaImagePlacementEditor.tsx'))
            return code.replace('title={label}', 'data-tip={label}')
          if (id.endsWith('/tempera/TemperaImageLayerDialog.tsx'))
            return code.replace('title={writeLocked', 'data-tip={writeLocked')
          if (id.endsWith('/backgrounds/url/UrlBackgroundLayer.tsx'))
            return code.replace('title={selectedItem.note', 'aria-label={selectedItem.note')
          if (id.endsWith('/params/FoliumSecretField.tsx'))
            return code.replace('title={description ?', 'data-tip={description ?')
          if (/\/visualizer-(kinetic|prompt)\/client\.mjs$/.test(id)) {
            code = code
              .replace(/frame\.title = ('[^']+');/g, "frame.setAttribute('aria-label', $1);")
              .replace(/\b(chip|exportBtn)\.title =/g, '$1.dataset.tip =')
          }
          if (id.endsWith('/lizi-001-particles/stage.mjs')) {
            // This non-interactive srcdoc contains its own embedded HTML.
            // Keep its accessible name without Chromium's native callout.
            return code.replace(/\btitle=(?=\\?"调参面板（F5）)/, 'aria-label=')
          }
          if (id.endsWith('/lizi-542-thunderhead/stage.mjs'))
            return code.replace("n.title = '歌词同步未连接';", "n.setAttribute('aria-label', '歌词同步未连接');")
          // Reuse LightMusic's controls only in the offline inspector. Keep
          // upstream schemas, marks, conditional fields and coupled values.
          const controls = JSON.stringify(join(entry, 'InspectorControls.jsx').replaceAll('\\', '/'))
          if (id.endsWith('/settings/kit/Reveal.tsx')) {
            const adapter = join(entry, 'InspectorDisclosure.jsx').replaceAll('\\', '/')
            return 'export { default, Reveal, Unfold } from ' + JSON.stringify(adapter)
          }
          if (id.endsWith('/settings/kit/PictureGrid.tsx')) {
            // A shared layoutId flies across unrelated pictures on a row
            // change. Keep each ring attached to its tile, even while scrolling.
            const panel = code
              .replace(/\{state\.chosen && \(\s*\/\/[^\n]+\s*<motion\.span\s+layoutId=\{markId\}[\s\S]*?\/>\s*\)\}/,
                '<span aria-hidden="true" className="lm-picture-ring" />')
              .replaceAll('motion.div', 'div')
              .replace(/\s+layoutScroll\s+role=/, ' role=')
            if (!panel.includes('lm-picture-ring')) throw Error('Missing Folia picture selection')
            return panel
          }
          // These two panels conditionally return raw rows outside the kit's
          // Reveal. Keep the exact upstream bindings inside our shared transitions.
          const disclosure = JSON.stringify(join(root, 'src/renderer/src/ui/Disclosure.tsx').replaceAll('\\', '/'))
          if (id.endsWith('/machi/MachiSettingsPanel.tsx')) {
            const panel = code
              .replace(/\{custom && tuning\.scene === 'auto' && \(([\s\S]*?)\)\}\s*\{custom && MACHI_VIEW_SLIDERS/,
                '<Expand>{custom && tuning.scene === \'auto\' && ($1)}</Expand>\n<Expand>{custom && MACHI_VIEW_SLIDERS')
              .replace(/\)\)\}(\s*<ToggleRow\s+label=\{t\('options.machiCameraMotion'\))/, '))}</Expand>$1')
              .replace(/\{tuning\.focus === 'manual' && \([\s\S]*?\)\}\s*(?=<\/Group>)/, '<Expand>$&</Expand>')
            if (panel.split('</Expand>').length !== 4) throw Error('Missing Machi row group')
            return 'import { Reveal as Expand } from ' + disclosure + '\n' + panel
          }
          if (id.endsWith('/pendolo/PendoloSettingsPanel.tsx')) {
            const panel = code.replace(/\{hubView \? \([\s\S]*?<\/>\s*\)\}/,
              '<ActionSwitch selected={hubView}>$&</ActionSwitch>')
            if (panel === code) throw Error('Missing Pendolo view controls')
            return 'import { ActionSwitch } from ' + disclosure + '\n' + panel
          }
          const kitControl = id.match(/\/settings\/kit\/(Toggle|Segmented|ColorField)\.tsx$/)?.[1]
          if (kitControl) return 'export { ' + kitControl + ', ' + kitControl + ' as default } from ' + controls
          if (id.endsWith('/settings/kit/Select.tsx') || id.endsWith('/params/FoliumSelectField.tsx')) {
            const panel = code.replace(/import \{ CustomSelect \} from '[^']+'/, 'import { CustomSelect } from ' + controls)
            if (panel === code) throw Error('Missing Folia select ' + id)
            return panel
          }
          if (id.endsWith('/settings/kit/Slider.tsx') || id.endsWith('/params/FoliumParamFields.tsx')) {
            const kit = id.endsWith('/Slider.tsx')
            const slot = "{Number.isFinite(numericValue) ? formatFoliumParamNumber(numericValue) : '—'}"
            const field = kit
              ? '<Numeric aria={aria} label={text} display={text} format={format} min={min} max={max} step={step} value={shown} disabled={disabled} change={onChange}/>'
              : `<Numeric label={label} display=${slot} min={param.min??0} max={param.max??100} step={resolveFoliumParamStep(param)} value={numericValue} disabled={disabled} change={n=>onChange(param,n)}/>`
            const panel = kit
              ? code.replace(/(>\s*)\{text\}(\s*<\/output>)/g, '$1' + field + '$2')
                  .replace(/<input\s+ref=\{inputRef\}\s+type="range"[\s\S]*?\/>/,
                    '<InspectorRange aria={aria} inputRef={inputRef} className={stacked ? "lm-slider w-full" : "lm-slider w-[200px]"} value={shown} min={min} max={max} step={step} disabled={disabled} format={format} change={onChange} snapDrag={stops ? (n,width)=>landOnMark(n,stops.map(m=>m.value),(max-min)*MARK_REACH/width) : undefined}/>')
              : code
                  .replace(slot, field)
                  .replace(
                    "const Row = param.type === 'select'",
                    "const Row = param.type === 'number' || param.type === 'select'"
                  )
                  // Row resolves to a native label or div in the community panel.
                  .replace('title={title}', 'data-tip={title}')
                  .replace(/<input\s+type="range"[\s\S]*?\/>/,
                    '<InspectorRange label={label} className="lm-param-track" value={Number.isFinite(numericValue) ? numericValue : (param.min??0)} min={param.min??0} max={param.max??100} step={resolveFoliumParamStep(param)} disabled={disabled} change={n=>onChange(param,n)}/>')
                  .replace(
                    /<button\s+type="button"\s+disabled=\{disabled\}\s+onClick=\{\(\) => onChange\(param, !value\)\}[\s\S]*?<\/button>/,
                    '<Toggle label={label} checked={!!value} disabled={disabled} onChange={next => onChange(param, next)} />'
                  )
            if (!panel.includes(field) || !panel.includes('<InspectorRange ') ||
                (!kit && !panel.includes('<Toggle label={label}'))) throw Error('Missing Folia field ' + id)
            const numeric = join(entry, 'Numeric.jsx').replaceAll('\\', '/')
            return 'import {Numeric} from ' + JSON.stringify(numeric) + '\n' +
              'import {InspectorRange, Toggle} from ' + controls + '\n' + panel
          }
          if (id.endsWith('/src/index.css') || /visualizer-(kinetic|prompt)\/.+\.mjs$/.test(id)) {
            // These stages embed their own @font-face declarations in srcdoc.
            code = code.replace(
              /url\(['"]?(?:https:\/\/cdn\.jsdmirror\.cn\/npm\/@fontsource\/|\$\{SERIF_CDN\})[^)]+\)\s*format\([^)]+\)/g,
              'local(SimSun),local(Songti SC),local(Noto Serif CJK SC)'
            )
            if (!id.endsWith('.css')) return code
            return code.replace(
              '@import "tailwindcss";',
              '@import "tailwindcss" source(none);\n@source "./components/visualizer";\n@source "./mods/folium";\n@source "./components/modal/settings/kit";\n@source "./mods/params";'
            )
          }
        }
      }
    ]
  })
}

// Never mutate a running snapshot or a partially built shared cache.
export function foliaCachePath() {
  const hash = createHash('sha256')
  function include(path) {
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path).sort()) include(join(path, name))
    } else hash.update(path.slice(root.length)).update(readFileSync(path))
  }
  for (const path of [
    entry,
    join(root, 'src/core/componentMotion.ts'),
    join(root, 'src/renderer/src/ui/ExactValue.tsx'),
    join(root, 'src/renderer/src/ui/Disclosure.tsx'),
    join(root, 'src/renderer/src/ui/disclosure.css'),
    join(root, 'src/renderer/src/ui/Segments.tsx'),
    join(root, 'src/renderer/src/ui/segments.css'),
    join(root, 'src/renderer/src/ui/rangeStyle.ts'),
    join(root, 'src/renderer/src/ui/RangeField.tsx'),
    join(root, 'src/renderer/src/ui/colorPicker.css'),
    join(root, 'src/renderer/src/ui/forms.css'),
    join(root, 'src/renderer/src/ui/pickerHighlight.ts'),
    join(root, 'src/renderer/src/lib/Interactions.ts'),
    join(root, 'resources/icon/form/down.svg'),
    join(root, 'src/shared/hintRegions.ts'),
    join(root, 'src/shared/foliaPresentation.ts'),
    join(root, 'src/shared/catalog.json'),
    join(root, 'src/renderer/src/ui/Tooltip.tsx'),
    join(root, 'src/renderer/src/ui/ValidatedForm.tsx'),
    join(root, 'src/renderer/src/ui/tooltip.css'),
    join(root, 'src/renderer/src/ui/precision.css'),
    join(root, 'src/renderer/src/ui/textFields.css'),
    join(root, 'src/renderer/src/ui/focus.css'),
    join(root, 'src/shared/fonts.css'),
    join(root, 'src/shared/fonts.ts'),
    join(root, 'src/shared/registerFont.ts'),
    archive,
    join(vendor, 'mods'),
    join(vendor, 'build-renderer.mjs'),
    join(vendor, 'inventory.mjs'),
    join(vendor, 'lizi-adapter.mjs'),
    join(root, 'LICENSE'),
    join(vendor, 'visualizers.mjs'),
    join(root, 'package-lock.json'),
    fileURLToPath(import.meta.url)
  ])
    include(path)
  const cache = join(root, '.scratch/cache/folia')
  return join(cache, hash.digest('hex').slice(0, 20))
}

export async function buildFolia(output) {
  const cache = join(root, '.scratch/cache/folia')
  const ready = foliaCachePath()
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
  // The source archive uses the inventory too. Mirror the generated notices
  // when switching to a smaller inventory in an existing output directory.
  const notices = join('licenses', 'folium')
  for (const item of readdirSync(join(output, notices), { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue
    const file = join(item.parentPath, item.name)
    if (!existsSync(join(ready, relative(output, file)))) rmSync(file)
  }
  cpSync(join(ready, 'index.html'), index)
  for (const name of readdirSync(assets)) {
    if (
      /^[\w.-]+-[\w-]{8}\.(?:js|css|woff2?|png|svg|fpx)$/.test(name) &&
      !existsSync(join(ready, 'assets', name))
    )
      rmSync(join(assets, name))
  }
}
if (import.meta.main) await buildFolia(resolve('out/folia'))
