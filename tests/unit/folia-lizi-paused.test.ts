import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Script, runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const rain = 'lizi-552-rainpavilion'
const highway = 'lizi-559-highway'
const plugin = '../../third-party/folia/build-renderer.mjs'

async function stage(id: string) {
  const { default: make } = await import(plugin)
  const path = resolve('third-party/folia/mods/lizi', id, 'stage.mjs')
  const raw = readFileSync(path, 'utf8')
  const transform = (source: string) => make().transform(source, path) as string
  const code = transform(raw)
  const html = JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, '')) as string
  return { html, transform, raw }
}

// 运行打包钩子产出的舞台帧入口，绘制主体替换为计数器，保留暂停分支及其调度。
function simulate(html: string, software?: boolean) {
  const start = html.indexOf('var lmPausedDraw =')
  const code = html.slice(start, html.indexOf('  try {', start))
  const events: Record<string, (event?: unknown) => void> = {}
  const queue: Array<(time: number) => void> = []
  const calls: number[] = []
  const S = { playing: false, t: 2.5 }
  const parent = {}
  const state = {
    S, parent, calls, lastNow: 0, GL_OK: true, sceneReady: true,
    performance: { now: () => 0 },
    window: {
      __lmSoftwarePlayback: software,
      addEventListener(type: string, handler: typeof events[string]) { events[type] = handler }
    },
    requestAnimationFrame(fn: typeof queue[number]) { queue.push(fn) }
  }
  runInNewContext(code + '  calls.push(S.t); requestAnimationFrame(frame);\n}\nframe(0)', state)
  function step(count = 1) {
    for (let i = 0; i < count; i++) {
      expect(queue).toHaveLength(1)
      queue.shift()!(state.lastNow + 50)
    }
  }
  function message(type: string, source = parent) {
    events.message!({ source, data: { __c100: 1, type } })
  }
  return { step, state, events, calls, message, S }
}

it('雷暴在 Three 或内置二维画面出帧后才解除等待，软件模式减少云层计算并补齐暂停字形', async () => {
  const id = 'lizi-542-thunderhead'
  const { html, raw, transform } = await stage(id)
  const scripts = Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))
  const text = scripts.find(r => r[1]?.includes('lmPainted'))![1]!
  new Script(text)
  const quality = text.slice(text.indexOf('var QCFG ='), text.indexOf('function resize2D'))
  const probe = (lmPausedDraw: boolean) => runInNewContext(quality + '\n[qualityCfg().steps, qualityPR()]',
    { lmPausedDraw, window: { devicePixelRatio: 2 }, CFG: { quality: 'high' } })
  expect(probe(true)).toEqual([56, 0.5])
  expect(probe(false)).toEqual([84, 2])
  expect(text).toContain('if (!lmPausedDraw) renderGL(0.016)')
  expect(text).toContain('lmPausedDraw && !S.playing ? 1.15 : g.age + dt')
  expect(() => transform(raw.replace('qualityCfg().march', 'other'))).toThrow('绘制锚点')
  const signal = text.slice(text.indexOf('    if (gfx.ok) renderGL(dt);'), text.indexOf('    drawBolts(dt);', text.indexOf('    if (gfx.ok) renderGL(dt);')))
  const postMessage = vi.fn()
  const state = {
    lmPainted: false, hasInit: false, lmPausedDraw: null, dt: 0, parent: { postMessage },
    renderGL() {}, drawFallback() {},
    gfx: { ok: true, fallback: false, renderer: { info: { render: { calls: 1 } }, getContext: () => ({ isContextLost: () => false }) } }
  }
  runInNewContext(signal, state)
  state.hasInit = true
  state.gfx.renderer.info.render.calls = 0
  runInNewContext(signal, state)
  expect(postMessage).not.toHaveBeenCalled()
  state.gfx.renderer.info.render.calls = 1
  runInNewContext(signal, state)
  runInNewContext(signal, state)
  expect(postMessage).toHaveBeenCalledOnce()
  runInNewContext(signal, { ...state, lmPainted: false, gfx: { ok: false, fallback: true } })
  expect(postMessage).toHaveBeenCalledTimes(2)
})

