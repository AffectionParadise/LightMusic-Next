import { fileURLToPath } from 'node:url'
import { once } from './visualizerPatch.mjs'
import { adaptWenflashPoster } from './pixiSong.mjs'

const programs = JSON.stringify(fileURLToPath(new URL('./huajianPrograms.ts', import.meta.url)).replaceAll('\\', '/'))

// 三份独立打包的 PIXI 和主舞台的 PIXI 各自持有精度探针。仅保留查询结果，
// 后续若要探测纹理数量，上游 getTestContext 会按需重新分配。
export function minifiedPrecision(code) {
  return once(code, 'const r=ya();r&&r.getShaderPrecisionFormat&&(Ci=r.getShaderPrecisionFormat(r.FRAGMENT_SHADER,r.HIGH_FLOAT).precision?"highp":"mediump")',
    `const r=ya();
    try {
      if (r?.getShaderPrecisionFormat?.(r.FRAGMENT_SHADER, r.HIGH_FLOAT)?.precision) Ci="highp";
    } finally {
      _s = null;
      r?.getExtension("WEBGL_lose_context")?.loseContext();
    }`)
}

export function embeddedPrecision(code) {
  code = adaptWenflashPoster(code.replaceAll('\r\n', '\n'))
  // 文闪的独立 Pixi 时钟已停用。换词时调校、歌曲元数据、场景和时钟更新
  // 原本各画一次。软件后端只允许最新交接完成后按当前时钟提交完整画面。
  const helper = JSON.stringify(fileURLToPath(new URL('./pixiPausedFrames.ts', import.meta.url)).replaceAll('\\', '/'))
  code = 'import { isSoftwarePlayback, pausedFrames } from ' + helper + ';\n' + code
  // 文闪用外部时钟手动绘制。软件后端上一帧未完成时，定位和换稿只保留最新状态。
  // 对象可能在排队期间开始换稿或被卸载，提交前再检查一次。
  const render = 'this.destroyed || !this.app.canvas.isConnected || (this.renderFrame(), !this.destroyed && this.app.renderer.render(this.app.stage));'
  code = once(code, '  renderOnce() {\n    ' + render, `  renderOnce() {
    if (this.lmPendingSong != null || this.destroyed) return;
    const draw = () => {
      if (this.lmPendingSong != null) return;
      ${render}
    };
    if (this.options.paused && isSoftwarePlayback() && this.app.renderer.gl) {
      (this.lmPaint ??= pausedFrames()).request(this.app.canvas, this.app.renderer.gl, draw);
    } else {
      this.lmPaint?.cancel();
      draw();
    }`)
  const pause = 'this.destroyed || (this.options.paused = e, e ? (this.app.stop(), this.renderOnce()) : this.app.start());'
  code = once(code, pause, 'if (!e) this.lmPaint?.cancel();\n    ' + pause)
  const dispose = 'const e = yn() ? performance.now() : 0, n = this.sceneCache.size;'
  code = once(code, dispose, 'this.lmPaint?.cancel();\n    ' + dispose)
  code = once(code, `    c.setTuning(A()), c.setSongMetadata(z());
    const Y = C, ie = yn() ? performance.now() : 0;
    if (await c.swapSong(G, l.signal), ie &&`, `    const Y = C, ie = yn() ? performance.now() : 0;
    const target = c, defer = isSoftwarePlayback() && target.options.paused;
    if (defer) target.lmPendingSong = Y;
    try {
      target.setTuning(A());
      target.setSongMetadata(z());
      await target.swapSong(G, l.signal);
    } finally {
      if (defer && target.lmPendingSong === Y) target.lmPendingSong = null;
    }
    if (ie &&`)
  const check = 't && t.getShaderPrecisionFormat && (oc = t.getShaderPrecisionFormat(t.FRAGMENT_SHADER, t.HIGH_FLOAT).precision ? "highp" : "mediump");'
  return once(code, check, `try {
        if (t?.getShaderPrecisionFormat?.(t.FRAGMENT_SHADER, t.HIGH_FLOAT)?.precision) oc = "highp";
    } finally {
        sc = null;
        t?.getExtension("WEBGL_lose_context")?.loseContext();
    }`)
}

