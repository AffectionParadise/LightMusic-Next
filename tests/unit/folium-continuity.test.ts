import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const observer = '../helpers/folium-observer.mjs'
const { delayFirstSignal, installPaintDelay, observeEmbeddedDraws, observeStageDocument } = await import(observer)
const trace = '../helpers/folium-trace.mjs'
const { captureCompositor, compareFoliumStalls, summarizeTrace, watchFoliumClocks } = await import(trace)

it('起播诊断在记录首帧后才允许播放，追踪流推迟到测量完成后读取', async () => {
  const events: string[] = []
  let complete!: (event: unknown) => void
  const cdp = {
    once(_: string, fn: typeof complete) { complete = fn },
    send: async (name: string) => {
      events.push(name)
      if (name === 'Tracing.end') complete({ stream: 'sample', dataLossOccurred: false })
      if (name === 'IO.read') return {
        eof: true, data: JSON.stringify({ traceEvents: [{ pid: 1, tid: 1, name: 'lm-folium-stop', ts: 200000 }] })
      }
    },
    detach: () => events.push('detach')
  }
  const page = {
    context: () => ({ newCDPSession: () => cdp }),
    evaluate: async (_: unknown, options: { startup: boolean, ms: number }) => {
      expect(options).toMatchObject({ startup: true, ms: 12000 })
      events.push('observe')
      return { span: 88 }
    }
  }
  const read = await captureCompositor(page, 193, '--trace-start', () => events.push('play'))
  expect(events).toEqual(['Tracing.start', 'observe', 'play', 'Tracing.end'])
  expect(await read()).toMatchObject({ spanMs: 88, covered: false })
  expect(events.slice(4)).toEqual(['IO.read', 'IO.close', 'detach'])
})

it('整曲同时记录媒体、音频图和实际经过时间，预热轨和缓冲恢复不重置起点', () => {
  const page = { foliumTrace: {} }
  let now = 530
  runInNewContext('(' + watchFoliumClocks.toString() + ')()', {
    window: page, performance: { now: () => now }
  })
  const event = Reflect.get(page.foliumTrace, 'mediaEvent')
  const track = { currentTime: 0.05, playbackRate: 1 }
  const graph = { currentTime: 4 }
  event('waiting', track, graph)
  event('playing', track, graph)
  now += 800
  graph.currentTime += 0.7
  track.currentTime += 0.4
  event('waiting', track, graph)
  event('playing', { ...track }, graph)
  event('playing', track, graph)
  now += 2500
  graph.currentTime += 2.5
  track.currentTime += 2.5
  event('ended', track, graph)
  expect(page.foliumTrace).toEqual({ clockSpan: {
    wallMs: 3300, graphMs: 3200, mediaMs: 2900, fromMs: 50, rate: 1, waiting: 1, seeking: 0, ratechange: 0
  } })
})

it('消息抖动回归只延迟当前父窗口的第一个补绘包，重放时保留发送时间和来源', () => {
  let receive!: (event: object) => void
  let blocked = 0
  const messages: unknown[] = []
  const timers: Array<() => void> = []
  const parent = {}
  const page = {
    parent, paintDelay: { hold: true, elapsed: 0 },
    addEventListener(_: string, fn: typeof receive) { receive = fn },
    dispatchEvent(event: { init: unknown }) { messages.push(event.init) }
  }
  runInNewContext('(' + delayFirstSignal.toString() + ')()', {
    window: page,
    MessageEvent: class { constructor(_type: string, readonly init: unknown) {} },
    setTimeout(fn: () => void, wait: number) {
      expect(wait).toBe(58)
      timers.push(fn)
    }
  })
  const data = { type: 'live', payload: { lmRedraw: { time: 2, sent: 1000 } } }
  const event = { source: parent, origin: 'null', data, stopImmediatePropagation() { blocked++ } }
  receive({ ...event, source: {} })
  receive({ ...event, data: { type: 'live', payload: {} } })
  expect(timers).toHaveLength(0)
  receive(event)
  receive(event)
  expect(blocked).toBe(1)
  timers.shift()!()
  expect(messages).toEqual([{ source: parent, origin: 'null', data }])
  page.paintDelay.hold = true
  receive(event)
  page.paintDelay = { hold: true, elapsed: 0 }
  timers.shift()!()
  expect(messages).toHaveLength(1)
})

