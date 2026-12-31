import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const observer = '../helpers/folium-observer.mjs'
const { compareFoliumStalls, installPaintDelay, observeEmbeddedDraws } = await import(observer)
const trace = '../helpers/folium-trace.mjs'
const { summarizeTrace } = await import(trace)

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

it.each([true, false])('停绘观测能跨过加载事件并只统计实际绘制，舞台先注册为 %s', stageFirst => {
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
  if (stageFirst) bubble.add(draw)
  // 子文档的加载事件可能已经结束，也可能还有资源尚未就绪。验收从舞台就绪后显式开启。
  runInNewContext('(' + observeEmbeddedDraws.toString() + ')()', {
    location: { href: 'about:srcdoc' }, window: page, WebGL2RenderingContext: Context,
    document: { timeline: { currentTime: 0 } }, performance, innerWidth: 800, innerHeight: 450
  })
  if (!stageFirst) bubble.add(draw)
  const trace = Reflect.get(page, 'starTrace')
  trace.reset()
  trace.reset()
  const send = () => {
    const data = { __c100: 1, type: 'live', payload: { lmRedraw: { time: 2 } } }
    for (const listener of [...capture, ...bubble]) listener({ source: parent, data })
  }
  send()
  send()
  bubble.delete(draw)
  send()
  expect(trace.finish()).toMatchObject({ packets: 3, calls: 2, redraws: 2, wrongTime: 0 })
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
