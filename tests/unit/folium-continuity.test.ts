import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const observer = '../helpers/folium-observer.mjs'
const { observeEmbeddedDraws, observeStageDocument } = await import(observer)
const paint = '../helpers/folium-paint-delay.mjs'
const { delayFirstSignal, installPaintDelay, simulateBusySignal } = await import(paint)
const trace = '../helpers/folium-trace.mjs'
const { captureCompositor, compareFoliumStalls, compareStyleReturn, summarizeTrace, watchFoliumClocks } = await import(trace)

it('返回样式目录只把跨界收包间隔的相交部分分给各阶段，同时保留按键前和完成后的原始峰值', () => {
  const span = { keyAt: 600, firstAt: 650, completeAt: 800 }
  const delivery = compareStyleReturn(span, [300, 520, 580, 700, 780, 820, 970])
  expect(delivery).toMatchObject({ blocks: 7, max: 220, over100: 3 })
  expect(delivery.rows).toEqual([
    { key: 'first', at: 600, gap: 50, covered: true, blocks: 0, max: 120, overlapMs: 50 },
    { key: 'remaining', at: 650, gap: 150, covered: true, blocks: 2, max: 120, overlapMs: 50 }
  ])
  expect(compareStyleReturn({ ...span, firstAt: 800 }, [610, 710]).rows).toEqual([
    { key: 'first', at: 600, gap: 200, covered: false, blocks: 2, max: 100, overlapMs: 0 }
  ])
})

it('繁忙注入只替换当前补绘首次成功的零等待查询，不覆盖原生繁忙、失败与正常帧', () => {
  let result = 1
  class Context {
    ALREADY_SIGNALED = 1
    TIMEOUT_EXPIRED = 2
    CONDITION_SATISFIED = 3
    clientWaitSync(_sync: object, _flags: number, _ms: number) { return result }
  }
  const gl = new Context()
  const entry = { sent: 1100, simulatedBusy: false }
  const delay = { forceBusy: true, elapsed: 0, arrivals: [] as (typeof entry)[] }
  runInNewContext('(' + simulateBusySignal.toString() + ')()', {
    WebGL2RenderingContext: Context, window: { paintDelay: delay }
  })
  const poll = (ms = 0) => gl.clientWaitSync({}, 0, ms)
  expect(poll()).toBe(1)
  delay.arrivals.push(entry)
  expect(poll(1)).toBe(1)
  result = 2
  expect(poll()).toBe(2)
  result = 4
  expect(poll()).toBe(4)
  expect(entry.simulatedBusy).toBe(false)
  result = 3
  expect(poll()).toBe(2)
  expect(entry.simulatedBusy).toBe(true)
  expect(poll()).toBe(3)
  delay.forceBusy = true
  delay.elapsed = 3847
  expect(poll()).toBe(3)
})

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

