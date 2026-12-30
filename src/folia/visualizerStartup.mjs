import { adaptNebbia } from './nebbiaAdapter.mjs'
import { PRESETS } from '../../third-party/folia/mods/community/cocteau-dreams/lib/settings.mjs'
import { adaptSignalScreens, emitSignalAssets } from './signalAssets.mjs'
import { fileURLToPath } from 'node:url'

const programs = JSON.stringify(fileURLToPath(new URL('./huajianPrograms.ts', import.meta.url)).replaceAll('\\', '/'))

// 严格匹配内置 PIXI 版本，避免上游更新后只替换部分 WebGL 生命周期逻辑。
function once(code, from, to) {
  if (code.split(from).length !== 2) throw Error('Folia renderer changed at ' + from.slice(0, 52))
  return code.replace(from, () => to)
}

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

// 三份独立打包的 PIXI 和主舞台的 PIXI 各自持有精度探针。仅保留查询结果，
// 后续若要探测纹理数量，上游 getTestContext 会按需重新分配。
function minifiedPrecision(code) {
  return once(code, 'const r=ya();r&&r.getShaderPrecisionFormat&&(Ci=r.getShaderPrecisionFormat(r.FRAGMENT_SHADER,r.HIGH_FLOAT).precision?"highp":"mediump")',
    `const r=ya();
    try {
      if (r?.getShaderPrecisionFormat?.(r.FRAGMENT_SHADER, r.HIGH_FLOAT)?.precision) Ci="highp";
    } finally {
      _s = null;
      r?.getExtension("WEBGL_lose_context")?.loseContext();
    }`)
}

function embeddedPrecision(code) {
  const check = 't && t.getShaderPrecisionFormat && (oc = t.getShaderPrecisionFormat(t.FRAGMENT_SHADER, t.HIGH_FLOAT).precision ? "highp" : "mediump");'
  return once(code, check, `try {
        if (t?.getShaderPrecisionFormat?.(t.FRAGMENT_SHADER, t.HIGH_FLOAT)?.precision) oc = "highp";
    } finally {
        sc = null;
        t?.getExtension("WEBGL_lose_context")?.loseContext();
    }`)
}

function sharedPrecision(code) {
  const start = 'const gl = getTestContext();'
  const end = 'return maxFragmentPrecision;'
  const next = once(code, start, start + ' try {')
  return once(next, '  }\n  ' + end, `    } finally {
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }
  ` + end)
}

