import assert from 'node:assert/strict'

// 在整曲从零恢复前安装。只在媒体事件边界取样，不增加逐帧任务。预热轨的事件不能改写当前轨的起点。
export function watchFoliumClocks() {
  const trace = window.foliumTrace
  const starts = new WeakMap()
  trace.mediaEvent = (type, media, context) => {
    const start = starts.get(media)
    if (!start) {
      if (type === 'playing') starts.set(media, {
        wall: performance.now(), graph: context.currentTime, media: media.currentTime,
        rate: media.playbackRate, waiting: 0, seeking: 0, ratechange: 0
      })
      return
    }
    // 缓冲结束后可能再次触发 playing，仍需保留这段等待。
    if (type === 'playing') return
    if (type !== 'ended') {
      start[type]++
      return
    }
    trace.clockSpan = {
      wallMs: Math.round(performance.now() - start.wall),
      graphMs: Math.round(1000 * (context.currentTime - start.graph)),
      mediaMs: Math.round(1000 * (media.currentTime - start.media)),
      fromMs: Math.round(1000 * start.media), rate: start.rate,
      waiting: start.waiting, seeking: start.seeking, ratechange: start.ratechange
    }
    delete trace.mediaEvent
  }
}

// 比较的是主进程交付间隔与画面时段，不能据此判断硬件缓冲是否耗尽。
// 两端统一使用毫秒纪元，端点相接不算重叠。播放开始和结束附近可能缺少完整的收包覆盖。
export function compareFoliumStalls(draws, arrivals) {
  const spans = []
  for (const [side, draw] of draws.entries()) {
    for (const key of ['tickStalls', 'stalls', 'packetStalls', 'packetDelays']) {
      for (const { at, gap } of draw[key] ?? []) spans.push({ side, key, at, gap })
    }
  }
  return compareIntervals(spans, arrivals)
}

// 总计保留按键前和目录完成后的观察时间。跨阶段的间隔只按相交时长归入各段。
export function compareStyleReturn({ keyAt, firstAt, completeAt }, arrivals) {
  const spans = [{ key: 'first', at: keyAt, gap: firstAt - keyAt }]
  if (completeAt > firstAt) spans.push({ key: 'remaining', at: firstAt, gap: completeAt - firstAt })
  return compareIntervals(spans, arrivals)
}

function compareIntervals(spans, arrivals) {
  const rows = spans.map(span => ({
    ...span, covered: arrivals[0] <= span.at && arrivals.at(-1) >= span.at + span.gap,
    blocks: 0, max: 0, overlapMs: 0
  }))
  let max = 0, over100 = 0
  for (const [index, time] of arrivals.entries()) {
    const before = arrivals[index - 1] ?? time
    const gap = time - before
    max = Math.max(max, gap)
    if (gap > 100) over100++
    for (const row of rows) {
      const end = row.at + row.gap
      if (time >= row.at && time < end) row.blocks++
      const overlap = Math.min(time, end) - Math.max(before, row.at)
      if (overlap > 0) {
        row.max = Math.max(row.max, gap)
        if (gap > 100) row.overlapMs += overlap
      }
    }
  }
  return { blocks: arrivals.length, max, over100, rows }
}

// 只导出白名单事件的数量与时间。GPU 和 Viz 进程可能同时服务多个窗口，单列以免误认成当前页面。
const renderer = new Map([
  ['ExternalBeginFrameSource::OnBeginFrame', 'source'],
  ['Scheduler::BeginImplFrame', 'impl'],
  ['Scheduler::OnBeginImplFrameDeadline', 'deadline'],
  ['ProxyImpl::SetNeedsCommitOnImplThread', 'request'],
  ['ProxyImpl::ScheduledActionSendBeginMainFrame', 'sent'],
  ['ProxyMain::BeginMainFrame', 'main'],
  ['FireAnimationFrame', 'animation'],
  ['LayerTreeHost::WaitForCommitCompletion', 'commitWait'],
  ['ProxyMain::BeginMainFrame::commit', 'commit'],
  ['ProxyImpl::ReadyToCommit', 'ready'],
  ['ProxyImpl::Commit', 'apply'],
  ['LayerTreeHostImpl::ActivateSyncTree', 'activate'],
  ['LayerTreeHostImpl::DidNotProduceFrame', 'noFrame'],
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
  ['DisplayScheduler::BeginFrame', 'viz'],
  ['SendBeginFrameDecision', 'decision'],
  ['Display::DrawAndSwap', 'swap'],
  ['DXGISwapChainImageBacking::Present', 'present'],
  ['DCompPresenter::Present', 'directComposition'],
  ['SkiaOutputSurfaceImplOnGpu::SwapBuffers', 'buffers']
])
const gpuSteps = new Map([
  ['Scheduler::RunTask', 'scheduler'], ['Receive mojo message', 'receive'],
  ['GpuChannel::ExecuteDeferredRequest', 'deferred'], ['GpuChannel::CreateCommandBuffer', 'create'],
  ['CommandBufferStub::OnAsyncFlush', 'flush'], ['CommandBufferService:PutChanged', 'decode'],
  ['CommandBufferStub::WaitForGetOffsetInRange', 'waitOffset'], ['GLContextEGL::MakeCurrent', 'context'],
  ['WebGL', 'webgl'], ['SharedImageStub::OnCreateSharedImage', 'image'],
  ['SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass', 'skia'], ['SkiaOutputSurfaceImplOnGpu::SwapBuffers', 'swap'],
  ['DXGISwapChainImageBacking::Present', 'present'], ['DCompPresenter::Present', 'directComposition'],
  ['DCLayerTree::CommitAndClearPendingOverlays::Commit', 'overlayCommit']
])