it.each([
  { mode: '--trace-whole', threshold: 100, gap: 315 },
  { mode: '--trace-whole', threshold: 100, gap: 30 },
  { mode: '--trace-stall', threshold: 350, gap: 854 },
  { mode: '--trace-stall', threshold: 350, gap: 350 },
  { mode: '--trace-pcm', threshold: 100, gap: 104 },
  { mode: '--trace-pcm', threshold: 100, gap: 100 },
  { mode: '--trace-wake', threshold: 50, gap: 51 },
  { mode: '--trace-wake', threshold: 50, gap: 50 },
  { mode: '--trace-submit', threshold: 50, gap: 52 },
  { mode: '--trace-submit', threshold: 50, gap: 50 },
  { mode: '--trace-stage', threshold: 150, gap: 267 },
  { mode: '--trace-stage', threshold: 150, gap: 150 }
])('整曲追踪 $mode 在 $gap 毫秒间隔后按阈值或自然结束封存', async ({ mode, threshold, gap }) => {
  const triggered = gap > threshold
  const base = threshold === 50 ? 5200 : 1200
  const at = 1000 + base
  const pcm = mode === '--trace-pcm' || mode === '--trace-wake'
  const stage = mode === '--trace-stage' || mode === '--trace-submit'
  let complete!: (event: unknown) => void
  const cdp = {
    once(_: string, fn: typeof complete) { complete = fn },
    send: async (name: string) => {
      if (name === 'Tracing.end') complete({ stream: 'sample', dataLossOccurred: true })
      if (name === 'IO.read') return {
        eof: true, data: JSON.stringify({ traceEvents: [
          { pid: 1, tid: 1, name: 'lm-folium-stop', ts: 1500000 },
          { pid: 2, tid: 2, name: 'lm-folium-draw-0', ts: 1470000 },
          // 合成标记的单位为微秒，回调放在观测窗口的中点，短窗口同样覆盖该回调。
          { pid: 2, tid: 2, name: 'FireAnimationFrame', ph: 'X', ts: 1470000 - gap * 500, dur: 4800 }
        ] })
      }
    },
    detach() {}
  }
  let now = 0, marks = 0
  let step!: (stamp: number) => void
  let draw: ((event: object) => void) | undefined
  const foliumTrace: { ended: number[]; lastTime: number; tapDelay?: (delay: object) => void } =
    { ended: [], lastTime: 0 }
  const page = {
    context: () => ({ newCDPSession: () => cdp }),
    evaluate: (fn: () => void, options: object) => runInNewContext('(' + fn.toString() + ')(options)', {
      options, window: {
        foliumTrace,
        addEventListener(_: string, fn: typeof draw) { draw = fn },
        removeEventListener(_: string, fn: typeof draw) { if (draw === fn) draw = undefined }
      }, document: { hidden: false },
      performance: { now: () => now, timeOrigin: 1000, mark() { marks++ } },
      requestAnimationFrame(callback: typeof step) { step = callback }, cancelAnimationFrame() {},
      setTimeout(_: () => void, ms: number) { expect(ms).toBe(211000) },
      setInterval() {}, clearInterval() {}, clearTimeout() {}
    })
  }
  const read = await captureCompositor(page, 193, mode, () => {
    for (now = 100; now <= base; now += 100) {
      if (mode === '--trace-wake' && now === 4900) foliumTrace.tapDelay?.({ gap: 90, at: 5810, graph: 30 })
      step(now)
    }
    expect(marks).toBe(0)
    now = base + gap
    if (!triggered) foliumTrace.ended.push(193)
    step(now - 2)
    if (pcm && triggered) {
      foliumTrace.tapDelay?.({ gap: threshold, at, graph: 11 })
      expect(marks).toBe(0)
      foliumTrace.tapDelay?.({ gap, at, graph: 11 })
    }
    if (stage && triggered) {
      expect(marks).toBe(0)
      now += 30
      draw?.({ data: { foliumDraw: 2, gap, at } })
      draw?.({ data: { foliumDraw: 1, gap: threshold, at } })
      expect(marks).toBe(0)
      draw?.({ data: { foliumDraw: 0, gap, at } })
    }
  })
  expect(marks).toBe(1)
  expect(draw).toBeUndefined()
  expect(foliumTrace.tapDelay).toBeUndefined()
  const result = await read()
  expect(result).toMatchObject({
    triggered, threshold, spanMs: triggered ? gap : 1000, at: triggered ? at : now, dataLossOccurred: true
  })
  if (stage && triggered)
    expect(result).toMatchObject({ side: 0, notifyMs: 30, phases: { animation: { maxMs: 4.8 } } })
  if (pcm && triggered)
    expect(result).toMatchObject({ graphMs: 11, notifyMs: 0, audio: [] })
})

