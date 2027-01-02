import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { foliumBudget } from '../../src/folia/foliumAudio'
import { createFoliumHost } from '../../src/folia/foliumHost'
import { createLiziSession } from '../../src/folia/liziSession'
import { createFoliumPacer, foliumRate } from '../../src/folia/foliumPacing'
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

it('OBS 独立舞台首次无会话也能渲染，切换到本机播放后才接收对应频谱', () => {
  const host = createFoliumHost(() => ({ hidden: false }) as Document)
  const obs = { ...config, session: undefined, mode: 'tune' }
  host.configure(obs)
  host.configure({ ...obs, paused: true })
  expect(host.accept(packet())).toBe(false)
  host.configure(config)
  expect(host.accept(packet())).toBe(true)
  host.configure(obs)
  expect(host.accept(packet(2))).toBe(false)
  expect(host.report().source).toBe('silent')
  host.close()
})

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

it.each(['live', 'preview'] as const)('%s 端口停顿计入有效期，过期包不重新点亮峰值或阻塞恢复', source => {
  const { host, mount, spend } = fixture()
  host.configure({ ...config, preview: source === 'preview' })
  const { ctx } = mount()
  const frame = (id: number) => packet(id, 7, source)
  host.accept(frame(1), 300)
  spend(50)
  expect(ctx.audio.getPower()).toBeGreaterThan(0)
  spend(1)
  expect(ctx.audio.getSpectrum()).toBeNull()
  host.accept(frame(2), 500)
  expect(host.report()).toMatchObject({ source: 'silent', frameId: 2 })
  expect(ctx.audio.getBands().bass).toBe(0)
  expect(host.accept(frame(1), 0)).toBe(false)
  host.accept(frame(3), NaN)
  expect(ctx.audio.getSpectrum()).toBeNull()
  host.accept(frame(4), -100)
  expect(host.report().source).toBe(source)
  spend(351)
  expect(ctx.audio.getPower()).toBe(0)
  host.accept(frame(5))
  expect(ctx.audio.getPower()).toBeGreaterThan(0)
})

it('主帧停顿时内置桥只中继最新频段，陈旧、乱序、切歌和关闭都不能漏发旧信号', () => {
  const { host, element, doc, tick, spend, mount } = fixture()
  expect(mount().ctx).not.toHaveProperty('onLiziSignal')
  const view = { readLiziSong: () => ({}), audio: host.audio(() => false), isPaused: () => false }
  const client = host.mount('one', 'visualizer one:demo', element as unknown as Element, view, {
    onFrame: vi.fn(), onResize: vi.fn()
  })
  const ctx = client.bind({ ...view })
  const relay = vi.fn(() => ctx.audio.getPower() > 0)
  expect(ctx).toHaveProperty('onLiziSignal')
  Reflect.get(ctx, 'onLiziSignal')(relay)
  tick(10)
  spend(99)
  host.accept(packet(1))
  expect(relay).not.toHaveBeenCalled()
  spend(1)
  host.accept(packet(2))
  spend(80)
  host.accept(packet(2))
  host.accept(packet(1))
  host.accept(packet(3), 400)
  expect(relay).toHaveBeenCalledTimes(1)
  host.accept(packet(4))
  expect(relay.mock.results.map(r => r.value)).toEqual([true, true])
  expect(host.report()).toMatchObject({ relayed: 2, presented: 0, consumed: 2 })
  tick(200)
  host.accept(packet(5))
  spend(200)
  doc.hidden = true
  host.accept(packet(6))
  doc.hidden = false
  host.configure({ ...config, session: 8 })
  host.accept(packet(7, 8))
  client.close()
  tick(500)
  spend(300)
  host.accept(packet(8, 8))
  expect(relay).toHaveBeenCalledTimes(2)
})

