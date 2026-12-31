import assert from 'node:assert/strict'

// 只导出白名单事件的数量与时间。GPU 和 Viz 进程可能同时服务多个窗口，单列以免误认成当前页面。
const renderer = new Map([
  ['ExternalBeginFrameSource::OnBeginFrame', 'source'],
  ['Scheduler::BeginImplFrame', 'impl'],
  ['ProxyImpl::ScheduledActionSendBeginMainFrame', 'sent'],
  ['ProxyMain::BeginMainFrame', 'main'],
  ['FireAnimationFrame', 'animation'],
  ['LayerTreeHost::WaitForCommitCompletion', 'commitWait'],
  ['ProxyMain::BeginMainFrame::commit', 'commit'],
  ['ProxyImpl::Commit', 'apply'],
  ['WidgetBase::DidCommitAndDrawCompositorFrame', 'draw'],
  ['RasterTask', 'raster'],
  ['Layout', 'layout'],
  ['Paint', 'paint'],
  ['MajorGC', 'gc'],
  ['MinorGC', 'minorGc'],
  ['FunctionCall', 'script'],
  ['TimerFire', 'timer']
])
const shared = new Map([
  ['WinVSyncProvider::GetVSyncIntervalIfAvailable', 'vsyncQuery'],
  ['Display::DrawAndSwap', 'swap'],
  ['DXGISwapChainImageBacking::Present', 'present'],
  ['SkiaOutputSurfaceImplOnGpu::SwapBuffers', 'buffers']
])

// 主帧事件可能同时包含流标记和完整事件，后者才有可比较的持续时间。只统计与目标区间相交的部分。
export function summarizeTrace(events, gapMs) {
  const marker = events.find(e => e.name === 'lm-folium-stop')
  assert.ok(marker, '缺少目标窗口的停止标记')
  const span = Math.round(gapMs * 1000)
  const end = marker.ts
  const start = end - span
  const phases = {}, display = {}, cadence = {}
  const samples = new Map()
  let first = Infinity
  for (const { name, ts, dur, pid, tid, ph } of events) {
    if (ph !== 'X' || !(ts > 0) || !(dur >= 0)) continue
    const task = name === 'ThreadControllerImpl::RunTask' && tid !== undefined && tid === marker.tid
    const local = pid === marker.pid && (task ? 'mainTask' : renderer.get(name))
    const key = local || shared.get(name)
    if (!key) continue
    if (local) first = Math.min(first, ts)
    const overlap = Math.min(end, ts + dur) - Math.max(start, ts)
    if (overlap <= 0) continue
    const counter = (local ? phases : display)[key] ??= { count: 0, maxMs: 0 }
    counter.count++
    counter.maxMs = Math.max(counter.maxMs, overlap / 1000)
    if (!samples.has(key)) samples.set(key, [])
    samples.get(key).push(Math.max(ts, start))
  }
  // 各线程分批写入，不能把文件顺序当作发生顺序。没有覆盖整段时，不对缺失记录推断停顿。
  const covered = first <= start
  if (covered) {
    for (const key of ['source', 'impl', 'sent', 'main', 'animation', 'draw', 'timer', 'swap', 'present']) {
      const starts = samples.get(key) ?? []
      let previous = start, longest = 0
      for (const stamp of starts.sort((a, b) => a - b)) {
        longest = Math.max(longest, stamp - previous)
        previous = stamp
      }
      cadence[key] = Math.max(longest, end - previous) / 1000
    }
  }
  return { spanMs: span / 1000, covered, phases, display, cadence }
}

// 仅在显式诊断时运行。环形缓冲可覆盖更早的记录，故在首次长间隔恢复时立即结束，读回延后至负载停止。
export async function captureCompositor(page, duration, focus = false) {
  const cdp = await page.context().newCDPSession(page)
  // 第 112 秒附近曾有短间隔。单独追踪这段的主线程任务，不改变整曲长帧判断和常规追踪的触发条件。
  const seconds = focus ? 4 : 50
  const start = Math.min(focus ? 110 : 90, Math.max(0, duration - seconds - 5))
  const length = Math.min(seconds, duration - start - 5) * 1000
  const categories = ['cc', 'viz', 'gpu', 'blink.user_timing', 'devtools.timeline']
  if (focus) categories.push('toplevel')
  try {
    await page.waitForFunction(t => window.foliumTrace.lastTime >= t, start,
      { polling: 200, timeout: (start + 12) * 1000 })
    const complete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.start', {
      traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: 32768,
        includedCategories: categories, excludedCategories: ['*'] },
      transferMode: 'ReturnAsStream'
    })
    let sample
    try {
      sample = await page.evaluate(({ ms, threshold, until }) => new Promise(resolve => {
        const first = performance.now()
        let last, raf, max = 0, previous = first, slowestTimer = 0, lastStamp, slowest
        const pulse = setInterval(() => {
          const now = performance.now()
          slowestTimer = Math.max(slowestTimer, now - previous)
          previous = now
        }, 25)
        const timer = setTimeout(() => finish(false), ms)
        function finish(triggered) {
          const now = performance.now()
          performance.mark('lm-folium-stop')
          cancelAnimationFrame(raf)
          clearInterval(pulse)
          clearTimeout(timer)
          const span = triggered ? now - last : Math.min(until ? 1500 : 1000, now - first)
          resolve({ triggered, threshold, at: Math.round(performance.timeOrigin + now - span), span, max, slowest,
            timerMax: Math.max(slowestTimer, now - previous), timerAge: now - previous,
            hidden: document.hidden, mediaTime: window.foliumTrace.lastTime })
        }
        function next(stamp) {
          const now = performance.now()
          if (last !== undefined && now - last > max) {
            max = now - last
            // 时间戳跳过多帧与收到旧帧后很久才执行回调的表现不同。
            slowest = { stampGap: stamp - lastStamp, callbackAge: now - stamp,
              timerAge: now - previous, mediaTime: window.foliumTrace.lastTime }
          }
          if (now - last > threshold) return finish(true)
          if (until && window.foliumTrace.lastTime >= until) return finish(false)
          last = now
          lastStamp = stamp
          raf = requestAnimationFrame(next)
        }
        raf = requestAnimationFrame(next)
      }), { ms: length, threshold: focus ? 32 : 100, until: focus ? start + 3 : 0 })
    } finally {
      await cdp.send('Tracing.end')
    }
    const { stream, dataLossOccurred } = await complete
    assert.ok(stream, 'Chromium 没有提供追踪流')
    return async () => {
      try {
        const chunks = []
        for (;;) {
          const { data, base64Encoded, eof } = await cdp.send('IO.read', { handle: stream, size: 1 << 20 })
          chunks.push(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'))
          if (eof) break
        }
        const { traceEvents } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        return { ...sample, dataLossOccurred, ...summarizeTrace(traceEvents, sample.span) }
      } finally {
        await cdp.send('IO.close', { handle: stream })
        await cdp.detach()
      }
    }
  } catch (error) {
    await cdp.detach()
    throw error
  }
}
