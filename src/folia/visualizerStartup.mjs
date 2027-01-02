import { adaptNebbia } from './nebbiaAdapter.mjs'
import { PRESETS } from '../../third-party/folia/mods/community/cocteau-dreams/lib/settings.mjs'
import { adaptSignalScreens, emitSignalAssets } from './signalAssets.mjs'
import { fileURLToPath } from 'node:url'
import { once } from './visualizerPatch.mjs'
import { songHandover, machiScreen, machiSigns, machiSong } from './songHandover.mjs'
import { embeddedPrecision, minifiedPrecision, sharedPrecision, pixi, client } from './pixiStartup.mjs'
import { moonfall, moonfallClient } from './moonfallStartup.mjs'
import { adaptRings, adaptSonnet, adaptTempera } from './pixiSong.mjs'

// 街景函数很大，ANGLE 在 D3D11 上分别展开擦痕和水珠两处调用，冷编译会阻塞预览。
// 依当前像素实际需要的层数循环，共用一份街景代码。保留原坐标、模糊半径及凝露预渲染。
function nebbiaShader(code) {
  const start = code.indexOf('  vec4 comp = vec4(rd.rgb')
  const end = code.indexOf('    vec3 normal = normalize(vec3(nn', start)
  const block = code.slice(start, end)
  if (start < 0 || end <= start || !block.includes('lens = scene(vec2(ruv.x * aspect, ruv.y), 0.006);'))
    throw Error('Folia Nebbia refraction changed')
  code = once(code, block, '  if (dmask > 0.001) {\n')
  code = once(code, 'scene(q, 0.0012)', 'outside')
  return once(code, '  vec3 col = fog;', `  vec4 comp = vec4(rd.rgb + fd.rgb - 2.0 * rd.rgb * fd.rgb, max(rd.a, fd.a));
  float dmask = smoothstep(0.96, 0.99, comp.a);
  vec2 nn = comp.rg - 0.5;
  vec2 ruv = sv + vec2(-nn.x, nn.y) * (comp.b * 0.6 + 0.4) * uRefract;
  vec3 outside = vec3(0.0), lens = vec3(0.0);
  bool refractDrop = dmask > 0.001;
#if defined(NEBBIA_DEW) && NEBBIA_FOG_TEX
  if (refractDrop && !uSeeThrough && fd.a > rd.a) {
    lens = texture(uFogSharp, vec2(ruv.x - uSceneShift.x, 1.0 - ruv.y + uSceneShift.y)).rgb;
    refractDrop = false;
  }
#endif
  int first = (clear > 0.001 && !uSeeThrough) ? 0 : 1;
  int end = refractDrop ? 2 : 1;
  for (int layer = first; layer < end; ++layer) {
    bool wipe = layer == 0;
    vec3 color = scene(wipe ? q : vec2(ruv.x * aspect, ruv.y), wipe ? 0.0012 : 0.006);
    if (wipe) outside = color;
    else lens = color;
  }
  vec3 col = fog;`)
}

const local = name => JSON.stringify(fileURLToPath(new URL(name, import.meta.url)).replaceAll('\\', '/'))
const previewImports = 'import { softwarePreview } from ' + local('./softwarePreview.ts') +
  ';\nimport { foliumHost } from ' + local('./foliumHost.ts') + ';\n'