it.each([rain, highway])('%s 软件绘制积压时只保留最新定位，退出后释放原栅栏', async id => {
  const { html } = await stage(id)
  const start = html.indexOf('var lmPausedDraw =')
  const code = html.slice(start, html.indexOf('function frame(now)', start))
  const events: Record<string, () => void> = {}
  const admit = runInNewContext(code + '\nlmPausedDraw', { window: {
    __lmSoftwarePlayback: true, addEventListener(name: string, handler: () => void) { events[name] = handler }
  } })
  let busy = true
  const gl = { SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, fenceSync: () => ({}),
    clientWaitSync: vi.fn(() => busy ? 2 : 3), flush: vi.fn(), deleteSync: vi.fn(), isContextLost: () => false }
  const renderer = { getContext: () => gl }
  expect(admit({ t: 1 }, true)).toBe(true)
  admit.submitted(renderer)
  expect(admit({ t: 3 }, true)).toBe(false)
  expect(gl.clientWaitSync).toHaveBeenCalledWith({}, 0, 0)
  busy = false
  expect(admit({ t: 4 }, true)).toBe(true)
  expect(admit({ t: 4 }, true)).toBe(false)
  admit.submitted(renderer)
  events.pagehide!()
  events.pagehide!()
  expect(gl.deleteSync).toHaveBeenCalledTimes(2)
  expect(html).toContain('lmPausedDraw.submitted(renderer)')
})

