import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const startup = '../../src/folia/visualizerStartup.mjs'
const file = 'third-party/folia/mods/community/moonfall/vendor/moonfall-engine.mjs'

async function engine() {
  const { adaptVisualizerStartup } = await import(startup)
  return adaptVisualizerStartup(readFileSync(file, 'utf8'), file)
}

// 直接运行内置客户端的挂载与事件路径，只替换画布引擎，核对送达引擎的时间与输入。
async function mountedMoon(staticMode = false) {
  const { adaptVisualizerStartup } = await import(startup)
  const client = 'third-party/folia/mods/community/moonfall/client.mjs'
  const source = adaptVisualizerStartup(readFileSync(client, 'utf8'), client)
  const start = source.indexOf('const read = ')
  const end = source.indexOf('export default function activate')
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const update = vi.fn()
  const engine = { update, setSettings: vi.fn(), setFont: vi.fn(), dispose: vi.fn() }
  const noop = () => {}
  const mount = runInNewContext(source.slice(start, end) + 'mountMoonfall', {
    document: { createElement: () => ({ style: {}, remove: noop }) },
    createMoonfallEngine: () => engine, optionsOf: (settings: object) => settings,
    keywordColorRanges: () => [], wordColorsOf: (theme: { colors: string[] }) => theme.colors,
    wordColorsKeyOf: JSON.stringify
  })
  const data = { time: 3.99, paused: false, title: 'A', font: 'Sans', size: 1, showText: true,
    cover: '', colors: [] as string[] }
  let frame = noop, change = noop
  const close = mount({ theme: { resolveFontStack: () => data.font } }, { appendChild: noop }, {
    staticMode, staticLineIndex: 0, get song() { return data }, lines: [{ fullText: 'A', startTime: 4, endTime: 6 }],
    getTheme: () => data, getDisplay: () => data, getSettings: () => ({ size: data.size }),
    getCoverUrl: () => data.cover, lyricTime: { get: () => data.time }, isPaused: () => data.paused,
    onFrame(cb: typeof noop) { frame = cb; return noop },
    onChange(cb: typeof noop) { change = cb; return noop },
    onResize: () => noop
  })
  return { update, data, change, frame, close }
}

it('换行通知不会在刚绘制的播放帧后重复提交，下一帧仍读取最新时间', async () => {
  const { data, update, change, frame, close } = await mountedMoon()
  data.time = 4
  change()
  change()
  expect(update).toHaveBeenCalledTimes(1)
  data.time = 4.0625
  frame()
  expect(update.mock.calls.map(args => args[0])).toEqual([3990, 4062.5])
  for (const time of [2, 8]) {
    data.time = time
    change()
  }
  data.paused = true
  change()
  data.time = 8.01
  change()
  data.paused = false
  change()
  close()
  change()
  frame()
  expect(update.mock.calls.slice(2).map(args => args.slice(0, 2))).toEqual([
    [2000, true], [8000, true], [8000, false], [8010, false], [8010, true]
  ])
})

it('同一时刻改参数、封面、字体、歌曲、关键词或恢复显示不能被换行去重吞掉', async () => {
  const { data, update, change, close } = await mountedMoon()
  for (const patch of [{ size: 2 }, { cover: 'B' }, { font: 'Serif' }, { title: 'B' }, { colors: ['red'] }]) {
    Object.assign(data, patch)
    change()
    change()
  }
  expect(update).toHaveBeenCalledTimes(6)
  data.showText = false
  change()
  data.showText = true
  change()
  expect(update).toHaveBeenCalledTimes(7)
  close()
  const still = await mountedMoon(true)
  still.change()
  expect(still.update.mock.calls.map(args => args.slice(0, 2))).toEqual([[5950, false], [5950, false]])
  still.close()
})