it('只在采集诊断时逐线程对齐音频回调，保留边界前一次请求并区分调度迟到与执行耗时', () => {
  const marker = { pid: 1, tid: 9, name: 'lm-folium-stop', ts: 180000 }
  const call = { pid: 1, tid: 2, name: 'Worker::DoRead', ph: 'X', ts: 60000, dur: 8000 }
  const events = [
    marker, { ...call, ts: 173000, dur: 9000, args: { now: 173, read_time: 90 } },
    { ...call, pid: 2, ts: 110000 }, { ...call, tid: 3, ts: 104000 }, call,
    { ...call, name: 'AudioDestination::Render', ts: 190000 }
  ]
  expect(summarizeTrace(events, 104).audio).toBeUndefined()
  expect(summarizeTrace(events, 104, undefined, true).audio).toMatchObject([
    { name: 'read', covered: true, count: 1, maxGapMs: 113, lastAgeMs: 7, maxBusyMs: 7, lateMs: 83 },
    { name: 'read', covered: false, count: 1, maxGapMs: 0, lastAgeMs: 76, maxBusyMs: 8 }
  ])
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

it('补绘包排队超过有效期时单独统计抵达间隔和包龄，重新测量后清空', () => {
  class Context { drawArrays() {} }
  const parent = {}
  const page = { parent, addEventListener(name: string, fn: (event: object) => void, capture: boolean) {
    if (name === 'message' && capture) receive = fn
  } }
  let now = 0, receive!: (event: object) => void
  runInNewContext('(' + observeEmbeddedDraws.toString() + ')()', {
    location: { href: 'about:srcdoc' }, window: page, WebGL2RenderingContext: Context,
    document: { hidden: false }, performance: { now: () => now, timeOrigin: 500 },
    innerWidth: 800, innerHeight: 450, Date: { now: () => now + 500 }
  })
  const trace = Reflect.get(page, 'starTrace')
  trace.reset()
  const send = (sent: number) => receive({ source: parent,
    data: { __c100: 1, type: 'live', payload: { lmRedraw: { sent } } } })
  for (let n = 0; n < 17; n++) {
    now += 120
    send(500 + now)
  }
  now += 1761
  send(500 + now - 1641)
  expect(trace.finish()).toMatchObject({
    signals: 18, expired: 1, peakAge: 1641, maxPacketGap: 1761,
    packetStalls: [{ at: 2540, gap: 1761, age: 1641, signals: 18, hidden: false }]
  })
  expect(trace.finish().packetDelays.map((item: { gap: number }) => item.gap)).toEqual(Array(12).fill(120))
  trace.reset()
  expect(trace.finish()).toMatchObject({ signals: 0, expired: 0, peakAge: 0, packetStalls: [], packetDelays: [] })
})

it('舞台只在首次真实绘制空档超过 150 毫秒时发出追踪标记，重置可解除诊断', () => {
  class Context { drawArrays() {} }
  const gl = new Context()
  let now = 0
  const marks: string[] = [], messages: object[] = []
  const page = { top: { postMessage(data: object) { messages.push(data) } }, addEventListener() {} }
  runInNewContext('(' + observeEmbeddedDraws.toString() + ')()', {
    location: { href: 'about:srcdoc' }, window: page, WebGL2RenderingContext: Context,
    document: { timeline: { get currentTime() { return now } } },
    performance: { now: () => now, timeOrigin: 500, mark: (name: string) => marks.push(name) }
  })
  const trace = Reflect.get(page, 'starTrace')
  trace.reset(0)
  for (const step of [0, 150, 267, 400]) {
    now += step
    gl.drawArrays()
    gl.drawArrays()
  }
  trace.reset()
  gl.drawArrays()
  now += 350
  gl.drawArrays()
  expect(marks).toEqual(['lm-folium-draw-0'])
  expect(messages).toEqual([{ foliumDraw: 0, gap: 267, at: 650 }])
  const start = now
  trace.reset(1, true)
  for (const step of [0, 80, 4900, 50, 51, 150]) {
    now += step
    gl.drawArrays()
  }
  expect(marks).toEqual(['lm-folium-draw-0', 'lm-folium-draw-1'])
  expect(messages[1]).toEqual({ foliumDraw: 1, gap: 51, at: start + 5530 })
})

it('整曲超过十二次长帧后，后半段更长的时钟、绘制和频谱空档仍可与 PCM 对齐', () => {
  class Context { drawArrays() {} }
  const parent = {}, gl = new Context()
  let now = 0, receive!: (event: object) => void
  const page = { parent, addEventListener(name: string, fn: (event: object) => void, capture: boolean) {
    if (name === 'message' && capture) receive = fn
  } }
  runInNewContext('(' + observeEmbeddedDraws.toString() + ')()', {
    location: { href: 'about:srcdoc' }, window: page, WebGL2RenderingContext: Context,
    document: { hidden: false, timeline: { get currentTime() { return now } } },
    performance: { now: () => now, timeOrigin: 500 }, innerWidth: 800, innerHeight: 450
  })
  for (const step of [0, ...Array(12).fill(400), 2552, 350, 500]) {
    now += step
    for (const type of ['tick', 'live'])
      receive({ source: parent, data: { __c100: 1, type, payload: { time: now / 1000 } } })
    gl.drawArrays()
  }
  const draw = Reflect.get(page, 'starTrace').finish()
  for (const key of ['stalls', 'tickStalls', 'packetStalls']) {
    expect(draw[key]).toHaveLength(12)
    expect(draw[key].slice(-2)).toMatchObject([{ at: 5300, gap: 2552 }, { at: 8202, gap: 500 }])
  }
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
  expect(compareFoliumStalls([{ packetStalls: [{ at: 160, gap: 1761 }] }], [100, 160, 500, 1800, 1921]).rows)
    .toEqual([{ side: 0, key: 'packetStalls', at: 160, gap: 1761, covered: true, blocks: 3, max: 1300, overlapMs: 1761 }])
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

it('使用进程和线程元数据拆分主线程、合成、显示调度和显卡任务，不混入其他窗口的合成耗时', () => {
  const marker = { pid: 4, tid: 22, name: 'lm-folium-stop', ts: 150000 }
  const thread = (pid: number, tid: number, name: string) =>
    ({ pid, tid, name: 'thread_name', ph: 'M', args: { name } })
  const task = { pid: 4, tid: 22, name: 'ThreadControllerImpl::RunTask', ph: 'X', ts: 85000, dur: 20000 }
  const summary = summarizeTrace([
    marker, task, { ...task, tid: 23, dur: 35000 }, { ...task, pid: 8, tid: 23, dur: 50000 },
    { ...task, pid: 5, tid: 26, dur: 18000 }, { ...task, pid: 5, tid: 27, dur: 32000 },
    { ...task, pid: 5, tid: 26, ts: 120000, name: 'DisplayScheduler::BeginFrame' },
    { ...task, tid: 23, ts: 109000, name: 'LayerTreeHostImpl::ActivateSyncTree' },
    thread(4, 23, 'Compositor'), thread(5, 26, 'VizCompositorThread'), thread(5, 27, 'CrGpuMain'),
    thread(8, 23, 'Compositor')
  ], 50)
  expect(summary.phases).toEqual({
    mainTask: { count: 1, maxMs: 5 }, compositorTask: { count: 1, maxMs: 20 }, activate: { count: 1, maxMs: 20 }
  })
  expect(summary.display).toEqual({
    gpuTask: { count: 1, maxMs: 17 }, vizTask: { count: 1, maxMs: 3 }, viz: { count: 1, maxMs: 20 }
  })
  expect(summary.cadence).toMatchObject({ activate: 41, viz: 30 })
})

it('仅展开与窗口重叠最长的显卡主线程任务，分开记录完整耗时和嵌套调用的交集', () => {
  const stop = { pid: 1, tid: 2, name: 'lm-folium-stop', ts: 800000 }
  const gpu = { pid: 5, tid: 7, name: 'thread_name', ph: 'M', args: { name: 'CrGpuMain' } }
  const task = { pid: 5, tid: 7, name: 'ThreadControllerImpl::RunTask', ph: 'X', ts: 210000, dur: 610000, tdur: 4000 }
  const sub = { ...task, name: 'CommandBufferStub::OnAsyncFlush', ts: 216000, dur: 600000 }
  const other = { ...task, ts: 100000, dur: 110000 }
  const summary = summarizeTrace([
    stop, other, sub, task, gpu, { ...sub, name: 'WebGL', ts: 220000, dur: 300000 },
    { ...sub, name: 'WebGL', tid: 8 }, { ...sub, pid: 8, name: 'GLContextEGL::MakeCurrent' },
    { ...other, name: 'GpuChannel::CreateCommandBuffer' }, { ...sub, name: 'private' }
  ], 600)
  expect(summary.display.gpuTask).toEqual({ count: 2, maxMs: 590 })
  expect(summary.gpu).toEqual({ fromMs: 10, wholeMs: 610, wholeThreadMs: 4, steps: { flush: 584, webgl: 300 } })
  expect(summarizeTrace([stop, gpu, other], 600).gpu).toBeUndefined()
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

it('只配对停止标记所在主线程的消息，环形覆盖、跨线程和乱序交付不会虚增等待', () => {
  const marker = { pid: 4, tid: 22, name: 'lm-folium-stop', ts: 250000 }
  const post = (traceId: string, ts: number) => ({
    ...marker, name: 'SchedulePostMessage', ph: 'I', ts, args: { data: { traceId, stackTrace: 'private' } }
  })
  const handle = (traceId: string, ts: number) => ({
    ...post(traceId, ts), name: 'HandlePostMessage', ph: 'X', dur: 10000
  })
  const events = [
    marker, handle('9007199254740993', 220250), post('9007199254740992', 120000),
    post('9007199254740993', 50000), handle('9007199254740992', 220000),
    post('old', 49999), handle('old', 210000), post('later', 170000), handle('later', 250000),
    { ...handle('later', 201000), tid: 33 }, { ...post('old', 70000), pid: 5 },
    post('invalid', 204000), handle('invalid', 190000)
  ]
  const summary = summarizeTrace(events, 200)
  expect(summary.messages).toEqual({ scheduled: 4, handled: 4, paired: 2, maxMs: 170.25, over100: 1 })
  expect(JSON.stringify(summary)).not.toMatch(/9007199254|private/)
  expect(summarizeTrace([marker], 200).messages).toBeUndefined()
  expect(summarizeTrace([marker, handle('unmatched', 180000)], 200).messages)
    .toEqual({ scheduled: 0, handled: 1, paired: 0, maxMs: null, over100: 0 })
  expect(summarizeTrace([marker, post('same', 180000), handle('same', 180000)], 200).messages.maxMs).toBe(0)
})