// 这六个组件已监听字体加载完成事件。额外监听 fonts.ready 会在每次挂载时重建整个场景，
// 即便字体已提前加载。
function community(code, path) {
  if (path.endsWith('/community/sandglint/vendor/sandglint-engine.mjs')) {
    code = once(code, 'const gl = context;', "const gl = context; const preview = softwarePreview(gl, () => foliumHost.isPreview('mod:sandglint:sandglint'));")
    code = once(code, 'const ratio = Math.min(1, Math.sqrt([', 'const ratio = Math.min(1, Math.sqrt(preview.pixels([')
    code = once(code, '][s.quality] / (canvas.width', '][s.quality]) / (canvas.width')
    // 暂停、尺寸变更和参数刷新必须保留末帧，只允许连续播放跳过尚未提交的中间帧。
    code = once(code, 'if (ms !== lastPosition || !playing || dirty) {',
      'if (playing && !dirty && !redraw && renderer.busy()) return; if (ms !== lastPosition || !playing || dirty) {')
    code = once(code, 'frame++;', 'frame++; preview.presented();')
    // 丢失上下文会同时移除显示标记。只有仍在前台且已重新绘制的场景才能恢复可见和指针命中。
    code = once(code, 'root.classList.add("is-ready", "is-content", "is-painted")',
      'root.classList.add("is-on", "is-ready", "is-content", "is-painted")')
    return previewImports + once(code, 'draw,\n\t\tdispose() {\n\t\t\tclear();',
      'draw, busy: preview.busy,\n\t\tdispose() {\n\t\t\tpreview.release(); clear();')
  }
  if (/\/(?:candy-flight|huayu|moonfall|pixel-journey|signal-channel|zhaixing)\/client\.mjs$/.test(path)) {
    if (!code.includes("document.fonts.addEventListener('loadingdone', onFonts)") ||
        !code.includes("document.fonts.removeEventListener('loadingdone', onFonts)"))
      throw Error('Font invalidation changed in ' + path)
    let next = once(code, 'if (document.fonts?.ready) {',
      'if (!document.fonts?.addEventListener && document.fonts?.ready) {')
    if (path.endsWith('/moonfall/client.mjs')) return moonfallClient(next)
    if (path.endsWith('/signal-channel/client.mjs')) {
      // 快速切换时加载可能尚未返回引擎，销毁入口也必须能取消它。
      next = once(next, 'void createSignalEngine(host, {',
        'const pendingScene = new AbortController(); void createSignalEngine(host, { controller: pendingScene,')
      next = once(next, 'engine?.dispose();', 'pendingScene.abort(); engine?.dispose();')
      next = once(next, "host.dataset.signalState = 'loading';",
        "host.dataset.signalState = 'loading'; host.setAttribute('data-folia-initializing', '');")
      next = once(next, "host.dataset.signalState = 'error';",
        "host.dataset.signalState = 'error'; host.removeAttribute('data-folia-initializing'); host.dispatchEvent(new Event('lm-first-draw', {bubbles: true}));")
      next = once(next, 'const paint = (hard = false) => {',
        'let preparing = false; const paint = (hard = false) => { if (preparing) return;')
      // 上一帧仍在软件渲染时只跳过连续播放的中间帧。暂停、换图、缩放和编辑保留最终画面。
      next = once(next, 'if (!hard && !force && ms === lastMs',
        'if (!hard && !force && !paused && engine.previewBusy()) return; if (!hard && !force && ms === lastMs')
      next = once(next, 'engine.draw({', 'return engine.draw({')
      next = once(next, '}).then((created) => {', '}).then(async (created) => {')
      next = once(next, "host.dataset.signalState = 'ready';", '')
      next = once(next, "paint(true);\n    }).catch((error) => {",
        `const starting = paint(true);
        if (starting?.then) {
            preparing = true;
            await starting;
            if (disposed || failed) return;
            preparing = false;
            paint(true);
        }
        if (failed) return;
        host.dataset.signalState = 'ready';
        host.removeAttribute('data-folia-initializing');
        host.dispatchEvent(new Event('lm-first-draw', {bubbles: true}));
    }).catch((error) => {`)
    }
    return next
  }
  if (path.endsWith('/wave-light/client.mjs')) {
    // 波纹背景与原词、字幕分别绘制。软件后端只缩放背景，保留暂停时的流动和独立的歌词时钟。
    const budget = JSON.stringify(fileURLToPath(new URL('./pixiPausedFrames.ts', import.meta.url)).replaceAll('\\', '/'))
    const ratio = 'Math.min(window.devicePixelRatio || 1, 1.75)'
    if (code.split(ratio).length !== 3) throw Error('Folia wave-light pixel ratio changed')
    code = code.replaceAll(ratio, '(isSoftwarePlayback() ? 0.5 : ' + ratio + ')')
    code = once(code, '    let lastMeasure = 0;', '    let lastWave = -Infinity;\n    let lastMeasure = 0;')
    code = once(code, '        draw(now);', `        if (!isSoftwarePlayback() || now - lastWave >= (ctx.isPaused() ? 125 : 1000 / 15) - 0.5) {
            lastWave = now;
            draw(now);
        }`)
    return 'import { isSoftwarePlayback } from ' + budget + ';\n' + code
  }
  if (path.endsWith('/zichao/stage.mjs')) {
    // 检查器的读取函数引用整个舞台及仍活动的后处理上下文。旧实例淡出前检查器可能已归新实例所有。
    // 文本、尘埃、光晕和后处理必须使用同一比例。独立字幕不受画布倍率影响。
    const dpr = 'const dpr = Math.min(2, window.devicePixelRatio || 1);'
    if (code.split(dpr).length !== 4) throw Error('Folia zichao pixel ratio changed')
    const budget = JSON.stringify(fileURLToPath(new URL('./pixiPausedFrames.ts', import.meta.url)).replaceAll('\\', '/'))
    code = 'import { isSoftwarePlayback } from ' + budget + ';\n' +
      code.replaceAll(dpr, 'const dpr = isSoftwarePlayback() ? 0.5 : Math.min(2, window.devicePixelRatio || 1);')
    const next = once(code, 'globalThis.__zc = {', 'const inspector = globalThis.__zc = {')
    return once(next, 'root.remove();', `if (globalThis.__zc === inspector) delete globalThis.__zc;
        root.remove();
        const gl = post.gl;
        if (gl && !gl.isContextLost()) {
            for (const texture of [post.textTexture, post.glowTexture, post.lutTexture, post.fallbackLut])
                if (texture) gl.deleteTexture(texture);
            gl.deleteProgram(post.program);
            gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
        for (const canvas of [bgCanvas, dustCanvas, postCanvas, textCanvas, glowCanvas]) canvas.width = 0;`)
  }
  if (path.endsWith('/room/client.mjs')) {
    // 相机需要全部时间点，字形测量和避碰仅处理可见区域附近。两条排版路径均保留原词序、时间及每行随机种子。
    let next = once(code, 'layout: placeLine(line.tokens, `${songKey}#${index}`, index),',
      'layoutSeed: `${songKey}#${index}`, layout: null,')
    next = once(next, 'line.layout.some((word)', 'line.tokens.some((word)')
    for (const index of ['0', 'i']) {
      next = once(next, 'sceneLines[' + index + ']?.layout?.[0]?.start', 'sceneLines[' + index + ']?.tokens?.[0]?.start')
    }
    next = once(next, "element.className = 'folr-line';",
      "line.layout ??= placeLine(line.tokens, line.layoutSeed, index); element.className = 'folr-line';")
    next = once(next, 'if (line) for (const word of line.layout) word.span = null;',
      'if (line) line.layout = null;')
    return next
  }
  if (path.endsWith('/moonfall/vendor/moonfall-engine.mjs')) return moonfall(code)
  if (path.endsWith('/signal-channel/vendor/signal-engine.mjs')) {
    // 此处调用 scene.compile() 会在灯光、透明度和后处理生效前多编译一套变体。
    // 改用首帧真实渲染列表及对应目标和灯光。
    let next = once(code, 'if (object.layers.test(camera.layers)) renderObject(object, scene, camera, geometry, material, group);',
      `if (!object.layers.test(camera.layers)) continue;
                if (_this.lmPending) {
                    prepareMaterial(material, scene, object);
                    _this.lmPending.add(properties.get(material).currentProgram);
                } else renderObject(object, scene, camera, geometry, material, group);`)
    next = adaptSignalScreens(next, once)
    next = once(next, 'const controller = new AbortController();',
      'const controller = engineOptions.controller ?? new AbortController();')
    next = once(next, 'const model = gltf.scene;', `await Promise.all(imgs.map(texture => texture.image?.decode?.()));
    signal.throwIfAborted();
    const model = gltf.scene;`)
    next = once(next, 'function render(frame) {', 'let initial = true; function render(frame) {')
    next = once(next, 'composer.render();\n\t\treturn angle;', `if (initial && r.extensions.has('KHR_parallel_shader_compile')) {
            initial = false;
            const programs = new Set();
            r.lmPending = programs;
            try { composer.render(); } finally { r.lmPending = null; }
            return (async () => {
                const deadline = performance.now() + 1100;
                const gl = r.getContext();
                gl.flush();
                // 每次只提交一张纹理，利用并行编译的等待时间，避免首帧集中上传。
                for (const image of imgs) {
                    if (signal.aborted || gl.isContextLost()) return;
                    r.initTexture(image);
                    await new Promise(resolve => setTimeout(resolve, 0));
                }
                do {
                    await new Promise(resolve => setTimeout(resolve, 12));
                    if (signal.aborted || gl.isContextLost() || performance.now() >= deadline) return;
                    for (const program of programs) if (!program || program.isReady()) programs.delete(program);
                } while (programs.size);
            })();
        }
        initial = false;
        composer.render();
        preview.presented();
        return angle;`)
    return previewImports + once(next, 'world.draw(score(input.positionMs, input.energy, input.cover ?? null));',
      'return world.draw(score(input.positionMs, input.energy, input.cover ?? null));')
  }
}