it.each([rain, highway, 'lizi-563-arcade'])('%s 软件后端暂停只补绘变化，播放和初始化不中断调度', async id => {
  const { html, raw, transform } = await stage(id)
  new Script(html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>')))
  expect(() => transform(raw.replace('function frame(now){', 'function other(now){'))).toThrow('绘制锚点')
  const { step, state, events, calls, message, S } = simulate(html, true)
  message('tick')
  message('init', {})
  step(30)
  expect(calls).toEqual([2.5])
  expect(state.lastNow).toBe(1500)
  S.t = 5
  step(3)
  expect(calls).toEqual([2.5, 5])
  for (const event of ['init', 'kw', 'setting', 'resize', 'pointermove', 'webglcontextrestored']) {
    const before = calls.length
    for (let i = 0; i < 3; i++) {
      if (events[event]) events[event]!()
      else message(event)
    }
    step(3)
    expect(calls.length).toBe(before + 1)
  }
  S.playing = true
  step(3)
  S.playing = false
  step(3)
  expect(calls).toHaveLength(12)
  const ready = id === rain ? 'GL_OK' : 'sceneReady'
  state[ready] = false
  step(2)
  state[ready] = true
  step(3)
  expect(calls).toHaveLength(15)
  for (const mode of [false, undefined]) {
    const native = simulate(html, mode)
    native.step(3)
    expect(native.calls).toHaveLength(4)
    expect(native.events).toEqual({})
  }
})

it.each([rain, highway])('%s 暂停定位首帧即完整显示歌词，恢复播放后不会重新淡入', async id => {
  const { html } = await stage(id)
  const start = html.indexOf('if (lmPausedDraw && !S.playing) ' + (id === rain ? 'lyricMeta.born' : 'e.born'))
  const body = html.slice(start, html.indexOf(';', html.indexOf(';', start) + 1) + 1)
  const code = body + (id === rain ? '\nfade' : '\nMath.min(1, age)')
  const state = {
    S: { playing: false }, lmPausedDraw: false, AT: 10, now: 10000,
    lyricMeta: { born: 10 }, e: { born: 10000 },
    clamp: (x: number) => Math.min(1, Math.max(0, x))
  }
  expect(runInNewContext(code, state)).toBe(0)
  state.lmPausedDraw = true
  expect(runInNewContext(code, state)).toBe(1)
  state.S.playing = true
  expect(runInNewContext(code, state)).toBe(1)
})

it.each([rain, highway])('%s 首帧编译不提前放行，换词后跳过已释放的材质', async id => {
  const { html } = await stage(id)
  const from = html.indexOf('var lmPrograms = null;')
  const block = html.slice(from, html.indexOf('var readySent = false,', from))
  let ready = false, linked = true, lost = false
  const targets: unknown[] = [], reads: boolean[] = [], compiled: string[] = []
  const debug = { checkShaderErrors: true }
  const gl = { isContextLost: () => lost, LINK_STATUS: 1, getProgramParameter: () => linked }
  const program = () => ({
    program: {}, isReady: () => ready, getUniforms() { reads.push(debug.checkShaderErrors) }
  })
  const programs = [program(), { program: null }, program()]
  const renderer = {
    debug, info: { programs }, getContext: () => gl,
    compile(scene: string) { compiled.push(scene) }, setRenderTarget(target: unknown) { targets.push(target) }
  }
  const scope = {
    renderer, scene: 'main', camera: {}, rt: 'color', postScene: 'post', postCam: {}, S: {},
    lmPausedDraw: () => true, performance: { now: () => 0 }
  }
  const poll = runInNewContext(block + '\nlmLinked', scope)
  expect(poll()).toBe(false)
  expect(compiled).toEqual(id === rain ? ['main'] : ['main', 'post'])
  expect(targets).toEqual([id === rain ? null : 'color', null])
  expect(poll()).toBe(false)
  ready = true
  lost = true
  expect(poll()).toBe(false)
  lost = false
  expect(poll()).toBe(true)
  expect(poll()).toBe(true)
  expect(reads).toEqual([false, false])
  expect(debug.checkShaderErrors).toBe(true)
  linked = false
  const other = runInNewContext(block + '\nlmLinked', scope)
  other()
  expect(other()).toBe(true)
  expect(reads).toEqual([false, false, true, true])
  expect(runInNewContext(block + '\nlmLinked()', { lmPausedDraw: null })).toBe(true)
})

it('烟雨江南软件后端逐段补足远景，沿用场景位移并在上下文丢失后停止', async () => {
  const { html } = await stage(rain)
  const from = html.indexOf('function buildChunks(){')
  const to = html.indexOf('\n}', html.indexOf('function lmExtendChunk(){', from)) + 2
  const chunks: Array<{parent: {position: {z: number}}}> = []
  const queue: Array<() => void> = []
  let dirty = 0, lost = false
  const effects: string[] = []
  const frame = {
    buildRings: () => effects.push('rings'), buildWakes: () => effects.push('wakes'),
    buildMist: () => effects.push('mist'), buildRain: () => effects.push('rain'),
    buildBirds: () => effects.push('birds'),
    chunks, CHUNK: 26, PERIOD: 104, CAM_Z: 5, NCHUNK: 4, S: {},
    renderer: { getContext: () => ({ isContextLost: () => lost }) },
    requestAnimationFrame: (callback: () => void) => queue.push(callback),
    lmPausedDraw: () => { dirty++ },
    buildChunk: (id: number) => chunks.push({ parent: { position: { z: -26 * id } } })
  }
  const extend = runInNewContext(html.slice(from, to) + '\nbuildChunks(); lmExtendChunk', frame)
  expect(chunks).toHaveLength(1)
  expect(effects).toEqual([])
  chunks[0]!.parent.position.z = 2
  extend()
  expect(chunks[1]!.parent.position.z).toBe(-24)
  expect(effects).toEqual(['rings', 'wakes'])
  queue.shift()!()
  expect(chunks[2]!.parent.position.z).toBe(-50)
  expect(effects).toEqual(['rings', 'wakes', 'mist', 'rain'])
  queue.shift()!()
  expect(chunks[3]!.parent.position.z).toBe(-76)
  expect(effects).toEqual(['rings', 'wakes', 'mist', 'rain', 'birds'])
  expect(dirty).toBe(3)
  expect(queue).toHaveLength(0)
  chunks.pop()
  lost = true
  extend()
  expect(chunks).toHaveLength(3)
  const hardware: typeof chunks = []
  runInNewContext(html.slice(from, to) + '\nbuildChunks()', {
    ...frame, lmPausedDraw: null, buildChunk: () => hardware.push(chunks[0]!)
  })
  expect(hardware).toHaveLength(4)
  const scene = html.slice(html.indexOf('  buildWater();'), html.indexOf('  buildHud();'))
  const init = runInNewContext('(lmPausedDraw) => { ' + scene + ' }', { ...frame, buildWater() {} })
  effects.length = 0
  init(true)
  expect(effects).toEqual([])
  init(null)
  expect(effects).toEqual(['rings', 'wakes', 'mist', 'rain', 'birds'])
})

it('内嵌公路已有尺寸就加载，零尺寸待布局完成，迟到通知不重复挂载', async () => {
  const { default: make } = await import(plugin)
  const path = resolve('third-party/folia/mods/lizi', highway, 'client.mjs')
  const code = make().transform(readFileSync(path, 'utf8'), path) as string
  const start = code.indexOf('const attach = () =>')
  const end = code.indexOf('    attach();', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  for (const width of [0, 350]) {
    let resize!: () => void
    const frame = { parentNode: null as unknown, srcdoc: '' }
    const root = { clientWidth: width, clientHeight: 200, isConnected: true,
      appendChild: vi.fn(() => { frame.parentNode = true }) }
    runInNewContext(code.slice(start, end) + 'attach()', {
      root, frame, html: '页面',
      ResizeObserver: class {
        constructor(fn: () => void) { resize = fn }
        observe() {}
        disconnect() {}
      }
    })
    expect(frame.srcdoc).toBe(width ? '页面' : '')
    root.clientWidth = 350
    resize()
    resize()
    expect(root.appendChild).toHaveBeenCalledOnce()
    expect(frame.srcdoc).toBe('页面')
  }
})

it('烟雨江南河岸移近时恢复全部静态体素，每个实例保留自己的颜色与变换', async () => {
  const { html } = await stage(rain)
  const start = html.indexOf('function prepareRiverBank(')
  const stop = html.indexOf('function buildChunk(id)', start)
  expect(start).toBeGreaterThan(0)
  expect(stop).toBeGreaterThan(start)
  const prepare = runInNewContext(html.slice(start, stop) + 'prepareRiverBank')
  const matrices = new Float32Array(48)
  for (const [i, edge] of [0.1, 0.6, 0.35].entries()) {
    matrices[i * 16 + 5] = edge
    matrices[i * 16 + 12] = i
  }
  const tints = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8])
  const mesh = { count: 3, instanceMatrix: { array: matrices }, instanceColor: { array: tints } }
  const batch = { mesh, detail: vi.fn() }
  prepare(batch)
  batch.detail(58)
  expect(mesh.count).toBe(1)
  batch.detail(32)
  expect(mesh.count).toBe(2)
  batch.detail(2)
  expect(mesh.count).toBe(3)
  expect([matrices[12], matrices[28], matrices[44]]).toEqual([1, 2, 0])
  expect([...tints]).toEqual([3, 4, 5, 6, 7, 8, 0, 1, 2])
})