it('探针只安装在带内嵌时钟的页面，换曲后仍先于首个脚本执行且不改动文档头', () => {
  class Frame {
    clock = true
    html = ''
    hasAttribute(key: string) { return this.clock && key === 'data-folia-clock' }
    set srcdoc(value: string) { this.html = value }
  }
  const page = { top: {} }
  const install = () => runInNewContext('(' + observeStageDocument.toString() + ')("observe()")', {
    window: page, location: { href: 'light://folia/' }, HTMLIFrameElement: Frame
  })
  install()
  install()
  const frame = new Frame()
  const head = '<!doctype html><head><meta charset="utf-8">'
  for (const clock of [true, false, true]) {
    frame.clock = clock
    const html = '<script type="module">clock()</script><script>stage()</script>'
    frame.srcdoc = head + html
    expect(frame.html).toBe(head + (clock ? '<script>observe()</script>' : '') + html)
  }
})

it('同一子文档重复安装观测时沿用原有动画队列、绘制探针和统计状态', () => {
  class Context { drawArrays() {} }
  const page = { requestAnimationFrame() {}, cancelAnimationFrame() {}, addEventListener() {} }
  const install = () => runInNewContext(`(${installPaintDelay.toString()})(); (${observeEmbeddedDraws.toString()})()`, {
    location: { href: 'about:srcdoc' }, window: page, WebGL2RenderingContext: Context, performance
  })
  install()
  const { requestAnimationFrame, cancelAnimationFrame } = page
  const trace = Reflect.get(page, 'starTrace')
  const draw = Context.prototype.drawArrays
  install()
  expect(page.requestAnimationFrame).toBe(requestAnimationFrame)
  expect(page.cancelAnimationFrame).toBe(cancelAnimationFrame)
  expect(Reflect.get(page, 'starTrace')).toBe(trace)
  expect(Context.prototype.drawArrays).toBe(draw)
})

it.each([true, false])('停绘观测能跨过加载事件并只统计实际绘制，舞台先注册为 %s', async stageFirst => {
  class Context { drawArrays() {} }
  const gl = new Context()
  const parent = {}
  const capture = new Set<(event: object) => void>()
  const bubble = new Set<(event: object) => void>()
  const page = {
    parent,
    __stage: () => ({ t: 2 }),
    addEventListener(name: string, listener: (event: object) => void, early = false) {
      if (name === 'message') (early ? capture : bubble).add(listener)
    }
  }
  const draw = () => gl.drawArrays()
  let now = 100
  if (stageFirst) bubble.add(draw)
  // 子文档的加载事件可能已经结束，也可能还有资源尚未就绪。验收从舞台就绪后显式开启。
  runInNewContext('(' + observeEmbeddedDraws.toString() + ')()', {
    location: { href: 'about:srcdoc' }, window: page, WebGL2RenderingContext: Context,
    document: { timeline: { currentTime: 0 } }, performance, innerWidth: 800, innerHeight: 450,
    queueMicrotask, Date: { now: () => now }
  })
  if (!stageFirst) bubble.add(draw)
  const trace = Reflect.get(page, 'starTrace')
  trace.reset()
  trace.reset()
  const send = (time = 2) => {
    const data = { __c100: 1, type: 'live', payload: { lmRedraw: { time, sent: now } } }
    for (const listener of [...capture, ...bubble]) listener({ source: parent, data })
  }
  send()
  send()
  bubble.delete(draw)
  send()
  expect(trace.finish()).toMatchObject({ packets: 3, calls: 2, redraws: 2, wrongTime: 0 })
  now += 19
  draw()
  draw()
  await Promise.resolve()
  expect(trace.finish()).toMatchObject({ calls: 4, redraws: 3 })
  send()
  now += 100
  draw()
  send(3)
  draw()
  send()
  for (const listener of capture) listener({ source: parent, data: { __c100: 1, type: 'tick', payload: { time: 2 } } })
  draw()
  await Promise.resolve()
  expect(trace.finish()).toMatchObject({ calls: 7, redraws: 3, wrongTime: 0 })
})