export function sharedPrecision(code) {
  const start = 'const gl = getTestContext();'
  const end = 'return maxFragmentPrecision;'
  const next = once(code, start, start + ' try {')
  return once(next, '  }\n  ' + end, `    } finally {
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }
  ` + end)
}

export function pixi(source) {
  // 正片叠底探测需立即回读结果，输入和目标均使用独立的 CPU 画布。
  const probe = 'createCanvas(6,1)'
  if (source.split(probe).length !== 3) throw Error('PIXI blend probe changed')
  let code = once(source, probe + ',e=t.getContext("2d")', probe + ',e=t.getContext("2d",{willReadFrequently:true})')
  code = once(code, probe + '.getContext("2d")', probe + '.getContext("2d",{willReadFrequently:true})')

  code = minifiedPrecision(code)

  // 将链接提交与变量反射分离，沿用 PIXI 的着色器工厂、变换反馈选项和程序键。
  code = once(code, 'function Zy(r,t){const e=Ph(', 'function linkEarly(r,t){const e=Ph(')
  code = once(code, 'r.linkProgram(i),r.getProgramParameter(i,r.LINK_STATUS)',
    'bindInputs(r,i,t.vertex);r.linkProgram(i);return {e,s,i}}function Zy(r,t){const {e,s,i}=claim(r,t)??linkEarly(r,t);r.getProgramParameter(i,r.LINK_STATUS)')
  // 链接前分配属性位置。核对活动属性后才可跳过二次链接，未用属性或显式布局仍走原流程。
  code = once(code, 'if(e){n.sort((o,a)=>o>a?1:-1);',
    'if(e&&!matchesInputs(r,n)){n.sort((o,a)=>o>a?1:-1);')
  code = once(code, 'contextChange(t){this._gl=t,this._programDataHash=',
    'contextChange(t){discard(this._gl);this._gl=t,this._programDataHash=')
  code = once(code, 'destroy(){for(const t of Object.keys(this._programDataHash))',
    'destroy(){discard(this._gl);for(const t of Object.keys(this._programDataHash))')
  // GLSL ES 1.00 不支持统一变量块，在 WebGL2 中仅查询数量也可能同步等待 GPU。
  code = once(code, 't._uniformBlockData=Vy(i,r)', 't._uniformBlockData=usesBlocks(t)?Vy(i,r):{}')
  return code + '\n' + `
import { bindInputs, matchesInputs, primePrograms, claim, discard, usesBlocks } from ${programs}

export function primeHuajian(renderer, filter) {
  return primePrograms(renderer.gl, () => {
    // 与 DefaultBatcher 共用着色器，采样器数量保持一致。
    Is ??= new ll(renderer.limits.maxBatchableTextures)
    return [
      renderer.renderPipes.graphics?._adaptor?.shader?.glProgram,
      renderer.renderPipes.particle?.defaultShader?.glProgram,
      Is.glProgram,
      filter.glProgram
    ].filter(program => program && !renderer.shader._programDataHash[program._key])
  }, linkEarly)
}
`
}