function pixi(source) {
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

function client(source) {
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

// 这六个组件已监听字体加载完成事件。额外监听 fonts.ready 会在每次挂载时重建整个场景，
// 即便字体已提前加载。
// 保留单份确定性的月面像素，重复进入时避免重新计算 360 × 360 次噪声和三角函数。
// 不缓存画布、引擎或封面。命中时也恢复生成结束时的随机序列位置。
function moonfallLayers(code) {
  const create = 'function createMoonfallStage(draft) {'
  let stage = once(code, create, 'let lastMoon;\n' + create)
  const moon = 'const m = canvas(360, 360);'
  stage = once(stage, moon, moon + `
      if (lastMoon?.color === targetTheme.moon) {
          m.putImageData(lastMoon.image, 0, 0);
          seed = lastMoon.seed;
          return m.canvas;
      }`)
  const upload = 'm.putImageData(img, 0, 0);'
  stage = once(stage, upload, upload + ' lastMoon = { color: targetTheme.moon, image: img, seed };')

  // 过渡可被下一次取色打断。新旧配色共用月面时只能释放旧天空。
  stage = once(stage, 'let fade;', `let fade;
    function releaseFade() {
        if (!fade) return;
        if (fade.sky !== sky.canvas) fade.sky.width = 0;
        if (fade.moon !== moon) fade.moon.width = 0;
        fade = void 0;
    }
    function releaseHalos() {
        for (const sprite of halos.values()) sprite.width = 0;
        halos.clear();
    }`)
  const blend = 'sky.drawImage(fade.sky, 0, 0, W, H);'
  stage = once(stage, blend, blend + ' releaseFade();')
  stage = once(stage, '} else fade = void 0;', '} else releaseFade();')
  stage = once(stage, 'if (mix >= 1) fade = void 0;', 'if (mix >= 1) releaseFade();')
  stage = once(stage, 'if (tintMoon) moon = makeMoon();', `if (tintMoon) {
        if (fade?.moon !== moon) moon.width = 0;
        moon = makeMoon();
    }`)
  stage = once(stage, 'if (halos.size >= 24) halos.clear();', 'if (halos.size >= 24) releaseHalos();')
  return once(stage, 'fade = void 0;\n\t\t\troot.remove();', `releaseFade();
        releaseHalos();
        for (const image of [moon, planet, grain.canvas, colorProbe?.canvas]) {
            if (image) image.width = 0;
        }
        root.remove();`)
}

function moonfall(code) {
  // 只回读单个字形的小蒙版，显示、泛光和天空图层按所选画质保留 GPU 加速。
  const next = once(moonfallLayers(code), 'function canvas(w, h) {', 'function canvas(w, h, read = false) {')
  const mask = once(once(next, 'return s.getContext("2d");',
    'return s.getContext("2d", read ? {willReadFrequently:true} : undefined);'),
    'const stencil = canvas(144, 144);', 'const stencil = canvas(144, 144, true);')
  // 宿主帧、挂载测量和歌词行变更可能在同一显示帧内依次触发 update。
  // 只合并已经绘制的播放帧。暂停、静态预览和重新分配画布都需要立即更新。
  const update = 'function update(position, playing, lines, first, title, cover = null, pulse, interpolateHostTime = false) {'
  let stage = once(mask, update, `let paintedAt = null, queuedUpdate = 0, pendingPaint = 0, latestUpdate;
    function cancelMoonfallUpdate() {
        if (queuedUpdate) cancelAnimationFrame(queuedUpdate);
        if (pendingPaint) clearTimeout(pendingPaint);
        pendingPaint = queuedUpdate = 0;
        latestUpdate = undefined;
    }
    function deferMoonfallUpdate(args) {
        latestUpdate = args;
        if (queuedUpdate || pendingPaint) return;
        queuedUpdate = requestAnimationFrame(() => {
            queuedUpdate = 0;
            // 让宿主这一帧的最新进度优先。若宿主仍未绘制，再补上封面或歌词更新。
            pendingPaint = setTimeout(() => {
                const latest = latestUpdate;
                pendingPaint = 0;
                latestUpdate = undefined;
                if (latest) update(...latest, true);
            }, 0);
        });
    }
    function update(position, playing, lines, first, title, cover = null, pulse, interpolateHostTime = false, forcePaint = false) {`)
  const size = 'const resized = W !== root.clientWidth || H !== root.clientHeight || settings.quality !== renderQuality;'
  stage = once(stage, size, size + `
      const paintTime = playing ? document.timeline?.currentTime : null;
      if (!forcePaint && !resized && paintTime != null && paintedAt === paintTime) {
          deferMoonfallUpdate([position, playing, lines, first, title, cover, pulse, interpolateHostTime]);
          return;
      }
      cancelMoonfallUpdate();`)
  const frame = 'frame(clock / 1e3, now);'
  stage = once(stage, frame, frame + ' paintedAt = paintTime;')
  stage = once(stage, 'deactivate() {\n\t\t\tactive = false;', 'deactivate() {\n\t\t\tcancelMoonfallUpdate();\n\t\t\tactive = false;')
  stage = once(stage, 'dispose() {\n\t\t\tactive = false;', 'dispose() {\n\t\t\tcancelMoonfallUpdate();\n\t\t\tactive = false;')
  // 光层的线段使用投影后的屏幕坐标。纯色方端线用旋转矩形绘制，随后还原像素缩放。
  // 渐变仍沿原坐标描边。中等线宽按端帽面积差内缩，超过 4 像素时只处理长宽比至少 8 的线。
  const draw = 'stroke(a[0], a[1], b[0], b[1], w, col);'
  return once(stage, draw, `if (c === light && unit * dpr >= 480 && w > 0 && w * dpr <= 6) {
          const dx = b[0] - a[0], dy = b[1] - a[1];
          const d2 = dx * dx + dy * dy;
          const thin = w * dpr <= 2;
          if (thin ? d2 > 0 : d2 >= (w * dpr <= 4 ? 16 : 64) * w * w) {
              const len = Math.sqrt(d2);
              const inset = thin ? 0 : (1 - Math.PI / 4) * w / (2 * len);
              if (typeof col === "string") {
                  const ux = dx / len, uy = dy / len;
                  const cap = w * .5 - len * inset;
                  c.fillStyle = col;
                  c.setTransform(dpr * ux, dpr * uy, -dpr * uy, dpr * ux, dpr * a[0], dpr * a[1]);
                  c.fillRect(-cap, -w * .5, len + 2 * cap, w);
                  c.setTransform(dpr, 0, 0, dpr, 0, 0);
                  return;
              }
              c.lineCap = "square";
              stroke(a[0] + dx * inset, a[1] + dy * inset, b[0] - dx * inset, b[1] - dy * inset, w, col);
              c.lineCap = "round";
              return;
          }
      }
      ${draw}`)
}

function community(code, path) {
  if (/\/(?:candy-flight|huayu|moonfall|pixel-journey|signal-channel|zhaixing)\/client\.mjs$/.test(path)) {
    if (!code.includes("document.fonts.addEventListener('loadingdone', onFonts)") ||
        !code.includes("document.fonts.removeEventListener('loadingdone', onFonts)"))
      throw Error('Font invalidation changed in ' + path)
    let next = once(code, 'if (document.fonts?.ready) {',
      'if (!document.fonts?.addEventListener && document.fonts?.ready) {')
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
  if (path.endsWith('/zichao/stage.mjs')) {
    // 检查器的读取函数引用整个舞台及仍活动的后处理上下文。旧实例淡出前检查器可能已归新实例所有。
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
        return angle;`)
    return once(next, 'world.draw(score(input.positionMs, input.energy, input.cover ?? null));',
      'return world.draw(score(input.positionMs, input.energy, input.cover ?? null));')
  }
}

export function adaptVisualizerStartup(source, filename) {
  const path = filename.replaceAll('\\', '/')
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
  if (path.endsWith('/mods/visualizer52hz/vendor/pixi.min.mjs')) return minifiedPrecision(source)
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
  if (path.endsWith('/machi/createMachiRuntime.ts'))
    return once(source, 'stepMachiDegrade(this.degradeState, this.frameTimes)',
      'stepMachiDegrade(this.degradeState, this.frameTimes, frameRate)')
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
  // 星潮换行时同步刷新参数，动画交给同一帧回调绘制。静态模式没有持续帧，仍立即更新。
  if (path.endsWith('/community/stardrift/client.mjs'))
    return once(source, '        draw();', '        if (ctx.staticMode) draw();')
  if (path.endsWith('/signal-channel/vendor/signal-engine.mjs') && this?.emitFile)
    source = emitSignalAssets(source, asset => this.emitFile(asset))
  if (path.endsWith('/community/huajian/vendor/pixi.min.mjs')) return pixi(source)
  if (path.endsWith('/community/huajian/client.mjs')) return client(source.replaceAll('\r\n', '\n'))
  return community(source.replaceAll('\r\n', '\n'), path)
}