// 按完整任务的进程、线程和时间边界找子调用。它们可以互相嵌套，不能相加，也不能当成显卡执行时间。
function slowGpuTask(events, task, start, end) {
  const { pid, tid, ts, dur, tdur } = task
  const detail = { fromMs: (ts - start) / 1000, wholeMs: dur / 1000, steps: {} }
  if (Number.isFinite(tdur) && tdur >= 0) detail.wholeThreadMs = tdur / 1000
  for (const event of events) {
    if (event.ph !== 'X' || event.pid !== pid || event.tid !== tid || !(event.dur > 0)) continue
    const key = gpuSteps.get(event.name)
    if (!key || event.ts < ts || event.ts + event.dur > ts + dur) continue
    const overlap = Math.min(end, event.ts + event.dur) - Math.max(start, event.ts)
    if (overlap > 0) detail.steps[key] = Math.max(detail.steps[key] ?? 0, overlap / 1000)
  }
  return detail
}

// 同进程的工作线程也会触发脚本、计时器和垃圾回收。窗口是否能处理任务只看停止标记所在的线程。
const mainOnly = new Set(['script', 'timer', 'gc', 'minorGc', 'animation', 'main', 'commitWait', 'commit', 'paint', 'layout'])

// Blink 在排队和开始派发时共用字符串标识。只配对同一窗口线程、两端都在观察区间内的事件。
// 这里只能反映该线程全部文档的消息排队，不能把未配对事件当成丢包，也不导出标识或调用栈。
function postMessageStats(queued, handled) {
  const stats = { scheduled: queued.size, handled: handled.size, paired: 0, maxMs: null, over100: 0 }
  for (const [key, at] of handled) {
    const sent = queued.get(key)
    if (sent === undefined || sent > at) continue
    stats.paired++
    stats.maxMs = Math.max(stats.maxMs ?? 0, (at - sent) / 1000)
    if (at - sent > 100000) stats.over100++
  }
  return stats
}

// 仅看标记所在的渲染进程。区分音频调度、输出请求和图的渲染回调。
// 同名回调可能在多个线程上运行，不能跨线程拼出一次较短的唤醒间隔。
function audioCadence(events, pid, start, end) {
  const names = new Map([
    ['Worker::DoRead', 'read'],
    ['AudioDestination::Render', 'request'],
    ['RealtimeAudioDestinationHandler::Render', 'render']
  ])
  const groups = new Map()
  for (const event of events) {
    if (event.pid !== pid || event.ts > end || !['X', 'B'].includes(event.ph)) continue
    const name = names.get(event.name)
    if (!name) continue
    const key = name + '/' + event.tid
    if (!groups.has(key)) groups.set(key, { name, calls: [] })
    groups.get(key).calls.push(event)
  }
  const result = []
  for (const { name, calls } of groups.values()) {
    let previous, count = 0, longest = 0, busy = 0, covered = false, lateMs
    for (const { ts, dur, args } of calls.sort((a, b) => a.ts - b.ts)) {
      if (ts <= start) covered = true
      if (ts >= start) {
        count++
        if (previous !== undefined) longest = Math.max(longest, ts - previous)
        if (name === 'read' && Number.isFinite(args?.now) && Number.isFinite(args?.read_time))
          lateMs = Math.max(lateMs ?? 0, args.now - args.read_time)
      }
      if (dur > 0) busy = Math.max(busy, Math.min(end, ts + dur) - Math.max(start, ts))
      previous = ts
    }
    result.push({ name, covered, count, maxGapMs: longest / 1000, lastAgeMs: (end - previous) / 1000,
      maxBusyMs: busy / 1000, lateMs })
  }
  return result
}