it('两侧就绪有先后，迟到的轮询只能确认新歌前两秒内已有非零频谱的实际绘制', () => {
  class Context { drawArrays() {} }
  const parent = {}
  const timeline = { currentTime: 0 }
  const listeners = new Set<(event: object) => void>()
  const page = {
    parent,
    addEventListener(name: string, listener: (event: object) => void) {
      if (name === 'message') listeners.add(listener)
    }
  }
  runInNewContext('(' + observeEmbeddedDraws.toString() + ')()', {
    location: { href: 'about:srcdoc' }, window: page, WebGL2RenderingContext: Context,
    document: { timeline }, performance, innerWidth: 800, innerHeight: 450
  })
  const trace = Reflect.get(page, 'starTrace')
  function send(type: string, payload: object) {
    for (const listener of listeners) listener({ source: parent, data: { __c100: 1, type, payload } })
  }
  const init = (index: number) => send('init', { song: { name: '舞台测试 ' + index } })
  const tick = (time: number, playing = true) => send('tick', { time, playing })
  const gl = new Context()
  const draw = () => {
    timeline.currentTime += 16
    gl.drawArrays()
  }
  init(0)
  tick(0.1)
  draw()
  init(1)
  send('live', { level: 1 })
  draw()
  expect.soft(trace.resumed(1)).toBeFalsy()
  tick(0.65)
  expect.soft(trace.resumed(1)).toBeFalsy()
  draw()
  tick(2.4)
  expect(trace.resumed(1)).toBe(true)
  expect(trace.resumed(0)).toBe(false)
  expect(trace.finish().resumedPosition).toBe(0.65)
  tick(2.5, false)
  expect(trace.resumed(1)).toBe(false)
  trace.reset()
  expect(trace.finish().resumedPosition).toBeUndefined()
  init(0)
  tick(0.3)
  draw()
  draw()
  expect(trace.resumed(0)).toBe(false)
  send('live', { level: 1 })
  tick(2)
  draw()
  expect(trace.resumed(0)).toBe(false)
  expect(trace.resumed(1)).toBe(false)
})

it('收包间隔只计入实际交叠的部分，区分两侧主帧时钟和画布绘制', () => {
  const rows = [
    { tickStalls: [{ at: 105, gap: 352 }], stalls: [{ at: 105, gap: 120 }] },
    { stalls: [{ at: 225, gap: 220 }] }
  ]
  const arrivals = [95, 106, 155, 225, 375, 421, 457, 598]
  expect(compareFoliumStalls(rows, arrivals)).toEqual({
    blocks: 8, max: 150, over100: 2,
    rows: [
      { side: 0, key: 'tickStalls', at: 105, gap: 352, covered: true, blocks: 5, max: 150, overlapMs: 150 },
      { side: 0, key: 'stalls', at: 105, gap: 120, covered: true, blocks: 2, max: 70, overlapMs: 0 },
      { side: 1, key: 'stalls', at: 225, gap: 220, covered: true, blocks: 3, max: 150, overlapMs: 150 }
    ]
  })
})

it('收包空洞横跨停绘时段时不能漏计，无头尾采样不推定覆盖', () => {
  const draws = [{ stalls: [{ at: 45, gap: 115 }] }]
  expect(compareFoliumStalls(draws, [20, 200]).rows[0]).toMatchObject({
    covered: true, blocks: 0, max: 180, overlapMs: 115
  })
  expect(compareFoliumStalls(draws, [45, 145]).rows[0]).toMatchObject({
    covered: false, blocks: 2, max: 100, overlapMs: 0
  })
  expect(compareFoliumStalls(draws, []).rows[0]).toMatchObject({ covered: false, blocks: 0 })
  expect(compareFoliumStalls([{}], [80, 80, 237])).toEqual({ blocks: 3, max: 157, over100: 1, rows: [] })
})

