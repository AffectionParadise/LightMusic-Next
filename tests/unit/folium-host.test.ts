import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { foliumBudget } from '../../src/folia/foliumAudio'
import { createFoliumHost } from '../../src/folia/foliumHost'
import { stageSpectrum } from '../../src/renderer/src/audio/stageSpectrum'

type Frame = (time: number) => void
type Resize = (size: { width: number; height: number }) => void
const config = { mode: 'mod:one:demo', session: 7, paused: false, staticMode: false, preview: false, exporting: false }

it('星潮构建实际返回修改后的回调，动态换行只更新参数，静态换行立即重绘', async () => {
  const startup = '../../src/folia/visualizerStartup.mjs'
  const { adaptVisualizerStartup } = await import(startup)
  const file = 'third-party/folia/mods/community/stardrift/client.mjs'
  const code = adaptVisualizerStartup(readFileSync(file, 'utf8'), file)
  expect(code).toBeTypeOf('string')
  const begin = code.indexOf('ctx.onFrame(draw);')
  const end = code.indexOf('return () => {', begin)
  expect(begin).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(begin)
  const draw = vi.fn()
  const ctx = { staticMode: false, getSettings: vi.fn(() => ({})), onChange: vi.fn(), onFrame: vi.fn() }
  runInNewContext(code.slice(begin, end), { ctx, draw, lastMeteor: 15, lastMeteorSize: 1, lastStarSize: 1 })
  const change = ctx.onChange.mock.calls[0][0]
  change()
  expect(ctx.getSettings).toHaveBeenCalledOnce()
  expect(draw).not.toHaveBeenCalled()
  ctx.onFrame.mock.calls[0][0]()
  expect(draw).toHaveBeenCalledOnce()
  ctx.staticMode = true
  change()
  expect(draw).toHaveBeenCalledTimes(2)
})

function packet(id = 1, session = 7, mode: 'preview' | 'live' | 'silent' = 'live') {
  return stageSpectrum({
    session, mode, timestamp: 1, mediaTime: 2, sampleRate: 48000, bins: Array(512).fill(180)
  }, undefined, () => id)
}

function fixture() {
  let now = 0
  const doc = { hidden: false, defaultView: { closed: false }, timeline: { currentTime: null as number | null } }
  const element = { ownerDocument: doc, isConnected: true }
  const host = createFoliumHost(() => doc as unknown as Document, () => now)
  host.configure(config)
  const frames = new Set<Frame>()
  const sizes = new Set<Resize>()
  const errors: unknown[] = []
  function mount(id = 'one', where = 'visualizer one:demo') {
    const view = { audio: host.audio(() => false), isPaused: () => false, staticMode: false }
    const client = host.mount(id, where, element as unknown as Element, view, {
      onFrame(fn) {
        frames.add(fn)
        return () => frames.delete(fn)
      },
      onResize(target, fn) {
        expect(target).toBe(element)
        sizes.add(fn)
        return () => sizes.delete(fn)
      }
    })
    return { ctx: client.bind({ ...view }), close: client.close }
  }
  function tick(time: number) {
    now = time
    if (!host.beginFrame(time)) return
    // 对应上游按帧冻结订阅清单并逐个捕获异常的调用边界。
    for (const frame of [...frames]) {
      try { frame(time) } catch (e) { errors.push(e) }
    }
  }
  return { host, doc, element, frames, sizes, mount, tick, errors, spend: (ms: number) => { now += ms } }
}

it('总入口与挂载读同一归一化快照，不能写坏宿主或另一个模组', () => {
  const { host, mount } = fixture()
  const root = host.audio(() => true)
  const { ctx, close } = mount()
  const a = ctx.audio
  const b = mount('other', 'background other:bg').ctx.audio
  expect(Object.keys(a).sort()).toEqual(['getBands', 'getPower', 'getSpectrum'])
  expect(a.getSpectrum()).toBeNull()
  const bands = a.getBands()
  expect(bands.bass).toBe(0)
  const frame = packet()
  expect(host.accept(frame)).toBe(true)
  expect(host.report().consumed).toBe(0)
  expect(a.getBands()).toBe(bands)
  expect(bands).toEqual(frame.bands)
  expect(root.getPower()).toBe(frame.power)
  expect(a.getPower()).toBeGreaterThan(0)
  expect(Object.isFrozen(ctx) && Object.isFrozen(a) && Object.isFrozen(bands)).toBe(true)
  expect(Reflect.set(bands, 'bass', 1)).toBe(false)
  const bytes = a.getSpectrum()!
  bytes.fill(0)
  expect(frame.bins[0]).toBe(180)
  expect(b.getSpectrum()![0]).toBe(180)
  expect(a.getSpectrum()).toBe(bytes)
  expect(bytes[0]).toBe(180)
  const replaced = vi.fn()
  bytes.set = replaced
  bytes.fill(1)
  expect(a.getSpectrum()![0]).toBe(180)
  expect(replaced).not.toHaveBeenCalled()
  expect(host.report().consumed).toBe(1)
  structuredClone(bytes, { transfer: [bytes.buffer] })
  expect(a.getSpectrum()![0]).toBe(180)
  close()
  expect(a.getSpectrum()).toBeNull()
  expect(bands.bass).toBe(0)
  expect(root.getPower()).toBeGreaterThan(0)
})

