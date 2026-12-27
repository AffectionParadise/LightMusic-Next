import { fileURLToPath } from 'node:url'

const programs = JSON.stringify(fileURLToPath(new URL('./huajianPrograms.ts', import.meta.url)).replaceAll('\\', '/'))

// Local adaptation of the bundled PIXI build. Keep the matching strict: a
// vendor update must not silently replace only half of a WebGL lifetime.
function once(code, from, to) {
  if (code.split(from).length !== 2) throw Error('Folia renderer changed at ' + from.slice(0, 52))
  return code.replace(from, () => to)
}

function pixi(source) {
  // The tiny multiply support probe reads its result back immediately. Keep
  // both its sources and its destination on CPU, not the renderer canvases.
  const probe = 'createCanvas(6,1)'
  if (source.split(probe).length !== 3) throw Error('PIXI blend probe changed')
  let code = once(source, probe + ',e=t.getContext("2d")', probe + ',e=t.getContext("2d",{willReadFrequently:true})')
  code = once(code, probe + '.getContext("2d")', probe + '.getContext("2d",{willReadFrequently:true})')

  // Separate link submission from uniform/attribute reflection. Use PIXI's
  // own shader factories, transform-feedback options and program keys.
  code = once(code, 'function Zy(r,t){const e=Ph(', 'function linkEarly(r,t){const e=Ph(')
  code = once(code, 'r.linkProgram(i),r.getProgramParameter(i,r.LINK_STATUS)',
    'bindInputs(r,i,t.vertex);r.linkProgram(i);return {e,s,i}}function Zy(r,t){const {e,s,i}=claim(r,t)??linkEarly(r,t);r.getProgramParameter(i,r.LINK_STATUS)')
  // Assign attribute locations before linking. Verify them against the active
  // attributes before skipping PIXI's second link. Unused attributes or explicit
  // layouts still follow the vendor path.
  code = once(code, 'if(e){n.sort((o,a)=>o>a?1:-1);',
    'if(e&&!matchesInputs(r,n)){n.sort((o,a)=>o>a?1:-1);')
  code = once(code, 'contextChange(t){this._gl=t,this._programDataHash=',
    'contextChange(t){discard(this._gl);this._gl=t,this._programDataHash=')
  code = once(code, 'destroy(){for(const t of Object.keys(this._programDataHash))',
    'destroy(){discard(this._gl);for(const t of Object.keys(this._programDataHash))')
  // GLSL ES 1.00 cannot declare uniform blocks. Even asking their count
  // in a WebGL2 context can synchronously wait for the GPU process.
  code = once(code, 't._uniformBlockData=Vy(i,r)', 't._uniformBlockData=usesBlocks(t)?Vy(i,r):{}')
  return code + '\n' + `
import { bindInputs, matchesInputs, primePrograms, claim, discard, usesBlocks } from ${programs}

export function primeHuajian(renderer, filter) {
  return primePrograms(renderer.gl, () => {
    // Same shared shader and sampler count as DefaultBatcher.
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
  // Submit the shared programs before planning the song and preparing gradients,
  // then paint real lyrics instead of rendering an empty post-processing pass.
  code = once(code, 'const post = createPost();', '')
  code = once(code, 'const handle = director.attach({',
    'const post = createPost();\n            const prepared = PIXI.primeHuajian(app.renderer, post.filter);\n            const handle = director.attach({')
  // Let the previous scene paint between PIXI initialization and planning.
  code = once(code, '            if (disposed) {', '            await new Promise(resolve => setTimeout(resolve, 0));\n            if (disposed) {')
  code = once(code, `// Compile the post pass now, while the song is changing anyway: a shader compiled at the first
            // transition would stall that frame.
            post.set({rgb: 0.001});
            app.render();
            post.set({});`, 'let ready = false, announceFrame = true;')
  // The original budget took effect one frame late and clamped zero to
  // 20%. A still preview might never receive that next frame. A zero cap
  // makes put() skip even spark bursts and commit() clears both old layers.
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
  // renderFrame can skip a paused frame or recover from a drawing error.
  // Only hand over the visible layer after PIXI actually submits its draw.
  code = once(code, 'app.render();', `app.render();
                if (announceFrame) {
                    announceFrame = false;
                    host.removeAttribute('data-folia-initializing');
                    host.dispatchEvent(new Event('lm-first-draw', {bubbles: true}));
                }`)
  code = once(code, 'const offFrame = ctx.onFrame(frame);', 'const offFrame = ctx.onFrame(() => { if (ready) frame(); });')
  // Register the disposer first. Do not wait forever on a broken driver, or
  // issue a status query after unmount. This also paints paused previews.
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

// These six clients already listen to FontFaceSet.loadingdone. Also
// invalidating on fonts.ready rebuilds the whole scene on every mount,
// even when the fonts were loaded before the user opened the player.
function community(code, path) {
  if (/\/(?:candy-flight|huayu|moonfall|pixel-journey|signal-channel|zhaixing)\/client\.mjs$/.test(path)) {
    if (!code.includes("document.fonts.addEventListener('loadingdone', onFonts)") ||
        !code.includes("document.fonts.removeEventListener('loadingdone', onFonts)"))
      throw Error('Font invalidation changed in ' + path)
    let next = once(code, 'if (document.fonts?.ready) {',
      'if (!document.fonts?.addEventListener && document.fonts?.ready) {')
    if (path.endsWith('/signal-channel/client.mjs')) {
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
    // The inspector's getters close over the entire stage, including the
    // still-live post-processing context. A later mount can own the inspector
    // before the outgoing one finishes its fade.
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
    // The camera needs all cue times but only the visible neighbourhood needs
    // glyph measurement and collision placement. Both placement paths copy
    // token order and timing verbatim. Preserve the per-line random seed.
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
  // Only the small per-glyph mask is read back. Keep the display, bloom
  // and sky surfaces eligible for GPU acceleration at the selected quality.
  if (path.endsWith('/moonfall/vendor/moonfall-engine.mjs')) {
    const next = once(code, 'function canvas(w, h) {', 'function canvas(w, h, read = false) {')
    const mask = once(once(next, 'return s.getContext("2d");',
      'return s.getContext("2d", read ? {willReadFrequently:true} : undefined);'),
      'const stencil = canvas(144, 144);', 'const stencil = canvas(144, 144, true);')
    // Thousands of round ends on individual hairlines force Skia down a
    // costly path. Keep the same length and width with projecting caps at
    // <= 1 physical pixel radius. Keep dots, arcs and wide strokes round.
    // In small previews the same lines overlap too densely for this shortcut.
    const draw = 'stroke(a[0], a[1], b[0], b[1], w, col);'
    return once(mask, draw, `if (c === light && unit * dpr >= 480 && w > 0 && w * dpr <= 2 &&
            (a[0] !== b[0] || a[1] !== b[1])) {
            c.lineCap = "square";
            ${draw}
            c.lineCap = "round";
        } else ${draw}`)
  }
  if (path.endsWith('/signal-channel/vendor/signal-engine.mjs')) {
    // A full scene.compile() here builds a second set of variants before
    // the world has applied its lighting, alpha and post-processing settings.
    // Use the first real render lists, with their actual targets and lights.
    let next = once(code, 'if (object.layers.test(camera.layers)) renderObject(object, scene, camera, geometry, material, group);',
      `if (!object.layers.test(camera.layers)) continue;
                if (_this.lmPending) {
                    prepareMaterial(material, scene, object);
                    _this.lmPending.add(properties.get(material).currentProgram);
                } else renderObject(object, scene, camera, geometry, material, group);`)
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
  // A Folium mod is not a React component and cannot call useFirstFrameDrawn.
  // Bridge its first draw into Folia's crossfade. Give asynchronous shader
  // preparation the same deadline as StageReady. Other styles are untouched.
  if (path.endsWith('/styleTransition/VisualizerStyleTransition.tsx')) {
    const next = once(source, 'onStart(waitingKey), FIRST_FRAME_LIMIT_MS);',
      "onStart(waitingKey), mode === 'mod:signal-channel:signal-channel' || mode === 'mod:huajian:stage' ? 4200 : FIRST_FRAME_LIMIT_MS);")
    return once(next, 'if (!claimed.current && startsRef.current) onStart(key);',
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
  if (!path.includes('/mods/community/')) return
  if (path.endsWith('/community/huajian/vendor/pixi.min.mjs')) return pixi(source)
  if (path.endsWith('/community/huajian/client.mjs')) return client(source.replaceAll('\r\n', '\n'))
  return community(source.replaceAll('\r\n', '\n'), path)
}