const stages = ['lizi-582-tunnel', 'lizi-614-portal', 'lizi-674-neon-alley', 'lizi-581-spatial-glass']
const views = stages.flatMap(id => [false, true].map(preview => ({ id, preview })))
it.each(views)('$id 仅在短暂停顿中提前补绘，不能重播、追帧或突破低帧率，预览 $preview', ({ id, preview }) => {
  const { host, element, tick, spend } = fixture()
  const current = { ...config, mode: 'mod:' + id + ':stage', preview, frameLimit: 60 }
  host.configure(current)
  const view = { isPaused: () => false, readLiziSong: () => ({}) }
  const client = host.mount(id, 'visualizer ' + id + ':stage', element as unknown as Element, view, {
    onFrame: vi.fn(), onResize: vi.fn()
  })
  const relay = vi.fn(() => true)
  Reflect.get(client.bind({ ...view }), 'onLiziSignal')(relay)
  const send = (n: number, age = 0, time = 3) =>
    host.accept(packet(n, 7, preview ? 'preview' : 'live'), age, time)
  tick(0)
  spend(39)
  send(1)
  spend(1)
  send(2, 40)
  send(3, 0, NaN)
  send(3)
  expect(relay).not.toHaveBeenCalled()
  send(4)
  expect(relay).toHaveBeenCalledWith(40, expect.objectContaining({ time: 3, early: true, issuedAt: 40 }))
  spend(53)
  send(5)
  expect(relay).toHaveBeenCalledTimes(1)
  spend(27)
  send(6)
  expect(relay).toHaveBeenLastCalledWith(120, { time: 3, issuedAt: 120, sent: expect.any(Number) })
  relay.mockClear()
  host.configure({ ...current, frameLimit: 24 })
  tick(220)
  spend(94)
  send(7)
  expect(relay).not.toHaveBeenCalled()
  client.close()
})

it.each(['等待', '新包', '常规帧', '切歌', '暂停', '过期', '关闭'])('补绘包间隔 79 毫秒时只补足余量或作废，%s', action => {
  vi.useFakeTimers()
  const { host, element, tick, spend } = fixture()
  try {
    const id = 'lizi-674-neon-alley'
    const current = { ...config, mode: 'mod:' + id + ':stage' }
    host.configure(current)
    const view = { isPaused: () => false, readLiziSong: () => ({}) }
    const client = host.mount(id, 'visualizer ' + id + ':stage', element as unknown as Element, view, {
      onFrame: vi.fn(), onResize: vi.fn()
    })
    const relay = vi.fn(() => true)
    Reflect.get(client.bind({ ...view }), 'onLiziSignal')(relay)
    tick(0)
    spend(80)
    host.accept(packet(1), 0, 2)
    spend(79)
    host.accept(packet(2), 0, 2.079)
    expect(relay).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(1)
    if (action === '新包') host.accept(packet(3), 100)
    if (action === '常规帧') tick(160)
    if (action === '切歌') host.configure({ ...current, session: 8 })
    if (action === '暂停') host.configure({ ...current, paused: true })
    if (action === '关闭') client.close()
    spend(action === '过期' ? 100 : 2)
    vi.advanceTimersByTime(10)
    expect(vi.getTimerCount()).toBe(0)
    expect(relay).toHaveBeenCalledTimes(action === '等待' ? 2 : 1)
    if (action === '等待') expect(relay).toHaveBeenLastCalledWith(161, expect.objectContaining({ time: 2.079 }))
  } finally {
    host.close()
    vi.useRealTimers()
  }
})