it('丢弃乱序和跨会话包，时钟过期、暂停与静态导出只读静音', () => {
  const { host, mount, spend } = fixture()
  const { ctx } = mount()
  expect(host.accept(packet(12))).toBe(true)
  expect(host.accept(packet(11))).toBe(false)
  expect(host.accept(packet(13, 6))).toBe(false)
  expect(host.report()).toMatchObject({ frameId: 12, discarded: 2, source: 'live' })
  spend(351)
  expect(ctx.audio.getPower()).toBe(0)
  for (const key of ['paused', 'staticMode', 'exporting'] as const) {
    host.configure({ ...config, [key]: true })
    host.accept(packet(13))
    expect(ctx.isPaused()).toBe(true)
    expect(ctx.staticMode).toBe(key !== 'paused')
    expect(ctx.audio.getSpectrum()).toBeNull()
    host.configure(config)
    expect(ctx.audio.getSpectrum()).toBeNull()
  }
  host.configure({ ...config, session: 8 })
  expect(host.accept(packet(99))).toBe(false)
  expect(host.accept(packet(1, 8))).toBe(true)
  expect(ctx.audio.getPower()).toBeGreaterThan(0)
  host.configure({ ...config, preview: true })
  host.accept(packet())
  expect(ctx.audio.getSpectrum()).toBeNull()
  host.accept(packet(2, 7, 'preview'))
  expect(ctx.audio.getPower()).toBeGreaterThan(0)
  host.accept(packet(3, 7, 'silent'))
  expect(ctx.audio.getSpectrum()).toBeNull()
})

it('失效缓冲、非法数值和模组离场不能向下一效果保留音频', () => {
  const { host, mount, doc } = fixture()
  let active = true
  const root = host.audio(() => active)
  const { ctx } = mount()
  const bad = packet()
  bad.bands.mid = NaN
  bad.bands.bass = -5
  bad.bands.treble = 2
  bad.power = Infinity
  host.accept(bad)
  expect(ctx.audio.getPower()).toBe(0)
  expect(ctx.audio.getBands()).toMatchObject({ bass: 0, mid: 0, treble: 1 })
  expect(host.accept({ ...packet(), frameId: NaN })).toBe(false)
  host.accept({ ...packet(2), fftSize: 2048 })
  expect(root.getSpectrum()).toBeNull()
  host.accept(packet(3))
  expect(root.getSpectrum()).not.toBeNull()
  active = false
  expect(root.getSpectrum()).toBeNull()
  doc.defaultView.closed = true
  expect(ctx.audio.getSpectrum()).toBeNull()
  doc.defaultView.closed = false
  host.configure({ ...config, mode: 'mod:other:stage' })
  expect(ctx.audio.getSpectrum()).toBeNull()
  expect(ctx.isPaused()).toBe(true)
  host.close()
  expect(host.accept(packet(4))).toBe(false)
})

it('同帧只调用一次，取消、重订阅和切歌时旧批次剩余回调失效', () => {
  const { mount, tick, host, frames } = fixture()
  const { ctx } = mount()
  const first = vi.fn()
  const last = vi.fn()
  const start = ctx.onFrame(first)
  expect(ctx.onFrame(first)).toBe(start)
  let off: () => void
  const stop = ctx.onFrame(() => {
    off()
    off = ctx.onFrame(last)
  })
  off = ctx.onFrame(last)
  tick(10)
  tick(10)
  expect(first).toHaveBeenCalledOnce()
  expect(last).not.toHaveBeenCalled()
  stop()
  tick(20)
  expect(last).toHaveBeenCalledOnce()
  start()
  off()
  const change = ctx.onFrame(() => host.configure({ ...config, session: 8 }))
  ctx.onFrame(last)
  tick(30)
  expect(last).toHaveBeenCalledOnce()
  change()
  tick(40)
  expect(last).toHaveBeenCalledTimes(2)
  host.close()
  expect(frames.size).toBe(0)
  ctx.onFrame(last)
  expect(frames.size).toBe(0)
})