export function adaptVisualizerStartup(source, filename) {
  const path = filename.replaceAll('\\', '/')
  if (path.endsWith('/lizi-629-motionpath/stage.mjs')) {
    // 客户端把文档底色设为透明。提前撤掉文字后备或重设画布会短暂露出底图，
    // 等实际绘制时再重建缓冲。同帧多次缩放沿用最后一次测量，初始化失败仍显示原文字后备。
    const init = 'try { initGL(); } catch (e) { errLog(e); updateFallback(); }'
    const step = 'if (S.playing) S.t += dt;'
    let code = once(source, 'var GL_OK = false;', 'var GL_OK = false, lmInit = false, lmResize = false;')
    code = once(code, init, 'lmInit = true;')
    code = once(code, 'measure();\\r\\n  resizeGL();', 'measure(); lmResize = GL_OK;')
    return once(code, step,
      `if (lmInit) { lmInit = false; ${init} } else if (lmResize) { lmResize = false; resizeGL(); } ${step}`)
  }
  // 四个 Pixi 样式都在暂停时响应调校、文件和时钟变化。连续消息合并到下一次实际绘制。
  if (/\/(?:sonnet|tempera|lumiere|hanabi)\/create\w+PixiRuntime\.ts$/.test(path)) {
    const queue = JSON.stringify(fileURLToPath(new URL('./pixiPausedFrames.ts', import.meta.url)).replaceAll('\\', '/'))
    let code = once(source, '    renderOnce() {', `    private pausedPaint = pausedFrames();
    renderOnce() {
        if (this.destroyed || !this.app.canvas.isConnected) return;
        if (!this.options.paused) return this.drawStill();
        this.pausedPaint.request(this.app.canvas, this.app.renderer.gl, () => this.drawStill());
    }
    private drawStill() {`)
    code = once(code, '    setPaused(paused: boolean) {', `    setPaused(paused: boolean) {
        if (!paused) this.pausedPaint.cancel();`)
    code = once(code, '    destroy() {', `    destroy() {
        this.pausedPaint.cancel();`)
    if (path.endsWith('/sonnet/createSonnetPixiRuntime.ts')) code = adaptSonnet(code)
    if (path.endsWith('/tempera/createTemperaPixiRuntime.ts')) code = adaptTempera(code)
    return 'import { pausedFrames, isSoftwarePlayback } from ' + queue + ';\n' + code
  }
  if (path.endsWith('/hanabi/VisualizerHanabi.tsx'))
    return once(source, '<div ref={hostRef}', '<div data-lm-hanabi={runtimeFailed ? "fallback" : "webgl"} ref={hostRef}')
  if (path.endsWith('/mods/folium/registries/stageContext.ts')) {
    // 文字 PV 可在原排版页内逐行定位。仍按歌曲、歌词、静态模式和时钟重建，
    // 其他模组继续从挂载快照读取静态行号。
    const code = once(source, '    staticMode: boolean;', '    staticMode: boolean;\n    liveStaticLine?: boolean;')
    return once(code, 'const staticLineIndex = staticMode ? currentLineIndex : null;',
      'const staticLineIndex = staticMode && !inputs.liveStaticLine ? currentLineIndex : null;')
  }
  if (path.endsWith('/mods/folium/registries/visualizerRender.tsx')) {
    const session = JSON.stringify(fileURLToPath(new URL('./liziSession.ts', import.meta.url)).replaceAll('\\', '/'))
    const lyricSession = JSON.stringify(fileURLToPath(new URL('./foliumLyrics.ts', import.meta.url)).replaceAll('\\', '/'))
    // 软件播放同曲换词只更新文闪和甜词的词稿、花笺的场景计划或 52Hz 的字形和波纹。种子、元数据或封面变化再重建引擎。
    // 等 React 提交后再交接，避免被放弃的渲染提前更换歌词。霓虹雨巷要读封面，换图时重新走资源加载。
    let code = once(source, 'ctx={ctx}', 'ctx={session?.context ?? ctx}')
    code = once(code, 'staticMode: Boolean(props.staticMode),',
      "staticMode: Boolean(props.staticMode),\n        liveStaticLine: modId === 'visualizer-kinetic',")
    code = once(code, '    return (\n        <FoliumMountHost', `    const syncLines = (modId === 'wenflash' || modId === 'huajian' || modId === 'sweet-lyrics' || modId === 'visualizer52hz') && !ctx.staticMode && !ctx.isPreview && isSoftwarePlayback();
    const glass = modId === 'lizi-581-spatial-glass' ? props.glassPlayback : undefined;
    const session = useMemo(
        () => syncLines ? createFoliumLyrics(ctx) : createLiziSession(modId, ctx, glass),
        [modId, props.currentTime, props.staticMode, props.isPreviewMode, syncLines, Boolean(glass),
            modId === 'lizi-674-neon-alley' || syncLines ? props.coverUrl : null,
            syncLines ? props.seed : null, syncLines ? props.songTitle : null,
            syncLines ? props.songArtist : null, syncLines ? props.songAlbum : null],
    );
    React.useLayoutEffect(() => session?.commit(ctx, glass), [session, ctx, glass]);
    return (
        <FoliumMountHost`)
    return 'import { createLiziSession } from ' + session + '\n' +
      'import { createFoliumLyrics, isSoftwarePlayback } from ' + lyricSession + '\n' + code
  }
  // 保留上游共享的帧循环、异常隔离与挂载清理，只在交给模组之前收窄音频和帧能力。
  if (path.endsWith('/mods/folium/helpers.ts')) {
    const host = JSON.stringify(fileURLToPath(new URL('./foliumHost.ts', import.meta.url)).replaceAll('\\', '/'))
    let code = once(source, 'const list = frameList ??= Array.from(frameListeners);',
      'if (!foliumHost.beginFrame(data.timestamp)) return; const list = frameList ??= Array.from(frameListeners);')
    code = once(code, 'const scope = createFoliumScope(modId, where, piece);',
      'const scope = createFoliumScope(modId, where, piece); const client = foliumHost.mount(modId, where, container, owned.view, scope);')
    code = once(code, 'scope.end();', 'client.close(); scope.end();')
    code = once(code, 'Object.freeze({ ...owned.view, ...helpers })', 'client.bind({ ...owned.view, ...helpers })')
    return 'import { foliumHost } from ' + host + '\n' + code
  }
  if (path.endsWith('/nebbia/nebbiaShaders.ts')) return nebbiaShader(source.replaceAll('\r\n', '\n'))
  if (path.includes('/nebbia/')) return adaptNebbia(source.replaceAll('\r\n', '\n'), path, once)
  if (path.endsWith('/pixi.js/lib/rendering/renderers/gl/shader/program/getMaxFragmentPrecision.mjs'))
    return sharedPrecision(source.replaceAll('\r\n', '\n'))
  if (path.endsWith('/mods/visualizer52hz/stage.mjs')) return adaptRings(source.replaceAll('\r\n', '\n'))
  if (path.endsWith('/mods/visualizer52hz/vendor/pixi.min.mjs')) return minifiedPrecision(source)
  if (path.endsWith('/community/wenflash/client.mjs')) {
    // 文闪内部默认放大 1.5 倍。软件画布目标为 0.5 倍，保留用户较高的清晰度偏好和引擎下限。
    let code = once(source, 'let resolutionScale = hostScaleOf(folium);',
      'const currentScale = () => ctx.readStageLines ? 1 / 3 : hostScaleOf(folium); let resolutionScale = currentScale();')
    code = once(code, 'const next = hostScaleOf(folium);', 'const next = currentScale();')
    code = once(code, 'const song = toZiluxSong(ctx, staticIndex);', `let lines = ctx.readStageLines?.() ?? ctx.lines;
    const song = toZiluxSong({ ...ctx, lines }, staticIndex);`)
    // 先交给引擎替换歌词，再按本帧最新毫秒数绘制。即使暂停在原位置也不能被跳帧判断挡住。
    return once(code, '        const ms = staticIndex >= 0', `        const latest = ctx.readStageLines?.();
        if (latest && latest !== lines) {
            engine.setSong(toZiluxSong({ ...ctx, lines: latest }, staticIndex));
            lines = latest;
            lastMs = -1;
        }
        const ms = staticIndex >= 0`)
  }
  if (path.endsWith('/community/wenflash/vendor/wenflash-engine.mjs')) return embeddedPrecision(source)
  // 米偌在普通副作用中绘制纸面时，旧舞台可能已退场。先完成布局与首绘，
  // 再跨过一次呈现机会通知转场，避免长任务让离场动画先于新画布开始。
  if (path.endsWith('/miro/VisualizerMiro.tsx')) {
    let next = once(source, 'import React, { useEffect, useMemo, useRef }',
      "import { useFirstFrameDrawn } from '../styleTransition/firstFrame';\nimport React, { useLayoutEffect, useMemo, useRef }")
    next = once(next, 'useEffect(() => {', `const reportPaper = useFirstFrameDrawn();
    useLayoutEffect(() => {
        let next = requestAnimationFrame(() => { next = requestAnimationFrame(reportPaper); });
        return () => cancelAnimationFrame(next);
    }, [reportPaper]);
    useLayoutEffect(() => {`)
    return once(next, 'canvas.width = Math.round(width * ratio);\n            canvas.height = Math.round(height * ratio);',
      `const w = Math.round(width * ratio), h = Math.round(height * ratio);
            if (canvas.width !== w) canvas.width = w;
            if (canvas.height !== h) canvas.height = h;`)
  }
  // 延迟模式切换期间复用已经提交的旧样式元素，避免 shownMode 尚未切换时先重建旧 WebGL 运行时。
  if (path.endsWith('/visualizer/VisualizerRenderer.tsx')) {
    return once(source, `    // A style still leaving after a switch is drawn with the props tuned for it.
    const renderStyle = (styleMode: VisualizerMode) => getVisualizerRegistryEntry(styleMode).render(
        styleMode === shownMode ? styleProps : applyVisualizerTuning(styleMode, sharedProps, props.visualizerTunings),
    );`, `    // 切换请求尚未被 shownMode 接管时，旧样式继续使用最后一次已提交的元素。
    // 这样旧层只接收稳定的时钟对象，不会因新样式的配置传播而重建 WebGL 画布。
    const held = React.useRef<{ mode: VisualizerMode; element: React.ReactNode } | null>(null);
    const shown = mode !== shownMode && held.current?.mode === shownMode
        ? held.current.element : entry.render(styleProps);
    useLayoutEffect(() => {
        if (mode === shownMode) held.current = { mode: shownMode, element: shown };
    }, [mode, shownMode, shown]);
    const renderStyle = (styleMode: VisualizerMode) => styleMode === shownMode ? shown
        : getVisualizerRegistryEntry(styleMode).render(applyVisualizerTuning(styleMode, sharedProps, props.visualizerTunings));`)
  }
  // Folium 模组无法调用 React 的 useFirstFrameDrawn，
  // 需将首次绘制接入 Folia 淡入淡出。异步着色器准备沿用 StageReady 的期限，不影响其他样式。
  if (path.endsWith('/styleTransition/VisualizerStyleTransition.tsx')) {
    const next = once(source, 'onStart(waitingKey), FIRST_FRAME_LIMIT_MS);',
      "onStart(waitingKey), mode === 'mod:signal-channel:signal-channel' || mode === 'mod:huajian:stage' ? 4200 : FIRST_FRAME_LIMIT_MS);")
    // 旧层淡出时继续使用它最后一次显示的输入。新模式的配置不包含旧模式的参数，
    // 将它传回旧层可能在离场前销毁并重建 WebGL 画布。时钟和音频仍由原订阅推进。
    const held = once(next, 'const StyleLayer: React.FC<StyleLayerProps>', `const PresentedStyle = React.memo(
        ({ children }: Pick<StyleLayerProps, 'children'> & { leaving: boolean }) => <>{children}</>,
        (_, next) => next.leaving
    );
    const StyleLayer: React.FC<StyleLayerProps>`)
    const retained = once(held, '<VisualizerBackdropContext.Provider value={frame}>\n                <FirstFrameContext.Provider value={firstFrame}>{children}</FirstFrameContext.Provider>\n            </VisualizerBackdropContext.Provider>',
      '<PresentedStyle leaving={leaving}>\n                <VisualizerBackdropContext.Provider value={frame}>\n                    <FirstFrameContext.Provider value={firstFrame}>{children}</FirstFrameContext.Provider>\n                </VisualizerBackdropContext.Provider>\n            </PresentedStyle>')
    return once(retained, 'if (!claimed.current && startsRef.current) onStart(key);',
      `if (claimed.current || !startsRef.current) return;
        const layer = ref.current;
        if (!layer || (style.value !== 'mod:huajian:stage' && style.value !== 'mod:signal-channel:signal-channel')) {
            onStart(key);
            return;
        }
        const show = () => { if (startsRef.current) onStart(key); };
        layer.addEventListener('lm-first-draw', show, { once: true });
        return () => layer.removeEventListener('lm-first-draw', show);`)
  }
  if (path.endsWith('/visualizer/songHandover.ts')) return songHandover(source.replaceAll('\r\n', '\n'))
  if (path.endsWith('/machi/engine/lyricScreen.ts')) return machiScreen(source.replaceAll('\r\n', '\n'))
  if (/\/machi\/scenes\/(konbini|station|kowloon)\/\1Signs\.ts$/.test(path)) return machiSigns(source.replaceAll('\r\n', '\n'))
  if (path.endsWith('/machi/createMachiRuntime.ts')) {
    source = machiSong(source.replaceAll('\r\n', '\n'))
    // 暂停时招牌直接换字。相机、环境和其余动画仍有独立的补绘条件。
    source = once(source, 'this.boardTarget = target;\n            this.wantsFrame = true;',
      'this.boardTarget = target;\n            if (!this.clock.paused) this.wantsFrame = true;')
    return once(source, 'stepMachiDegrade(this.degradeState, this.frameTimes)',
      'stepMachiDegrade(this.degradeState, this.frameTimes, frameRate)')
  }
  if (path.endsWith('/machi/engine/quality.ts')) {
    // 预览、节能档可低于 60 帧。沿用原来的连续慢帧判定，避免把主动限帧当作负载。
    const input = once(source, 'stepMachiDegrade = (state: MachiDegradeState, intervals: readonly number[])',
      "stepMachiDegrade = (state: MachiDegradeState, intervals: readonly number[], fps?: number | 'off')")
    return once(input, 'const threshold = resolveMachiDegradeThreshold(refresh);',
      `const target = typeof fps === 'number' && fps > 0 && fps < 60 ? (1000 / fps) * DEGRADE_SLACK : 0;
    const threshold = Math.max(target, resolveMachiDegradeThreshold(refresh));`)
  }
  if (path.endsWith('/mods/params/paramStore.ts')) {
    const edit = JSON.stringify(fileURLToPath(new URL('./editStageParameter.ts', import.meta.url)).replaceAll('\\', '/'))
    const edited = once(source, '...withoutSecretValues(scope, patch)',
      '...editStageParameter(scope, withoutSecretValues(scope, patch), state.byScope[scope], scenePresets)')
    const visible = once(edited, 'Object.freeze(mergeFoliumParamValues(schema, stored))',
      'Object.freeze(visibleStageParameters(scope, mergeFoliumParamValues(schema, stored), scenePresets))')
    return 'import { editStageParameter, visibleStageParameters } from ' + edit + ';\n' +
      'const scenePresets = ' + JSON.stringify(PRESETS) + ';\n' + visible
  }
  if (!path.includes('/mods/community/')) return
  // 甜词只依赖当前稿件，字形缓存也会核对行引用。软件播放复用同一块画布，
  // 暂停时减少不变的装饰重绘，换稿、定位、缩放与字体就绪立即恢复绘制。
  if (path.endsWith('/community/sweet-lyrics/client.mjs')) {
    let code = once(source, 'const resolveLines = () => (Array.isArray(ctx.lines) ? ctx.lines : []);',
      `const resolveLines = () => ctx.readStageLines?.() ?? (Array.isArray(ctx.lines) ? ctx.lines : []);
    let drawnLines, drawnTime, drawnAt;
    const skipDecoration = (now, ts) => {
        if (!ctx.readStageLines || !ctx.isPaused?.()) {
            drawnLines = undefined;
            return false;
        }
        const lines = resolveLines();
        if (mainMetrics && lines === drawnLines && now === drawnTime && ts - drawnAt < 100) return true;
        drawnLines = lines;
        drawnTime = now;
        drawnAt = ts;
        return false;
    };`)
    code = once(code, 'const now = readTime();', 'const now = readTime();\n            if (skipDecoration(now, ts)) return;')
    return code
  }
  // 星潮换行时同步刷新参数，动画交给同一帧回调绘制。静态模式没有持续帧，仍立即更新。
  if (path.endsWith('/community/stardrift/client.mjs'))
    return once(source, '        draw();', '        if (ctx.staticMode) draw();')
  if (path.endsWith('/signal-channel/vendor/signal-engine.mjs') && this?.emitFile)
    source = emitSignalAssets(source, asset => this.emitFile(asset))
  if (path.endsWith('/community/huajian/vendor/pixi.min.mjs')) return pixi(source)
  if (path.endsWith('/community/huajian/client.mjs')) return client(source.replaceAll('\r\n', '\n'))
  return community(source.replaceAll('\r\n', '\n'), path)
}