it.each(views)('$id 只给新鲜频段附带一次补绘位置，并遵守低帧率设置，预览 $preview', ({ id, preview }) => {
  const { host, element, tick, spend } = fixture()
  const current = { ...config, mode: 'mod:' + id + ':stage', preview }
  const view = { isPaused: () => false, ...(id === 'lizi-581-spatial-glass' ? {} : { readLiziSong: () => ({}) }) }
  const client = host.mount(id, 'visualizer ' + id + ':stage', element as unknown as Element, view, {
    onFrame: vi.fn(), onResize: vi.fn()
  })
  const relay = vi.fn<(at: number, redraw?: { time: number; sent: number; issuedAt: number }) => boolean>(() => true)
  Reflect.get(client.bind({ ...view }), 'onLiziSignal')(relay)
  const send = (n: number, age = 0, time = 1.5) =>
    host.accept(packet(n, 7, preview ? 'preview' : 'live'), age, time)
  host.configure({ ...current, frameLimit: 60 })
  tick(0)
  spend(100)
  const before = Date.now()
  send(1, 30)
  expect(relay).toHaveBeenCalledWith(100, { time: 1.5, sent: expect.any(Number), issuedAt: 100 })
  expect(relay.mock.calls[0][1]?.sent).toBeGreaterThanOrEqual(before - 30)
  expect(relay.mock.calls[0][1]?.sent).toBeLessThanOrEqual(Date.now() - 30)
  spend(79)
  send(2)
  spend(1)
  send(3, 100)
  spend(80)
  send(4, 0, NaN)
  host.configure({ ...current, frameLimit: 8 })
  spend(1000)
  send(5)
  expect(relay.mock.calls.slice(1)).toEqual([[180, undefined], [260, undefined], [1260, undefined]])
  host.configure({ ...current, paused: true })
  spend(1000)
  send(6)
  expect(relay).toHaveBeenCalledTimes(4)
  expect(host.report()).toMatchObject({ relayed: 4, presented: 0 })
  client.close()
})

it('玻璃视窗复用时，只有已提交的会话能绘制和接受补绘', () => {
  const { host, element, tick, spend } = fixture()
  const id = 'lizi-581-spatial-glass'
  const current = { ...config, mode: 'mod:' + id + ':stage' }
  const initial = {
    staticMode: false, seed: 'a', song: null, lines: [],
    isPaused: () => false, audio: host.audio(() => false)
  }
  const stage = createLiziSession(id, initial, { session: 7 })!
  host.configure(current)
  const client = host.mount(id, 'visualizer ' + id + ':stage', element as unknown as Element,
    stage.context, { onFrame: vi.fn(), onResize: vi.fn() })
  const ctx = client.bind({ ...stage.context })
  const relay = vi.fn(() => true)
  Reflect.get(ctx, 'onLiziSignal')(relay)
  host.configure({ ...current, session: 8 })
  tick(100)
  spend(120)
  host.accept(packet(1, 8), 0, 0.12)
  expect(ctx.isPaused()).toBe(true)
  expect(ctx.audio.getSpectrum()).toBeNull()
  expect(relay).not.toHaveBeenCalled()
  stage.commit({ ...initial, seed: 'b' }, { session: 8 })
  expect(ctx.isPaused()).toBe(false)
  expect(ctx.audio.getPower()).toBeGreaterThan(0)
  spend(120)
  host.accept(packet(2, 8), 0, 0.24)
  expect(relay).toHaveBeenCalledOnce()
  client.close()
  spend(120)
  host.accept(packet(3, 8), 0, 0.36)
  expect(relay).toHaveBeenCalledOnce()
})

it('没有快照交接的玻璃视窗按会话重建，旧文档迟到卸载不拦截新文档的频谱', () => {
  const { host, element, tick, spend } = fixture()
  const id = 'lizi-581-spatial-glass'
  const current = { ...config, mode: 'mod:' + id + ':stage' }
  function open() {
    const view = { isPaused: () => false }
    const client = host.mount(id, 'visualizer ' + id + ':stage', element as unknown as Element, view, {
      onFrame: vi.fn(), onResize: vi.fn()
    })
    const relay = vi.fn(() => true)
    // 与挂载适配器一致，交给模组的是上下文副本，原始视图仍提供暂停状态。
    Reflect.get(client.bind({ ...view }), 'onLiziSignal')(relay)
    return { relay, close: client.close }
  }
  host.configure(current)
  const old = open()
  host.configure({ ...current, session: 8 })
  const next = open()
  tick(5)
  spend(120)
  host.accept(packet(1, 8), 0, 2)
  old.close()
  spend(120)
  host.accept(packet(2, 8), 0, 2.12)
  expect(old.relay).not.toHaveBeenCalled()
  expect(next.relay).toHaveBeenCalledTimes(2)
  next.close()
})

