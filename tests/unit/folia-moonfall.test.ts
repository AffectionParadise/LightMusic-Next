import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const startup = '../../src/folia/visualizerStartup.mjs'
const file = 'third-party/folia/mods/community/moonfall/vendor/moonfall-engine.mjs'

async function engine() {
  const { adaptVisualizerStartup } = await import(startup)
  return adaptVisualizerStartup(readFileSync(file, 'utf8'), file)
}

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


it('同一显示帧的尾随更新保留最新输入，暂停和生命周期结束取消旧请求', async () => {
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

  runtime.update(15, true, lines, 0, 'playing', null, 0, false)
  runtime.update(16, true, lines, 0, 'deactivated', null, 0, false)
  expect(callbacks.size).toBe(1)
  runtime.deactivate()
  expect(callbacks.size).toBe(0)
  runFrame()
  expect(drawn.at(-1)?.[4]).toBe('playing')
  runtime.activate()
  runtime.update(17, true, lines, 0, 'reactivated', null, 0, false)
  runtime.update(18, true, lines, 0, 'disposed', null, 0, false)
  expect(callbacks.size).toBe(1)
  runtime.dispose()
  expect(callbacks.size).toBe(0)
  runFrame()
  expect(drawn.at(-1)?.[4]).toBe('reactivated')
})