it('合成诊断只统计目标渲染进程的完整事件，提交等待按实际交叠裁剪，交换链独立统计', () => {
  const event = { pid: 3, name: 'LayerTreeHost::WaitForCommitCompletion', ts: 15000, dur: 20000, ph: 'X' }
  const stop = { pid: 3, name: 'lm-folium-stop', ts: 120000 }
  const summary = summarizeTrace([
    event, stop, { ...event, ph: 's' }, { ...event, ph: 'f' }, { ...event, pid: 4 },
    { ...event, name: 'ProxyMain::BeginMainFrame', ts: 115000 },
    { ...event, name: 'DXGISwapChainImageBacking::Present', pid: 5 },
    { ...event, name: 'TimerFire', ts: 120000 }, { ...event, name: '其他窗口文本' }
  ], 100)
  expect(summary).toEqual({
    spanMs: 100, covered: true,
    phases: { commitWait: { count: 1, maxMs: 15 }, main: { count: 1, maxMs: 5 } },
    display: { present: { count: 1, maxMs: 15 } },
    cadence: { source: 100, impl: 100, sent: 100, main: 95, animation: 100, draw: 100, timer: 100, swap: 100, present: 100 }
  })
  expect(summarizeTrace([stop, { ...event, ts: 37000 }], 100)).toMatchObject({ covered: false, cadence: {} })
  expect(() => summarizeTrace([event], 100)).toThrow(/缺少目标窗口/)
})

it('按时间还原来自不同线程的发帧间隔，首尾空档也计入，其他窗口不会填补空档', () => {
  const stop = { pid: 4, name: 'lm-folium-stop', ts: 150000 }
  const source = { pid: 4, name: 'ExternalBeginFrameSource::OnBeginFrame', ph: 'X', dur: 100 }
  const summary = summarizeTrace([stop, { ...source, ts: 125000 }, { ...source, ts: 45000 },
    { ...source, ts: 62000 }, { ...source, ts: 94000, pid: 5 }], 100)
  expect(summary.phases.source).toEqual({ count: 2, maxMs: 0.1 })
  expect(summary.cadence.source).toBe(63)
  expect(summary.cadence.main).toBe(100)
})

it('合成线程的任务不能记到窗口主线程，截断点只统计主线程实际占用的部分', () => {
  const stop = { pid: 4, tid: 22, name: 'lm-folium-stop', ts: 150000 }
  const task = { pid: 4, tid: 22, name: 'ThreadControllerImpl::RunTask', ph: 'X', ts: 85000, dur: 20000 }
  const summary = summarizeTrace([stop, task, { ...task, tid: 23 }, { ...task, pid: 5 }], 50)
  expect(summary.phases.mainTask).toEqual({ count: 1, maxMs: 5 })
})

it('线程耗时匹配最长相交任务，窗口边界以外的运行时间不计入', () => {
  const stop = { pid: 4, tid: 22, name: 'lm-folium-stop', ts: 150000 }
  const task = { pid: 4, tid: 22, name: 'ThreadControllerImpl::RunTask', ph: 'X', ts: 110000, dur: 18000, tdur: 200 }
  const brief = { ...task, ts: 128000, dur: 1000, tdur: 900 }
  const clipped = { ...task, ts: 129000, dur: 30000, tdur: 15000 }
  expect(summarizeTrace([task, brief, stop], 50).phases.mainTask).toEqual({ count: 2, maxMs: 18, threadMs: 0.2 })
  expect(summarizeTrace([task, brief, clipped, stop], 50).phases.mainTask).toEqual({ count: 3, maxMs: 21 })
})

it('同进程工作线程的计时器、脚本与垃圾回收不能填补窗口主线程空档，合成线程仍独立计时', () => {
  const marker = { pid: 4, tid: 22, name: 'lm-folium-stop', ts: 150000 }
  const main = { ...marker, name: 'TimerFire', ts: 90000, dur: 12000, ph: 'X' }
  const worker = { ...main, tid: 23, ts: 125000, dur: 22000 }
  const summary = summarizeTrace([marker, main, worker, { ...worker, name: 'FunctionCall' },
    { ...worker, name: 'MajorGC' }, { ...worker, name: 'Scheduler::BeginImplFrame' }], 50)
  expect(summary.phases).toEqual({ timer: { count: 1, maxMs: 2 }, impl: { count: 1, maxMs: 22 } })
  expect(summary.cadence.timer).toBe(50)
  expect(summary.cadence.impl).toBe(25)
})