it('玻璃视窗切歌后，待卸载的旧实例不再绘制常规帧或读取新频谱', () => {
  const { host, mount, tick } = fixture()
  const id = 'lizi-581-spatial-glass'
  const where = 'visualizer ' + id + ':stage'
  const current = { ...config, mode: 'mod:' + id + ':stage' }
  host.configure(current)
  const old = mount(id, where)
  const draw = vi.fn()
  old.ctx.onFrame(draw)
  tick(5)
  host.accept(packet(1, 7))
  expect(old.ctx.audio.getPower()).toBeGreaterThan(0)
  host.configure({ ...current, session: 8 })
  const next = mount(id, where)
  const nextDraw = vi.fn()
  next.ctx.onFrame(nextDraw)
  tick(105)
  host.accept(packet(1, 8))
  expect(old.ctx.audio.getSpectrum()).toBeNull()
  expect(old.ctx.isPaused()).toBe(true)
  expect(draw).toHaveBeenCalledTimes(1)
  expect(nextDraw).toHaveBeenCalledOnce()
  expect(next.ctx.audio.getPower()).toBeGreaterThan(0)
  old.close()
  next.close()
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

it.each([[60, 24], [75, 60], [120, 24], [144, 30], [144, 60]])(
  '%i Hz 刷新下维持 %i 帧的节拍，不累计刷新取整误差',
  (refresh, fps) => {
    const admit = createFoliumPacer()
    const actual: number[] = []
    for (let i = 0; i < refresh * 10; i++) {
      const time = Math.round(i * 10000 / refresh) / 10
      if (admit(time, fps)) actual.push(i)
    }
    expect(actual).toHaveLength(fps * 10)
    const gaps = actual.slice(1).map((n, i) => n - actual[i])
    expect(Math.min(...gaps)).toBe(Math.floor(refresh / fps))
    expect(Math.max(...gaps)).toBe(Math.ceil(refresh / fps))
  }
)

it('首帧可从零开始，失效时钟和重复帧不消耗配额，长卡顿后不追帧', () => {
  const admit = createFoliumPacer()
  expect([0, 0, 16, NaN, 33.3, 397, 400, 410, 430, 420].filter(time => admit(time, 30)))
    .toEqual([0, 33.3, 397, 430])
  expect(admit(431, 30, true)).toBe(true)
  expect(admit(431, 30, true)).toBe(false)
  expect(admit(432, 0)).toBe(true)
})

it('预览、暂停和低帧率偏好取最小值，恢复和切歌无需等待上一次暂停的限帧', () => {
  expect([0, 12, 24, 60, 120, NaN, -1, 999].map(n => foliumRate(n, true, false)))
    .toEqual([30, 12, 24, 30, 30, 30, 30, 30])
  expect(foliumRate(12, true, true)).toBe(12)
  expect(foliumRate(undefined, false, false)).toBe(0)
  const { host, mount, tick } = fixture()
  const drawn: number[] = []
  mount().ctx.onFrame(t => { drawn.push(t) })
  tick(10)
  host.configure({ ...config, paused: true })
  for (let n = 0; n < 60; n++) tick(12 + n * 1000 / 60)
  expect(drawn).toHaveLength(16)
  host.configure({ ...config, session: 8, paused: true })
  tick(1000)
  host.configure({ ...config, session: 8 })
  tick(1001)
  expect(drawn.slice(-2)).toEqual([1000, 1001])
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