// 主帧事件可能同时包含流标记和完整事件，后者才有可比较的持续时间。只统计与目标区间相交的部分。
export function summarizeTrace(events, gapMs, side, includeAudio = false) {
  const marker = events.find(e => e.name === (side === undefined ? 'lm-folium-stop' : 'lm-folium-draw-' + side))
  assert.ok(marker, '缺少目标窗口的停止标记')
  const span = Math.round(gapMs * 1000)
  const end = marker.ts
  const start = end - span
  const phases = {}, display = {}, cadence = {}
  const samples = new Map()
  const queued = new Map(), handled = new Map()
  // 线程名来自 Chromium 的元数据。缺少标识时宁可不归类，也不能将工作线程的任务当成一次合成等待。
  const tasks = new Map()
  for (const { name, pid, tid, args, ph, ts } of events) {
    if (tid !== undefined && pid === marker.pid && tid === marker.tid && ts >= start && ts < end) {
      const id = args?.data?.traceId
      if (typeof id === 'string' && id) {
        if (name === 'SchedulePostMessage' && (ph === 'I' || ph === 'i')) queued.set(id, ts)
        if (name === 'HandlePostMessage' && ph === 'X') handled.set(id, ts)
      }
    }
    if (ph !== 'M' || name !== 'thread_name' || tid === undefined) continue
    const key = pid + '/' + tid
    if (pid === marker.pid && args?.name === 'Compositor') tasks.set(key, 'compositorTask')
    if (args?.name === 'VizCompositorThread') tasks.set(key, 'vizTask')
    if (args?.name === 'CrGpuMain') tasks.set(key, 'gpuTask')
  }
  let first = Infinity, slowGpu
  for (const { name, ts, dur, tdur, pid, tid, ph } of events) {
    if (ph !== 'X' || !(ts > 0) || !(dur >= 0)) continue
    const task = name === 'ThreadControllerImpl::RunTask' && tid !== undefined
    const thread = task && tasks.get(pid + '/' + tid)
    const localTask = tid === marker.tid ? 'mainTask' : thread === 'compositorTask' && thread
    const local = pid === marker.pid && (task ? localTask : renderer.get(name))
    const key = local || (task ? thread : shared.get(name))
    if (!key) continue
    if (mainOnly.has(key) && marker.tid !== undefined && tid !== marker.tid) continue
    if (local) first = Math.min(first, ts)
    const overlap = Math.min(end, ts + dur) - Math.max(start, ts)
    if (overlap <= 0) continue
    const counter = (local ? phases : display)[key] ??= { count: 0, maxMs: 0 }
    counter.count++
    if (overlap / 1000 > counter.maxMs) {
      counter.maxMs = overlap / 1000
      if (key === 'gpuTask' && overlap >= 32000) slowGpu = { pid, tid, ts, dur, tdur }
      // 只配对最长事件本身的线程运行时间。被边界截断时不能按重叠比例推算 CPU 时间。
      if (overlap === dur && Number.isFinite(tdur) && tdur >= 0) counter.threadMs = tdur / 1000
      else delete counter.threadMs
    }
    if (!samples.has(key)) samples.set(key, [])
    samples.get(key).push(Math.max(ts, start))
  }
  // 各线程分批写入，不能把文件顺序当作发生顺序。没有覆盖整段时，不对缺失记录推断停顿。
  const covered = first <= start
  if (covered) {
    const extras = ['deadline', 'request', 'ready', 'activate', 'vsyncQuery', 'viz', 'decision']
    for (const key of ['source', 'impl', 'sent', 'main', 'animation', 'draw', 'timer', 'swap', 'present',
      ...extras.filter(name => samples.has(name))]) {
      const starts = samples.get(key) ?? []
      let previous = start, longest = 0
      for (const stamp of starts.sort((a, b) => a - b)) {
        longest = Math.max(longest, stamp - previous)
        previous = stamp
      }
      cadence[key] = Math.max(longest, end - previous) / 1000
    }
  }
  const summary = { spanMs: span / 1000, covered, phases, display, cadence }
  if (includeAudio) summary.audio = audioCadence(events, marker.pid, start, end)
  if (slowGpu) summary.gpu = slowGpuTask(events, slowGpu, start, end)
  if (queued.size || handled.size) summary.messages = postMessageStats(queued, handled)
  return summary
}