it('月落星阶的渐变只裁掉同侧离屏的面，保留穿越视口和抗锯齿边缘', async () => {
  const code = await engine()
  const start = code.indexOf('function faceVisible(')
  const end = code.indexOf('function drawTread(', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const visible = runInNewContext(code.slice(start, end) + 'faceVisible', { W: 100, H: 60, dpr: 2 })
  const face = (x: number, y: number, width: number, height: number) =>
    visible([x, y], [x + width, y], [x + width, y + height], [x, y + height])
  expect(face(-10, -10, 120, 80)).toBe(true)
  expect(face(-5, 20, 4, 5)).toBe(true)
  expect(face(101, 20, 6, 5)).toBe(true)
  expect(face(50, -5, 4, 4)).toBe(true)
  expect(face(50, 61, 4, 4)).toBe(true)
  expect(face(-5, 20, 3, 5)).toBe(false)
  expect(face(102, 20, 5, 5)).toBe(false)
  expect(face(50, -5, 4, 3)).toBe(false)
  expect(face(50, 62, 4, 5)).toBe(false)
})

it('月落星阶用同一像素坐标系绘制斜线，保留原端点覆盖面积并还原变换', async () => {
  const code = await engine()
  const start = code.indexOf('function segment(a, b, w, col)')
  const end = code.indexOf('function grad(', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const ctx = { fillRect: vi.fn(), setTransform: vi.fn(), lineCap: 'round', fillStyle: '' }
  const stroke = vi.fn()
  const draw = (unit: number) => runInNewContext(code.slice(start, end) + '\nsegment', {
    W: 960, H: 600, dpr: 2, unit, light: ctx, c: ctx, stroke
  })
  const line = draw(600)
  const color = 'rgba(255,220,135,0.6)'
  line([16, 12], [46, 52], 2, color)
  expect(ctx.setTransform.mock.calls).toEqual([[1.2, 1.6, -1.6, 1.2, 32, 24], [2, 0, 0, 2, 0, 0]])
  expect(ctx.fillStyle).toBe(color)
  const [x, y, width, height] = ctx.fillRect.mock.calls[0]
  expect(x).toBeCloseTo(-Math.PI / 4)
  expect([y, height]).toEqual([-1, 2])
  expect(width * height).toBeCloseTo(50 * 2 + Math.PI)
  line([44, 25], [44, 8], 1, color)
  expect(ctx.fillRect).toHaveBeenLastCalledWith(-0.5, -0.5, 18, 1)
  expect(stroke).not.toHaveBeenCalled()

  // 小预览、极短线、粗线、重合端点与渐变色都保留各自的描边路径。
  draw(180)([0, 0], [60, 0], 1, color)
  line([0, 1], [3, 1], 2, color)
  line([0, 0], [120, 0], 5, color)
  line([0, 0], [0, 0], 1, color)
  const gradient = {}
  line([1, 2], [63, 2], 1, gradient)
  expect(stroke).toHaveBeenCalledTimes(5)
  expect(stroke).toHaveBeenLastCalledWith(1, 2, 63, 2, 1, gradient)
  expect(ctx.lineCap).toBe('round')
  expect(ctx.fillRect).toHaveBeenCalledTimes(2)
})

it('被打断的过渡只释放过期图层，复用月面时旧天空仍立即回收', async () => {
  const code = await engine()
  const start = code.indexOf('function releaseFade()')
  const end = code.indexOf('let mix = 1;', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  const moon = { width: 360 }
  const old = { width: 1920 }
  const sky = { canvas: { width: 1920 } }
  const halo = { width: 96 }
  const halos = new Map([['gold', halo]])
  const layers = { moon, sky, halos, fade: { sky: old, moon } }
  const methods = runInNewContext(code.slice(start, end) + '\n;({ releaseFade, releaseHalos })', layers)
  methods.releaseFade()
  methods.releaseFade()
  expect([old.width, moon.width, sky.canvas.width]).toEqual([0, 360, 1920])
  const prior = { width: 360 }
  layers.fade = { sky: sky.canvas, moon: prior }
  methods.releaseFade()
  expect([prior.width, sky.canvas.width]).toEqual([0, 1920])
  methods.releaseHalos()
  expect(halo.width).toBe(0)
  expect(halos.size).toBe(0)
})


async function setupPaint() {
  const code = await engine()
  const start = code.indexOf('let paintedAt = null, queuedUpdate = 0, pendingPaint = 0, latestUpdate;')
  const body = code.indexOf('if (draft) {', start)
  expect(start).toBeGreaterThan(0)
  expect(body).toBeGreaterThan(start)
  const deactivate = code.match(/deactivate\(\) \{[\s\S]*?controls\.cancelDrag\(\);/)
  const dispose = code.match(/dispose\(\) \{\n\s*cancelMoonfallUpdate\(\);[\s\S]*?controls\.dispose\(\);/)
  expect(deactivate).not.toBeNull()
  expect(dispose).not.toBeNull()
  const callbacks = new Map<number, () => void>()
  const timers = new Map<number, () => void>()
  let ticket = 0
  const drawn: unknown[][] = []
  const doc = { timeline: { currentTime: 10 } }
  const runtime = runInNewContext(code.slice(start, body) + `
    onDraw([position, playing, lines, first, title, cover, pulse, interpolateHostTime]);
    paintedAt = paintTime;
  }
  const methods = {
    ${deactivate![0]} },
    ${dispose![0]} },
    update,
    activate() { active = true; },
  };
  methods;
  `, {
    active: true,
    root: { clientWidth: 100, clientHeight: 80 },
    W: 100, H: 80, settings: { quality: 1 }, renderQuality: 1,
    document: doc, performance: { now: () => 10 },
    controls: { cancelDrag: vi.fn(), dispose: vi.fn() },
    onDraw: (args: unknown[]) => drawn.push(args),
    requestAnimationFrame: (fn: () => void) => { callbacks.set(++ticket, fn); return ticket },
    cancelAnimationFrame: (id: number) => { callbacks.delete(id) },
    setTimeout: (fn: () => void) => { timers.set(++ticket, fn); return ticket },
    clearTimeout: (id: number) => { timers.delete(id) }
  })
  const runFrame = () => {
    const frame = [...callbacks.values()]
    callbacks.clear()
    doc.timeline.currentTime += 16
    frame.forEach(fn => fn())
  }
  const runTimers = () => {
    const pending = [...timers.values()]
    timers.clear()
    pending.forEach(fn => fn())
  }
  const lines = [{ text: 'first' }]
  return { runtime, drawn, lines, runFrame, runTimers, callbacks, timers }
}

it('同一显示帧的尾随更新保留最新输入，暂停时取消旧请求', async () => {
  const { runtime, drawn, lines, runFrame, runTimers, callbacks, timers } = await setupPaint()
  runtime.update(10, true, lines, 0, 'old', null, 0.1, false)
  runtime.update(11, true, lines, 0, 'new', { id: 1 }, 0.2, false)
  runtime.update(12, true, lines, 0, 'latest', { id: 2 }, 0.3, false)
  expect(drawn).toHaveLength(1)
  expect(callbacks.size).toBe(1)
  runFrame()
  expect(drawn).toHaveLength(1)
  expect(timers.size).toBe(1)
  runTimers()
  expect(drawn).toHaveLength(2)
  expect(drawn[1]).toEqual([12, true, lines, 0, 'latest', { id: 2 }, 0.3, false])

  runtime.update(13, true, lines, 0, 'pending', null, 0, false)
  expect(callbacks.size).toBe(1)
  runtime.update(14, false, lines, 0, 'paused', null, undefined, false)
  expect(callbacks.size).toBe(0)
  expect(drawn.at(-1)?.[4]).toBe('paused')
  runFrame()
  expect(drawn).toHaveLength(3)
})

it('下一帧到来、补绘任务还没执行时，宿主的新进度直接接管', async () => {
  const { runtime, drawn, lines, runFrame, runTimers, timers } = await setupPaint()
  runtime.update(19, true, lines, 0, 'resume', null, 0, false)
  runtime.update(20, true, lines, 0, 'trailing', null, 0, false)
  runFrame()
  expect(timers.size).toBe(1)
  runtime.update(21, true, lines, 0, 'newer', null, 0, false)
  expect(timers.size).toBe(0)
  runTimers()
  expect(drawn.map(item => item[4])).toEqual(['resume', 'newer'])
})

it.each(['pause', 'deactivate', 'dispose'])('%s 时同时清理帧请求和已排队的补绘', async stop => {
  for (const afterFrame of [false, true]) {
    const { runtime, drawn, lines, runFrame, runTimers, callbacks, timers } = await setupPaint()
    runtime.update(15, true, lines, 0, 'playing', null, 0, false)
    runtime.update(16, true, lines, 0, 'pending', null, 0, false)
    expect(callbacks.size).toBe(1)
    if (afterFrame) {
      runFrame()
      expect(timers.size).toBe(1)
    }
    if (stop === 'pause') runtime.update(17, false, lines, 0, 'paused', null, 0, false)
    else runtime[stop]()
    expect(callbacks.size + timers.size).toBe(0)
    runFrame()
    runTimers()
    expect(drawn.at(-1)?.[4]).toBe(stop === 'pause' ? 'paused' : 'playing')
    if (stop === 'deactivate') {
      runtime.activate()
      runtime.update(18, true, lines, 0, 'reactivated', null, 0, false)
      expect(drawn.at(-1)?.[4]).toBe('reactivated')
    }
  }
})

it('月落星阶只排列可见的台阶，字幕和月面仍按同一深度顺序绘制', async () => {
  const code = await engine()
  const part = (from: string, to: string) => {
    const start = code.indexOf(from)
    const end = code.indexOf(to, start + 1)
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    return code.slice(start, end)
  }
  const shapes = part('function createTreadShape(', 'function createMoonfallStage(')
  const project = part('function tread(id)', 'function drawTread(')
  const stairs = part('function drawStairs()', 'function frame(t, now)')
  const sorted: string[] = []
  // 模拟 432 级中只有三处投影进入视野。首尾各一处仅有一个端点可见。
  const draw = runInNewContext(shapes + project + stairs + '\ndrawStairs', {
    settings: { showLyrics: true, mainMoon: true, base: 100 },
    W: 100, H: 100, N: 80, travel: 0, pitch: 2, entranceY: 0, unit: 100,
    secondsInFlight: 1, small: false, stairsOnly: true, axisStart: 0,
    focus: [0, 0, 0, 3], c: { save() {}, restore() {}, globalAlpha: 1 },
    min: Math.min, smooth: () => 1, clamp: () => 1, wrap: (i: number) => i,
    radius: () => 1, orbit: (q: number, r: number) => [q, r, 1, q],
    visiblePoint: ([q, r]: number[]) => (q === 1 && r === 0.455) || (q === 4 && r === 1) || (q === 2 && r === 0.82),
    visible: [1], select() {}, singing: [], fallingLights() {},
    inscription: () => [{ depth: 2.5, draw: () => sorted.push('text') }],
    constellationMoon: () => sorted.push('moon'),
    drawTread: (item: { q: number }) => sorted.push(String(item.q))
  })
  draw()
  expect(sorted).toEqual(['4', 'moon', 'text', '2', '1'])
})