it.each([true, false])('公路软件模式 %s 只在真实场景绘制后分批补入远景，暂停和释放均有边界', async software => {
  const { html } = await stage(highway)
  const start = html.indexOf('  if (lmPausedDraw) {\n    buildSky();')
  expect(start).toBeGreaterThan(0)
  const scene = html.slice(start, html.indexOf('  buildHood();', start))
  const extend = html.slice(html.indexOf('var lmRoadPart ='), html.indexOf('function buildSky(){'))
  const queue: Array<() => void> = []
  const draws: string[] = []
  const layers = ['Sky', 'Stars', 'Sun', 'Mountains', 'Road', 'SideRails', 'Pylons', 'Gantries']
  let dirty = 0, lost = false
  const next = runInNewContext(extend + scene + '\nlmExtendRoad', {
    lmPausedDraw: software ? () => { dirty++ } : null, S: {},
    renderer: { getContext: () => ({ isContextLost: () => lost }) },
    requestAnimationFrame: (callback: () => void) => queue.push(callback),
    ...Object.fromEntries(layers.map(layer => ['build' + layer, () => draws.push(layer)]))
  })
  expect(draws).toEqual(software ? ['Sky', 'Sun', 'Road'] : layers)
  lost = true
  next()
  expect(queue).toHaveLength(0)
  lost = false
  next()
  if (software) {
    expect(draws.at(-1)).toBe('Mountains')
    queue.shift()!()
    expect(draws.at(-1)).toBe('SideRails')
    queue.shift()!()
  }
  next()
  expect(dirty).toBe(software ? 3 : 0)
  expect(queue).toHaveLength(0)
  expect(draws.sort()).toEqual(layers.sort())
})