// 仅在显式诊断时运行。环形缓冲可覆盖更早的记录，故在首次长间隔恢复时立即结束，读回延后至负载停止。
export async function captureCompositor(page, duration, mode = '--trace', armed) {
  const cdp = await page.context().newCDPSession(page)
  // 曾在第 61 至 69 秒、第 112 秒与第 165 秒附近停绘。分轮追踪，限制诊断对整曲的影响。
  const focus = mode === '--trace-focus'
  const early = mode === '--trace-early'
  const late = mode === '--trace-late'
  const startup = mode === '--trace-start'
  // 持续停绘诊断留到出现跨过频谱有效期的窗口空档才收回追踪，避免先被较短的抖动用掉。
  // 只改变封存追踪的时机。画布和频谱仍按原时限统计与验收。
  const stall = mode === '--trace-stall'
  const earlySignal = mode === '--trace-wake' || mode === '--trace-submit'
  const stage = mode === '--trace-stage' || mode === '--trace-submit'
  const pcm = mode === '--trace-pcm' || mode === '--trace-wake'
  const whole = mode === '--trace-whole' || stall || stage || pcm
  const seconds = startup ? 12 : focus ? 4 : 50
  const start = startup ? 0 : Math.min(focus ? 110 : early ? 50 : late ? 140 : 90, Math.max(0, duration - seconds - 5))
  // 整曲诊断只保留滚动缓冲。结束事件或首次超过所选阈值的间隔到达后立即封存，沿用播放时限。
  const length = whole ? Math.ceil(duration * 1000) + 18000 : Math.min(seconds, duration - start - 5) * 1000
  const categories = ['blink.user_timing', 'devtools.timeline']
  if (pcm) categories.push('webaudio', 'disabled-by-default-audio')
  else categories.push('cc', 'viz', 'gpu')
  if (focus || early || late || startup || whole) categories.push('toplevel')
  try {
    if (!startup && !whole) await page.waitForFunction(t => window.foliumTrace.lastTime >= t, start,
      { polling: 200, timeout: (start + 12) * 1000 })
    const complete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.start', {
      traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: 32768,
        includedCategories: categories, excludedCategories: ['*'] },
      transferMode: 'ReturnAsStream'
    })
    let sample
    try {
      const observation = page.evaluate(({ ms, threshold, until, startup, whole, stage, pcm, earlySignal }) => new Promise(resolve => {
        const first = performance.now()
        let last = startup ? first : undefined, raf, max = 0, previous = first, slowestTimer = 0, lastStamp, slowest
        const pulse = setInterval(() => {
          const now = performance.now()
          slowestTimer = Math.max(slowestTimer, now - previous)
          previous = now
        }, 25)
        const timer = setTimeout(() => finish(false), ms)
        function draw({ data }) {
          if ((data?.foliumDraw === 0 || data?.foliumDraw === 1) && Number.isFinite(data.at) &&
              Number.isFinite(data.gap) && data.gap > threshold) finish(true, data)
        }
        if (stage) window.addEventListener('message', draw)
        if (pcm) window.foliumTrace.tapDelay = delay => {
          // 短间隔诊断等起播稳定后再触发，原有百毫秒诊断仍覆盖首包之后的整曲。
          if (delay.gap > threshold && (!earlySignal || performance.now() - first >= 5000)) finish(true, delay)
        }
        function finish(triggered, hit) {
          const now = performance.now()
          if (stage) window.removeEventListener('message', draw)
          if (pcm) delete window.foliumTrace.tapDelay
          performance.mark('lm-folium-stop')
          cancelAnimationFrame(raf)
          clearInterval(pulse)
          clearTimeout(timer)
          const span = hit ? hit.gap : triggered ? now - last : Math.min(until ? 1500 : 1000, now - first)
          resolve({ triggered, threshold, at: Math.round(hit?.at ?? performance.timeOrigin + now - span), span, max, slowest,
            side: hit?.foliumDraw, graphMs: hit?.graph, notifyMs: hit ? performance.timeOrigin + now - hit.at - span : undefined,
            timerMax: Math.max(slowestTimer, now - previous), timerAge: now - previous,
            hidden: document.hidden, mediaTime: window.foliumTrace.lastTime })
        }
        function next(stamp) {
          const now = performance.now()
          if (last !== undefined && now - last > max) {
            max = now - last
            // 时间戳跳过多帧与收到旧帧后很久才执行回调的表现不同。
            slowest = { stampGap: lastStamp === undefined ? null : stamp - lastStamp, callbackAge: now - stamp,
              timerAge: now - previous, mediaTime: window.foliumTrace.lastTime }
          }
          if (!stage && !pcm && now - last > threshold) return finish(true)
          if (whole && window.foliumTrace.ended.length) return finish(false)
          if (until && window.foliumTrace.lastTime >= until) return finish(false)
          last = now
          lastStamp = stamp
          raf = requestAnimationFrame(next)
        }
        raf = requestAnimationFrame(next)
      }), { ms: length, threshold: earlySignal ? 50 : focus || startup ? 32 : stall ? 350 : stage ? 150 : 100,
        until: focus ? start + 3 : 0, startup: startup || whole, whole, stage, pcm, earlySignal })
      armed?.()
      sample = await observation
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
        return { ...sample, dataLossOccurred, ...summarizeTrace(traceEvents, sample.span, sample.side, pcm) }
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