export function client(source) {
  let code = once(source, "canvas.getContext('2d');\n        const g = c.createRadialGradient(size / 2",
    "canvas.getContext('2d', {willReadFrequently: true});\n        const g = c.createRadialGradient(size / 2")
  code = once(code, 'container.appendChild(host);',
    "host.setAttribute('data-folia-initializing', ''); container.appendChild(host);")
  // 规划歌词和准备渐变前先提交共享程序，随后直接绘制歌词，避免空白的后处理。
  code = once(code, 'const post = createPost();', '')
  code = once(code, 'const handle = director.attach({',
    'const post = createPost();\n            const prepared = PIXI.primeHuajian(app.renderer, post.filter);\n            const handle = director.attach({')
  // 在初始化 PIXI 和规划场景之间允许上一场景继续绘制。
  code = once(code, '            if (disposed) {', '            await new Promise(resolve => setTimeout(resolve, 0));\n            if (disposed) {')
  code = once(code, `// Compile the post pass now, while the song is changing anyway: a shader compiled at the first
            // transition would stall that frame.
            post.set({rgb: 0.001});
            app.render();
            post.set({});`, 'let ready = false, announceFrame = true;')
  // 原预算晚一帧生效且零值会被提升到 20%，静止预览可能再无下一帧。上限为零时 put() 跳过全部火花，
  // commit() 清空两个旧图层。
  const oldBudget = `                const density = numberSetting(settings(), 'particles', 1);
                const qualityScale = quality() === 'eco' ? 0.6 : quality() === 'high' ? 1.25 : 1;
                particles.setBudget(density * qualityScale * autoBudget);`
  code = once(code, oldBudget, '')
  code = once(code, 'budget = clamp(value, 0.2, 1.6);', 'budget = clamp(value, 0, 1.6);')
  code = once(code, "if (quality() === 'eco' && (frameCount++ & 1)) return;",
    "if (quality() === 'eco' && !dirty && !ctx.staticMode && !ctx.isPaused() && (frameCount++ & 1)) return;")
  code = once(code, 'const grainOn = settings().grain',
    "if (quality() === 'high') autoBudget = 1;\n                const grainOn = settings().grain")
  code = once(code, '                particleCount = particles.update(',
    oldBudget + '\n                particleCount = particles.update(')
  // 暂停或绘图失败时 renderFrame 可能跳过本帧，仅在 PIXI 实际提交绘制后交接可见图层。
  code = once(code, 'app.render();', `app.render();
                if (announceFrame) {
                    announceFrame = false;
                    host.removeAttribute('data-folia-initializing');
                    host.dispatchEvent(new Event('lm-first-draw', {bubbles: true}));
                }`)
  // 花笺的导演按去标点的文本复用方向，但每次挂载须使用本次分析的字时刻和断句。
  code = once(code, 'const ensure = ({song, lines, theme, duration}) => {\n            const analysis = analyzeLyrics(lines);',
    'const ensure = ({song, lines, theme, duration, analysis = analyzeLyrics(lines)}) => {')
  code = once(code, 'const entry = ensure({song, lines, theme, duration});',
    'const currentAnalysis = analyzeLyrics(lines); const entry = ensure({song, lines, theme, duration, analysis: currentAnalysis});')
  code = once(code, 'return entry.analysis;', 'return currentAnalysis;')
  // 只替换本曲的计划和在场文字，复用 Pixi 渲染器与已链接的程序。卸载时释放最新的导演订阅。
  code = once(code, 'const handle = director.attach({\n                song: ctx.song,\n                lines: ctx.lines,',
    `let activeLines = ctx.readStageLines?.() ?? ctx.lines;
            const attachLyrics = lines => director.attach({
                song: ctx.song,
                lines,`)
  code = once(code, '                live\n            });\n            const seed = hashString(ctx.seed',
    '                live\n            });\n            let handle = attachLyrics(activeLines);\n            const seed = hashString(ctx.seed')
  code = once(code, 'const offUpdate = handle.onUpdate(() => applyPlan());',
    'let offUpdate = handle.onUpdate(() => applyPlan());')
  code = once(code, 'if (disposed || !plan) return;', `if (disposed || !plan) return;
                const incoming = ctx.readStageLines?.();
                if (incoming && incoming !== activeLines) {
                    const previous = handle;
                    const replacement = attachLyrics(incoming);
                    offUpdate();
                    previous.detach();
                    activeLines = incoming;
                    handle = replacement;
                    offUpdate = handle.onUpdate(() => applyPlan());
                    scenes.rebuild();
                    lastTime = clock = null;
                    particles.onSeek(ctx.lyricTime.get());
                    applyPlan();
                }`)
  code = once(code, 'const offFrame = ctx.onFrame(frame);', 'const offFrame = ctx.onFrame(() => { if (ready) frame(); });')
  // 先注册释放回调，限制驱动等待时长，卸载后停止查询状态。暂停的预览也在此绘制。
  return once(code, '        };\n\n        start().catch', `            const deadline = performance.now() + 180;
            while (!disposed && prepared && !prepared(performance.now() >= deadline)) {
                await new Promise(resolve => setTimeout(resolve, 8));
            }
            if (!disposed) {
                ready = true;
                frame();
            }
        };

        start().catch`)
}