it.each([rain, highway])('%s 在离开文档时释放资源，缓存的页面保留，软件绘制避免同步丢弃上下文', async id => {
  const { html } = await stage(id)
  const start = html.indexOf('window.addEventListener("pagehide", function(event){')
  expect(start).toBeGreaterThan(0)
  const hook = html.slice(start, html.indexOf('\n});', start) + 4)
  for (const software of [false, true]) {
    const renderer = { dispose: vi.fn(), forceContextLoss: vi.fn() }
    const register = vi.fn()
    runInNewContext(hook, {
      renderer, window: { addEventListener: register }, lmPausedDraw: software ? () => true : null
    })
    const onHide = register.mock.calls[0]![1]
    onHide({ persisted: true })
    expect(renderer.dispose).not.toHaveBeenCalled()
    expect(renderer.forceContextLoss).not.toHaveBeenCalled()
    onHide({ persisted: false })
    expect(renderer.dispose).toHaveBeenCalledOnce()
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(software ? 0 : 1)
  }
})

it.each([true, false])('软件模式 %s 下烟雨江南保留完整拼接，公路初次绘制与缩放倍率一致', async software => {
  const window = { __lmSoftwarePlayback: software, devicePixelRatio: 2 }
  const { html } = await stage(rain)
  const line = html.match(/var CHUNK = [^;]+;/)![0]
  expect(runInNewContext(line + ' PERIOD / CHUNK', { window })).toBe(software ? 4 : 5)
  const road = (await stage(highway)).html
  const ratios: number[] = []
  const renderer = { setPixelRatio(x: number) { ratios.push(x) } }
  const lmPausedDraw = software ? () => true : null
  const rainRatio = html.match(/renderer\.setPixelRatio\([^;]+;/)![0]
  runInNewContext(rainRatio, { renderer, window, lmPausedDraw })
  expect(ratios).toEqual([software ? 0.75 : 1])
  ratios.length = 0
  const calls = road.match(/renderer\.setPixelRatio\([^;]+;/g)!
  runInNewContext(calls.join('\n'), { renderer, window, lmPausedDraw })
  expect(ratios).toEqual(software ? [0.5, 0.5] : [2, 2])
  ratios.length = 0
  runInNewContext(calls.join('\n'), { renderer, window: { ...window, navigator: { hardwareConcurrency: 4 } }, lmPausedDraw })
  expect(ratios).toEqual(software ? [0.375, 0.375] : [2, 2])
  const antialias = road.match(/canvas: cv, antialias: ([^,]+), alpha:/)![1]!
  expect(runInNewContext(antialias, { lmPausedDraw })).toBe(!software)
})
