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
const archive = join(vendor, 'folia-v0.8.4.tar.gz')
const upstream = 'folia-major-72aba91dc2cb727eead2769a7adc7b8bb4021517'

// Compile only the visualizers, using the same React and Vite already installed
// for the player. No upstream Electron entry, server, PWA or online services.
async function compile(work, outDir) {
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex')
  if (digest !== '31e0837a6bede1436548a5d048279a4e393274ff9c77f2c6cb978ce86dc225c4')
    throw Error('Folia v0.8.4 archive checksum mismatch')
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
      visualizers(),
      icuFoliaDataPlugin(),
      {
        name: 'lightmusic-embedded-clock',
        // Run after the offline plugin has inlined each bundled stage.
        transform(code, id) {
          const path = id.replaceAll('\\', '/')
          if (!/\/mods\/(lizi\/lizi-[^/]+|community\/visualizer-(prompt|kinetic))\/client\.mjs$/.test(path))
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
          if (id.endsWith('/nebbia/nebbiaGlyphs.ts')) {
            // Only the built-in Lucide geometry is independent of the song,
            // theme font and random warping. Do not cache unresolved icons.
            const marker = 'const iconPolys = (name: string): Pt[][] | null => {'
            const result = 'return polys.length ? polys : null;'
            if (!code.includes(marker) || !code.includes(result)) throw Error('Nebbia icon sampling changed')
            return code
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
          }
          if (id.endsWith('/community/huajian/vendor/pixi.min.mjs')) {
            // Pixi's getTestContext() creates a new context if the old one
            // was lost. Only inspect the existing probe during teardown.
            const probe = /let (\w+);function (\w+)\(\)\{return\(!\1\|\|\1!=null&&\1\.isContextLost\(\)\)/.exec(code)
            if (!probe || !code.includes(probe[2] + ' as getTestContext')) throw Error('Pixi precision probe changed')
            // Pixi appends a per-mount counter to SHADER_NAME. That debug
            // label is embedded in each source and thus in the permanent
            // program-ID dictionary. Keep the name and shader stage stable:
            // distinct GLSL sources still have distinct keys.
            const serial = 'const s=e?yw:Tw;return s[t]?(s[t]++,t+=`-${s[t]}`):s[t]=1,'
            if (!code.includes(serial + 'r.indexOf("#define SHADER_NAME")')) throw Error('Pixi shader label changed')
            return code.replace(serial, 'return ') + '\nexport const currentProbe = () => ' + probe[1] + ';'
          }
          if (id.endsWith('/community/huajian/client.mjs')) {
            code = code.replaceAll('\r\n', '\n')
            // Retain the probe while init is in flight, even if its host has
            // already left. From then on unwind the director, app and probe
            // independently on both startup errors and normal unmount.
            const module = JSON.stringify(join(entry, 'retireContext.ts').replaceAll('\\', '/'))
            const edits = [
              ['const segment = (line) => {', 'const segment = cachedSegments((line) => {'],
              ['return fallbackSegment(line);\n            };', 'return fallbackSegment(line);\n            });'],
              ['const start = async () => {', 'const resources = huajianResources(PIXI.currentProbe); const start = async () => {'],
              ['if (disposed) {\n                destroyApp(app);',
                'resources.defer(() => destroyApp(app)); cleanup = () => resources.dispose(); if (disposed) { cleanup();'],
              ['const seed = hashString(ctx.seed', 'resources.defer(() => handle.detach()); const seed = hashString(ctx.seed'],
              ['                handle.detach();\n', ''],
              ['cleanup = () => {\n                offUpdate();', 'resources.defer(() => {\n                offUpdate();'],
              ['                destroyApp(app);\n            };', '            });'],
              ['start().catch((error) => {', 'start().catch((error) => { disposed = true; resources.dispose();'],
              ['cleanup();\n            host.remove();',
                'try { cleanup(); } finally { host.remove(); }']
            ]
            for (const [from, to] of edits) {
              if (code.split(from).length !== 2) throw Error('Huajian application lifetime changed: ' + from)
              code = code.replace(from, () => to)
            }
            return 'import { huajianResources, cachedSegments } from ' + module + ';\n' + code
          }
          if (id.endsWith('/machi/engine/fx/post.ts')) {
            // A time-of-day change can turn glow on later, but only when
            // quality allows it. Don't queue disabled bloom / streak shaders.
            const passes = '(pass !== this.fxaa && pass !== this.smaa) || pass.enabled'
            if (code.split(passes).length !== 2) throw Error('Machi post passes changed')
            return code.replace(passes, `
            (pass !== this.bloom || this.bloomAllowed) &&
            (pass !== this.streaks || this.streaksAllowed) &&
            (${passes})`)
          }
          if (id.endsWith('/machi/engine/programWarmup.ts')) {
            const walk = 'root.traverse(object => { if (only(object)) visit(object); })'
            const signature = 'renderer: THREE.WebGLRenderer, signal?: AbortSignal): Promise<void>'
            const linked = 'if (programsOf(renderer).every(program => program.isReady())) {'
            if (![walk, signature, linked].every(token => code.split(token).length === 2))
              throw Error('Machi scene traversal or linker changed')
            // Keep upstream cancellation, poll rate and deadline. On its
            // synchronous fallback, submit any unvisited materials once.
            return code.replace(walk, walk.replace('root.traverse(', 'root.traverseVisible('))
              .replace(signature, 'renderer: THREE.WebGLRenderer, signal?: AbortSignal, next?: (flush: boolean) => boolean): Promise<void>')
              .replace(linked, `const ready = programsOf(renderer).every(program => program.isReady());
        const expired = performance.now() - startedAt > GIVE_UP_MS;
        if (next && (ready || expired)) {
            try {
                if (next(expired) && !expired) {
                    setTimeout(check, POLL_MS);
                    return;
                }
            } catch (error) { reject(error); return; }
        }
        if (ready) {`)
          }
          if (id.endsWith('/diorama/dioramaTextRaster.ts')) {
            // Each glyph, glow and neighbour line owns a separate canvas.
            // Texture.dispose frees the GL upload only. Discard its backing
            // store when this raster is retired, not at the next JS GC.
            const create = 'const texture = new THREE.CanvasTexture(canvas);'
            if (code.split(create).length !== 2) throw Error('Diorama texture ownership changed')
            return code.replace(create, create + `
    texture.addEventListener('dispose', () => { canvas.width = 0; });`)
          }
          if (/\/(machi\/createMachiRuntime|metaphor\/createMetaphorRuntime|diorama\/VisualizerDiorama)\.tsx?$/.test(id)) {
            const module = JSON.stringify(join(entry, 'retireContext.ts').replaceAll('\\', '/'))
            code = code.replaceAll('\r\n', '\n')
            const graphics = JSON.stringify(join(entry, 'graphics.ts').replaceAll('\\', '/'))
            const prepare = 'import { prepareScene, prepareUniforms, browsingScenes, coldMachi, markMachiDrawn } from ' + graphics + ';\n'
            const patched = id.endsWith('/VisualizerDiorama.tsx')
              ? code.replace('<Canvas\n', `<Canvas
                    onCreated={({ gl }) => {
                        prepareScene(gl, 'diorama');
                        gl.forceContextLoss = () => retireContext(gl.getContext());
                    }}
`)
              : code.replace('this.renderer.forceContextLoss();', 'retireContext(this.renderer.getContext());')
            if (patched === code) throw Error('Folia Three disposal changed: ' + id)
            if (id.endsWith('/VisualizerDiorama.tsx')) {
              const read = 'currentProgram?.getUniforms();'
              if (patched.split(read).length !== 2) throw Error('Diorama program warmup changed')
              const prime = 'if (currentProgram) prepareUniforms(gl, currentProgram);'
              return prepare + 'import { retireContext } from ' + module + ';\n' + patched.replace(read, prime)
            }
            if (id.endsWith('/createMachiRuntime.ts')) {
              const render = 'this.renderFrame(now);'
              const abort = 'this.lifetime.abort();'
              const pause = 'setPaused(paused: boolean) {'
              const seek = 'renderOnce() {'
              const start = "this.renderer.domElement.style.visibility = '';"
              const cleanup = 'this.stage?.dispose();'
              const retire = 'retireContext(this.renderer.getContext());'
              const initial = 'this.renderQuality = this.resolveQuality();\n        this.pixelRatio = this.renderQuality.pixelRatio;'
              const ratio = 'this.renderer.setPixelRatio(this.pixelRatio);'
              const warm = 'this.compilePrograms();\n        await waitForPrograms(this.renderer, signal);'
              const anchors = [render, abort, pause, seek, start, cleanup, retire, initial, ratio, warm, 'private readonly frame =']
              if (!anchors.every(token => patched.split(token).length === 2))
                throw Error('Machi frame loop changed')
              return prepare + 'import { retireContext, ScenePacer, virtualMachiStart, initialMachiQuality, deferMultisampling, shaderBatches } from ' + module + ';\n' + patched
                .replace('private readonly frame =', 'private readonly pacer = new ScenePacer(); private readonly frame =')
                .replace(warm, `if (this.holding && this.degrade === 7 && coldMachi(this.stageId)) {
            const camera = this.camera.camera;
            const visible: THREE.Object3D[] = [];
            this.scene.traverseVisible(object => {
                if (object.layers.test(camera.layers) && 'material' in object) visible.push(object);
            });
            const next = shaderBatches(visible,
                () => this.renderer.info.programs?.length ?? 0,
                traverse => {
                    const batch = { traverse, traverseVisible() {} } as unknown as THREE.Object3D;
                    compileInto(this.renderer, this.post.sceneTarget, batch, camera, this.scene);
                },
                () => {
                    if (this.renderQuality.reflectionScale > 0) this.reflection.compile(this.renderer, this.scene);
                    this.post.compile();
                });
            await waitForPrograms(this.renderer, signal, next);
        } else {
            ${warm}
        }`)
                .replace(initial, '')
                .replace(ratio, `
        prepareScene(this.renderer, 'machi');
        if (virtualMachiStart(this.renderer.getContext(), options)) this.degrade = 7;
        ${initial}
        if (!this.degrade && deferMultisampling(options, this.renderQuality.samples, browsingScenes())) {
            this.degrade = 1;
            this.renderQuality = { ...this.renderQuality, samples: 0 };
        } else {
            this.renderQuality = initialMachiQuality(this.renderQuality, this.degrade);
        }
        ${ratio}`)
                .replace(start, `
        this.pacer.submitted(this.renderer.getContext(), performance.now());
        if (this.degrade === 7 && !this.renderer.getContext().isContextLost()) markMachiDrawn(this.stageId);
        this.pacer.startWarmup(this.degrade);
        ${start}`)
                .replace(cleanup, `retireContext(this.renderer.getContext(), {
            programs: this.renderer.info.programs ?? [],
            dispose: () => { ${cleanup}`)
                .replace(retire, '} });')
                .replace(pause, pause + ' if (this.paused !== paused) this.pacer.clear(this.renderer.getContext());')
                .replace(seek, seek + ' this.pacer.clear(this.renderer.getContext());')
                .replace(render, `
        const gl = this.renderer.getContext();
        if (!this.pacer.ready(gl, now)) {
            if (!gl.isContextLost()) this.raf = requestAnimationFrame(this.frame);
            return;
        }
        if (this.pacer.finishWarmup(now, this.degrade)) {
            this.degrade = 0;
            this.applyQuality();
        }
        ${render}
        this.pacer.submitted(gl, performance.now());`)
                .replace(abort, abort + ' this.pacer.clear(this.renderer.getContext());')
            }
            return 'import { retireContext } from ' + module + ';\n' + patched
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
export async function buildFolia(output) {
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
    join(vendor, 'visualizers.mjs'),
    join(root, 'package-lock.json'),
    fileURLToPath(import.meta.url)
  ])
    include(path)
  const cache = join(root, '.scratch/cache/folia')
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
      /^[\w.-]+-[\w-]{8}\.(?:js|css|woff2?|png|svg|fpx)$/.test(name) &&
      !existsSync(join(ready, 'assets', name))
    )
      rmSync(join(assets, name))
  }
}
if (import.meta.main) await buildFolia(resolve('out/folia'))
