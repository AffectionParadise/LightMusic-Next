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
import { dirname, join, relative, resolve } from 'node:path'
import { styleDependencies } from './styleDependencies.mjs'
import { buildPv } from '../src/folia/pv/build.mjs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { adaptVisualizerStartup } from '../src/folia/visualizerStartup.mjs'
import { adaptCreativeStage, adaptParameterGroups, adaptParameterPanel, adaptSettingHelp, adaptStellarFields } from '../src/folia/inspectorAdapter.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const vendor = join(root, 'third-party/folia')
const entry = join(root, 'src/folia')
const archive = join(vendor, 'folia-v0.8.6.tar.gz')
const upstream = 'folia-major-770fe5c925249bd1ae43b91cf067cfd819c777ed'

// 快照在独立目录加载构建脚本。复制和缓存校验共用清单，辅助模块变化也要触发重编译。
export const foliaBuildScripts = ['scripts/folia.mjs', 'scripts/styleDependencies.mjs']

// 复用播放器安装的 React 和 Vite，仅编译可视化组件，排除上游 Electron 入口、服务器、PWA 及在线服务。
async function compile(work, outDir) {
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex')
  if (digest !== '0947e49660ef15a75068cc2b452c0cebe29ce5222ab66a5711c965876348e5b0')
    throw Error('Folia v0.8.6 archive checksum mismatch')
  // Git Bash 可能优先命中把盘符冒号当作远端主机分隔符的 GNU tar。优先用原生工具处理绝对路径。
  const systemTar = process.platform === 'win32' && process.env.SystemRoot
    ? join(process.env.SystemRoot, 'System32', 'tar.exe')
    : undefined
  execFileSync(
    systemTar && existsSync(systemTar) ? systemTar : 'tar',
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
          // 上游动态图标注册表会产生约 1800 个小文件。图标工厂与图标一起打包，避免从入口导入导致 createLucideIcon 初始化前形成循环。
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
        // 等离线插件内联所有随包舞台后运行。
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
          // Windows 下社区入口解析为原生路径。
          id = id.replaceAll('\\', '/')
          // 上报懒加载边界内实际提交的样式，外侧和声层可能比主渲染器早挂载。
          if (id.endsWith('/visualizer/VisualizerRenderer.tsx')) {
            const anchor = '<React.Suspense fallback={null}>'
            if (code.split(anchor).length !== 2) throw Error('Folia style boundary changed')
            return code.replace(anchor, anchor + '{props.stageMarker?.(shownMode)}')
          }
          if (id.endsWith('/community/huajian/vendor/pixi.min.mjs')) {
            // Pixi 的 getTestContext() 会在旧上下文丢失后新建上下文，销毁时只检查现有探针。
            const probe = /let (\w+);function (\w+)\(\)\{return\(!\1\|\|\1!=null&&\1\.isContextLost\(\)\)/.exec(code)
            if (!probe || !code.includes(probe[2] + ' as getTestContext')) throw Error('Pixi precision probe changed')
            // Pixi 每次挂载都会给 SHADER_NAME 加计数，标签随源码进入常驻的程序编号表。固定名称和着色阶段，不同 GLSL 源码仍有不同键。
            const serial = 'const s=e?yw:Tw;return s[t]?(s[t]++,t+=`-${s[t]}`):s[t]=1,'
            if (!code.includes(serial + 'r.indexOf("#define SHADER_NAME")')) throw Error('Pixi shader label changed')
            return code.replace(serial, 'return ') + '\nexport const currentProbe = () => ' + probe[1] + ';'
          }
          if (id.endsWith('/community/huajian/client.mjs')) {
            code = code.replaceAll('\r\n', '\n')
            // 初始化期间即使宿主退出也要保留探针。之后无论启动失败还是正常卸载，都分别释放导演、应用和探针。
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
            // 时段变化后可能按画质开启辉光，已禁用的泛光和光条着色器无需排队。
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
            // 沿用上游取消、轮询频率和截止时间。同步回退时将尚未访问的材质各提交一次。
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
            // 字形、光晕和邻行各有画布。Texture.dispose 只释放 GL 资源，位图停用时立即释放底层存储，避免等下一次垃圾回收。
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
              const draw = 'gl.render(scene, camera);'
              const mounted = 'const mounted = useRef(true);'
              const end = 'mounted.current = false;'
              if (![draw, mounted, end].every(token => patched.split(token).length === 2))
                throw Error('Diorama frame lifecycle changed')
              // 镜台在渲染循环里自行调用 Three。上一帧尚未完成时保留当前镜头更新，
              // 等下一帧提交实际绘制，不能提前累计首帧计数。
              return prepare + 'import { retireContext, SoftwareFrames } from ' + module + ';\n' + patched
                .replace(read, prime)
                .replace(mounted, mounted + '\n    const queue = React.useMemo(() => new SoftwareFrames(), []);')
                .replace(end, end + '\n        queue.dispose();')
                .replace(draw, 'if (!queue.begin(gl.getContext())) return;\n        gl.render(scene, camera);\n        queue.end();')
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
              const quality = 'return resolveMachiRenderQuality(this.tuning.quality, {'
              const qualityEnd = 'global: this.globalQuality,\n        });'
              const anchors = [render, abort, pause, seek, start, cleanup, retire, initial, ratio, warm, quality, qualityEnd, 'private readonly frame =']
              if (!anchors.every(token => patched.split(token).length === 2))
                throw Error('Machi frame loop changed')
              return prepare + 'import { retireContext, ScenePacer, virtualMachiStart, initialMachiQuality, machiPlaybackQuality, deferMultisampling, shaderBatches } from ' + module + ';\n' + patched
                .replace(quality, 'return machiPlaybackQuality(resolveMachiRenderQuality(this.tuning.quality, {')
                .replace(qualityEnd, 'global: this.globalQuality,\n        }));')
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
        this.pacer.submitted(this.renderer.getContext(), performance.now(), this.renderer.domElement);
        if (this.degrade === 7 && !this.renderer.getContext().isContextLost()) markMachiDrawn(this.stageId);
        this.pacer.startWarmup(this.degrade);
        ${start}`)
                .replace(cleanup, `retireContext(this.renderer.getContext(), {
            programs: this.renderer.info.programs ?? [],
            dispose: () => { ${cleanup}`)
                .replace(retire, '} });')
                .replace(pause, pause + ' if (this.paused !== paused) this.pacer.refresh(this.renderer.getContext());')
                .replace(seek, seek + ' this.pacer.refresh(this.renderer.getContext());')
                .replace(render, `
        const gl = this.renderer.getContext();
        if (!this.pacer.readyForScene(gl, performance.now())) {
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
            // 双通道场景必须交付完最后一次显影再放行下一批，暂停时由原调度器补绘最新位置。
            const scale = 'const pixelRatio = resolveLyricPixelRatio(Math.min(2, window.devicePixelRatio || 1), this.renderScale);'
            const active = 'if (this.disposed || !this.width || !this.height) return;'
            const finalPass = 'this.renderer.render(this.developScene, this.developCamera);'
            const free = 'this.renderer.dispose();'
            const renderScene = 'private render() {'
            if (![scale, active, finalPass, free, renderScene].every(token => patched.split(token).length === 2))
              throw Error('Metaphor frame lifecycle changed')
            return 'import { retireContext, SoftwareFrames, softwareSceneRatio } from ' + module + ';\n' + patched
              .replace(scale, 'const pixelRatio = softwareSceneRatio(resolveLyricPixelRatio(Math.min(2, window.devicePixelRatio || 1), this.renderScale));')
              .replace(renderScene, 'private readonly frames = new SoftwareFrames();\n    ' + renderScene)
              .replace(active, active + '\n        if (!this.frames.begin(this.renderer.getContext(), this.paused)) { if (this.paused) this.requestFrame(); return; }')
              .replace(finalPass, finalPass + '\n        this.frames.end();')
              .replace(free, 'this.frames.dispose();\n        ' + free)
          }
          if (id.endsWith('/services/db.ts')) {
            // 沙箱只需图片缓存，避免引入上游曲库、元数据解析线程和账号会话。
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
            // 仅本次会话生效的模型操作放在写作控件旁，排除在持久化调参之外。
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
    get drawContext() { return this.gl; }

    releaseWhenReady() {
        try {
            if (!this.build.poll()) return false;
        } catch {
            // 着色程序编译失败后也无法继续使用。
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
            // Machi 先卸载画布再销毁控件，此时 getRootNode() 返回已脱离的子树。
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
              // 只有内置 Lucide 几何形状独立于歌曲、主题字体和随机变形，未解析的图标不可缓存。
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
            // 同时注册内置字体。Nebbia 按行更新，轮廓到达时保持正在运动的笔画。
            const key = 'theme.fontFamily?.trim() ? fontStrokesKeyOf(theme, resolveThemeFontWeight(theme, NEBBIA_FONT_WEIGHT)) : null'
            if (!code.includes(key)) throw Error('Nebbia glyph subscription changed')
            return code.replace(key, 'fontStrokesKeyOf(theme, resolveThemeFontWeight(theme, NEBBIA_FONT_WEIGHT))')
          }
          // 分析仅由宿主提供，禁止上游状态库在离线导出时调度分轨或读取其他歌曲。
          if (/\/services\/analysis\/(drumHits|vocalEnvelope)\.ts$/.test(id)) {
            const adapter = JSON.stringify(join(entry, 'analysisSnapshot.ts').replaceAll('\\', '/'))
            const name = id.endsWith('drumHits.ts') ? 'getDrumHits' : 'getVocalEnvelope'
            const line = new RegExp('export const ' + name + ' = [^\\n]+')
            if (!line.test(code)) throw Error('Folia analysis adapter changed: ' + name)
            return code.replace(line, 'import { ' + name + ' } from ' + adapter + '; export { ' + name + ' };')
          }
          // 检查器使用独立文档，让控件库的包装层委托给该窗口自己的共享提示层实例。
          if (id.endsWith('/settings/kit/Tooltip.tsx')) {
            const adapter = join(entry, 'Tooltip.jsx').replaceAll('\\', '/')
            return 'export { default, Tooltip } from ' + JSON.stringify(adapter)
          }
          // 区分文档名称和操作说明，仅改写固定版本上游组件的原生属性。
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
            code = adaptCreativeStage(code, id.endsWith('/visualizer-prompt/client.mjs'))
              .replace(/frame\.title = ('[^']+');/g, "frame.setAttribute('aria-label', $1);")
              .replace(/\b(chip|exportBtn)\.title =/g, '$1.dataset.tip =')
          }
          if (id.endsWith('/lizi-001-particles/stage.mjs')) {
            // 此只读 srcdoc 内嵌独立 HTML，保留无障碍名称并关闭 Chromium 原生提示。
            return code.replace(/\btitle=(?=\\?"调参面板（F5）)/, 'aria-label=')
          }
          if (id.endsWith('/lizi-542-thunderhead/stage.mjs'))
            return code.replace("n.title = '歌词同步未连接';", "n.setAttribute('aria-label', '歌词同步未连接');")
          // 仅在离线检查器复用轻音控件，保留上游刻度、条件字段和值联动。
          const controls = JSON.stringify(join(entry, 'InspectorControls.jsx').replaceAll('\\', '/'))
          if (id.endsWith('/settings/kit/Row.tsx')) return adaptSettingHelp(code)
          if (id.endsWith('/stellar-stub/src/settings.mjs')) return adaptStellarFields(code)
          if (id.endsWith('/miro/entry.tsx')) {
            const heading = "id: 'vis-miro-paper', titleKey: 'ui.visualizerMiro'"
            if (!code.includes(heading)) throw Error('Folia Miro group changed')
            return code.replace(heading, "id: 'vis-miro-paper', titleKey: 'options.miroSection'")
          }
          if (id.endsWith('/params/FoliumSettingsCard.tsx')) return adaptParameterPanel(code.replaceAll('\r\n', '\n'))
          if (id.endsWith('/settings/kit/Reveal.tsx')) {
            const adapter = join(entry, 'InspectorDisclosure.jsx').replaceAll('\\', '/')
            return 'export { default, Reveal, Unfold } from ' + JSON.stringify(adapter)
          }
          if (id.endsWith('/settings/kit/PictureGrid.tsx')) {
            // 换行时共享 layoutId 会让选中环跨图移动，滚动时也应让环跟随所属卡片。
            const panel = code
              .replace(/\{state\.chosen && \(\s*\/\/[^\n]+\s*<motion\.span\s+layoutId=\{markId\}[\s\S]*?\/>\s*\)\}/,
                '<span aria-hidden="true" className="lm-picture-ring" />')
              .replaceAll('motion.div', 'div')
              .replace(/\s+layoutScroll\s+role=/, ' role=')
            if (!panel.includes('lm-picture-ring')) throw Error('Missing Folia picture selection')
            return panel
          }
          // 这两个面板有时会在控件库 Reveal 外直接返回行，将原有绑定完整放入共享过渡。
          const disclosure = JSON.stringify(join(root, 'src/renderer/src/ui/Disclosure.tsx').replaceAll('\\', '/'))
          // 图片网格原本只有组名，给选择器补上可见标题，让说明也能通过键盘展开。
          if (/\/(tune\/Tune|machi\/Machi)SettingsPanel\.tsx$/.test(id)) {
            const tune = id.includes('/tune/')
            const label = tune ? "language.language === 'en' ? 'Character set' : '角色组合'"
              : "language.language === 'en' ? 'Scene choice' : '场景选择'"
            const panel = code.replace(/<Row(?=\s+(?:note=\{t\('options\.machiSceneHint'\)\}\s+)?below=\{\(\s*<PictureGrid)/, '<Row label={' + label + '}')
            if (panel === code) throw Error('Missing picture grid in ' + id)
            code = "import language from '@/i18n/config'\n" + panel
            if (tune) return code
          }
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
              : adaptParameterGroups(code)
                  .replace(slot, field)
                  .replace(/<input\s+type="range"[\s\S]*?\/>/,
                    '<InspectorRange label={label} className="lm-param-track" value={Number.isFinite(numericValue) ? numericValue : (param.min??0)} min={param.min??0} max={param.max??100} step={resolveFoliumParamStep(param)} disabled={disabled} change={n=>onChange(param,n)}/>')
                  .replace(
                    /<button\s+type="button"\s+disabled=\{disabled\}\s+onClick=\{\(\) => onChange\(param, !value\)\}[\s\S]*?<\/button>/,
                    '<Toggle label={label} fieldId={labelId} checked={!!value} disabled={disabled} onChange={next => onChange(param, next)} />'
                  )
            if (!panel.includes(field) || !panel.includes('<InspectorRange ') ||
                (!kit && !panel.includes('<Toggle label={label}'))) throw Error('Missing Folia field ' + id)
            const numeric = join(entry, 'Numeric.jsx').replaceAll('\\', '/')
            return 'import {Numeric} from ' + JSON.stringify(numeric) + '\n' +
              'import {InspectorRange, Toggle} from ' + controls + '\n' + panel
          }
          if (id.endsWith('/src/index.css') || /visualizer-(kinetic|prompt)\/.+\.mjs$/.test(id)) {
            // 这些舞台在 srcdoc 内自带 @font-face 声明。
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

// 禁止修改运行中的快照或尚未构建完成的共享缓存。
export function foliaCachePath() {
  const hash = createHash('sha256')
  const included = new Set()
  function include(path) {
    if (included.has(path)) return
    included.add(path)
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path).sort()) include(join(path, name))
      return
    }
    const contents = readFileSync(path)
    hash.update(path.slice(root.length)).update(contents)
    // 嵌入面板与主界面共享样式。按实际导入递归登记，避免只改子样式时沿用旧缓存。
    if (path.endsWith('.css')) {
      for (const { id } of styleDependencies(contents.toString())) {
        if (id.startsWith('.')) include(resolve(dirname(path), id.split(/[?#]/, 1)[0]))
      }
    }
  }
  for (const path of [
    entry,
    join(root, 'src/core/componentMotion.ts'),
    join(root, 'src/core/spectrumBeat.ts'),
    join(root, 'src/core/wordProgress.ts'),
    join(root, 'src/shared/spectrumFrame.ts'),
    join(root, 'src/shared/pvEditor.ts'),
    join(root, 'src/shared/lyricMovie.ts'),
    join(root, 'src/renderer/src/ui/ExactValue.tsx'),
    join(root, 'src/renderer/src/ui/Btn.tsx'),
    join(root, 'src/renderer/src/ui/createIcon.tsx'),
    join(root, 'src/renderer/src/ui/FieldClear.tsx'),
    join(root, 'src/renderer/src/ui/icons/interfaceIcons.ts'),
    join(root, 'resources/icon/action/clearInput.svg'),
    join(root, 'resources/icon/action/clearFilters.svg'),
    join(root, 'resources/icon/action/apply.svg'),
    join(root, 'src/renderer/src/ui/ListViewport.tsx'),
    join(root, 'src/renderer/src/ui/listInsets.ts'),
    join(root, 'src/renderer/src/ui/listViewport.css'),
    join(root, 'src/renderer/src/ui/Disclosure.tsx'),
    join(root, 'resources/icon/action/backToTop.svg'),
    join(root, 'src/renderer/src/ui/Segments.tsx'),
    join(root, 'src/renderer/src/ui/ListCheckbox.tsx'),
    join(root, 'src/renderer/src/ui/SettingInfo.tsx'),
    join(root, 'src/renderer/src/ui/rangeStyle.ts'),
    join(root, 'src/renderer/src/ui/RangeField.tsx'),
    join(root, 'src/renderer/src/ui/pickerHighlight.ts'),
    join(root, 'src/renderer/src/lib/Interactions.ts'),
    join(root, 'src/renderer/src/lib/wheel.ts'),
    join(root, 'src/renderer/src/ui/textareaMotion.ts'),
    join(root, 'resources/icon/form/down.svg'),
    join(root, 'src/shared/hintRegions.ts'),
    join(root, 'src/shared/foliaPresentation.ts'),
    join(root, 'src/shared/catalog.json'),
    join(root, 'src/renderer/src/ui/Tooltip.tsx'),
    join(root, 'src/renderer/src/ui/hintContent.ts'),
    join(root, 'src/renderer/src/ui/hintTitles.ts'),
    join(root, 'src/renderer/src/ui/hintLayout.ts'),
    join(root, 'src/renderer/src/ui/ValidatedForm.tsx'),
    join(root, 'src/renderer/src/ui/tooltip.css'),
    join(root, 'src/renderer/src/ui/precision.css'),
    join(root, 'src/renderer/src/ui/focus.css'),
    join(root, 'src/shared/fonts.css'),
    join(root, 'src/shared/fonts.ts'),
    join(root, 'src/shared/foliumRedraw.ts'),
    join(root, 'src/shared/registerFont.ts'),
    archive,
    join(vendor, 'mods'),
    join(vendor, 'build-renderer.mjs'),
    join(vendor, 'inventory.mjs'),
    join(vendor, 'lizi-adapter.mjs'),
    join(vendor, 'lizi-glass.mjs'),
    join(vendor, 'lizi-portal.mjs'),
    join(vendor, 'lizi-redraw.mjs'),
    join(vendor, 'lizi-river.mjs'),
    join(root, 'LICENSE'),
    join(vendor, 'visualizers.mjs'),
    join(root, 'package-lock.json'),
    ...foliaBuildScripts.map((file) => join(root, file))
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
      await buildPv(root, dist)
      try {
        renameSync(dist, ready)
      } catch (error) {
        if (!existsSync(ready)) throw error
      }
    } finally {
      if (realpathSync(work) === work) rmSync(work, { recursive: true, force: true, maxRetries: 3 })
    }
  }
  // 最后发布入口，仅清理本输出目录中过期的生成分块。
  const assets = join(output, 'assets')
  const index = join(output, 'index.html')
  cpSync(ready, output, { recursive: true, filter: (file) => file !== join(ready, 'index.html') })
  // 源码归档也使用这份清单。已有输出目录切换到较小清单时，同步更新生成的声明。
  const notices = join('licenses', 'folium')
  for (const item of readdirSync(join(output, notices), { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue
    const file = join(item.parentPath, item.name)
    if (!existsSync(join(ready, relative(output, file)))) rmSync(file)
  }
  cpSync(join(ready, 'index.html'), index)
  for (const name of readdirSync(assets)) {
    if (
      /^[\w.-]+-[\w-]{8}\.(?:js|css|woff2?|png|svg|fpx|glb)$/.test(name) &&
      !existsSync(join(ready, 'assets', name))
    )
      rmSync(join(assets, name))
  }
}
if (import.meta.main) await buildFolia(resolve('out/folia'))