it('同一窗口帧的两次动画库刷新只发布一次，预览限帧不改变主舞台', () => {
  const { mount, tick, host, doc } = fixture()
  const paint = vi.fn()
  mount().ctx.onFrame(paint)
  doc.timeline.currentTime = 1
  tick(1)
  tick(2)
  expect(paint).toHaveBeenCalledOnce()
  expect(host.report().coalesced).toBe(1)
  host.configure({ ...config, preview: true })
  for (let i = 1; i <= 120; i++) {
    doc.timeline.currentTime = 1 + i * 1000 / 120
    tick(i * 1000 / 120)
  }
  expect(paint).toHaveBeenCalledTimes(31)
  host.configure({ ...config, frameLimit: 60 })
  for (let i = 121; i <= 240; i++) {
    doc.timeline.currentTime = 1 + i * 1000 / 120
    tick(i * 1000 / 120)
  }
  expect(paint).toHaveBeenCalledTimes(91)
})

it('尺寸按实际变化上报，取消、隐藏、宿主替换和旧容器迟到后隔离', () => {
  const { host, doc, element, mount, tick, sizes, frames } = fixture()
  const { ctx, close } = mount()
  const fn = vi.fn(), resize = vi.fn()
  ctx.onFrame(fn)
  const cancel = ctx.onResize(resize)
  const late = [...sizes][0]
  const size = { width: 325.5, height: 242.25 }
  late(size)
  late(size)
  late({ ...size, width: NaN })
  expect(resize).toHaveBeenCalledOnce()
  expect(Object.isFrozen(resize.mock.calls[0][0])).toBe(true)
  doc.hidden = true
  tick(10)
  doc.hidden = false
  element.isConnected = false
  tick(20)
  element.isConnected = true
  element.ownerDocument = { ...doc }
  tick(30)
  element.ownerDocument = doc
  host.configure({ ...config, mode: 'mod:two:demo' })
  tick(40)
  expect(fn).not.toHaveBeenCalled()
  host.configure(config)
  tick(50)
  expect(fn).toHaveBeenCalledOnce()
  cancel()
  late({ ...size, width: 400 })
  expect(resize).toHaveBeenCalledOnce()
  const stale = [...frames][0]
  close()
  close()
  stale(60)
  expect(fn).toHaveBeenCalledOnce()
  expect(frames.size + sizes.size).toBe(0)
})

it('单个慢模组抛错只影响自身，连续超支降到 15 帧，稳定后再恢复', () => {
  const { mount, tick, spend, host, errors } = fixture()
  const slow = mount().ctx
  const fast = mount('other', 'background other:bg').ctx
  let busy = true
  const times: number[] = []
  slow.onFrame(time => {
    times.push(time)
    if (busy) {
      spend(10)
      throw new Error('slow')
    }
  })
  const paint = vi.fn()
  fast.onFrame(paint)
  for (let i = 0; i < 60; i++) tick(i * 17)
  expect(paint).toHaveBeenCalledTimes(60)
  expect(errors.length).toBe(times.length)
  expect(times.length).toBeLessThan(21)
  expect(host.report().reduced).toBe(1)
  busy = false
  for (let i = 60; i < 100; i++) tick(i * 17)
  expect(host.report().reduced).toBe(1)
  for (let i = 100; i < 180; i++) tick(i * 17)
  expect(host.report().reduced).toBe(0)
  expect(times.at(-1)! - times.at(-2)!).toBe(17)
  expect(paint).toHaveBeenCalledTimes(180)
})

it('长时间超支后恢复正常，一次孤立尖峰不会立刻触发二次降档', () => {
  const budget = foliumBudget()
  for (let i = 0; i < 300; i++) if (budget.admit(i * 17)) budget.charge(12)
  expect(budget.reduced).toBe(true)
  for (let i = 300; i < 410; i++) if (budget.admit(i * 17)) budget.charge(2)
  expect(budget.reduced).toBe(false)
  expect(budget.admit(410 * 17)).toBe(true)
  budget.charge(12)
  expect(budget.admit(411 * 17)).toBe(true)
  expect(budget.reduced).toBe(false)
})

it('导出静帧只在首次或尺寸变化时重绘，退场后的缩放消息不能唤醒帧循环', () => {
  const { host, mount, tick, sizes } = fixture()
  const { ctx } = mount()
  host.configure({ ...config, exporting: true })
  const fn = vi.fn()
  ctx.onFrame(fn)
  ctx.onResize(vi.fn())
  tick(10)
  tick(20)
  expect(fn).toHaveBeenCalledOnce()
  const late = [...sizes][0]
  late({ width: 100, height: 40 })
  tick(30)
  tick(40)
  expect(fn).toHaveBeenCalledTimes(2)
  host.close()
  late({ width: 110, height: 40 })
  tick(50)
  expect(fn).toHaveBeenCalledTimes(2)
})
