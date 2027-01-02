import assert from 'node:assert/strict'
import { changed, readFrame } from './folia-gpu.mjs'

// 在渲染窗口内单独记录状态到达和首包时间，避免把跨进程轮询延迟算进切歌。
export function beginFoliumHandoff({ type, before }) {
  const start = performance.now()
  const mark = { origin: performance.timeOrigin + start }
  const off = window.light.onQueueUpdate(s => {
    if (s.session === before) return
    const elapsed = Math.round(performance.now() - start)
    mark.session ??= elapsed
    if (s.outputInfo) mark.device ??= elapsed
    if (s.startedSession === s.session) mark.started ??= elapsed
  })
  window.foliumTrace.live = session => {
    if (session !== before) mark.spectrum ??= Math.round(performance.now() - start)
  }
  window.finishHandoff = () => {
    off()
    delete window.foliumTrace.live
    return mark
  }
  return window.light.send({ type })
}

export async function waitForFoliumSong(pair, index) {
  try {
    await Promise.all(pair.map(frame => frame.waitForFunction(i => window.starTrace.resumed(i), index)))
  } catch (error) {
    // 不重试、不延长时限。分别保留两侧的测试序号、首绘与最近时间，帮助区分挂载和时钟异常。
    const states = await Promise.all(pair.map(frame => frame.evaluate(() => window.starTrace.finish())
      .catch(() => ({ detached: frame.isDetached() }))))
    console.log('handoff failure', index, JSON.stringify(states))
    throw error
  }
}

// 新建的沙箱可能先运行内嵌时钟，再收到自动化框架的初始化脚本。仅在隔离测试页给带时钟的
// 文档前置同一组探针，让首次初始化、绘制监听与延迟队列都先于舞台安装。宿主仍按原样装载页面。
export function observeStageDocument(probes) {
  if (window === window.top || location.href === 'about:srcdoc' || window.foliumProbesInstalled) return
  const proto = HTMLIFrameElement.prototype
  const original = Object.getOwnPropertyDescriptor(proto, 'srcdoc')
  Object.defineProperty(proto, 'srcdoc', { ...original, set(value) {
    if (typeof value === 'string' && this.hasAttribute('data-folia-clock'))
      value = value.replace(/<script\b/i, token => '<script>' + probes + '</script>' + token)
    original.set.call(this, value)
  } })
  window.foliumProbesInstalled = true
}

// 在隔离测试页按端口记录标量，不保留音频、原始频谱和歌词。
export function observeFolium() {
  const ports = new Map()
  const seen = new Set()
  const post = MessagePort.prototype.postMessage
  const create = AudioContext.prototype.createAnalyser
  const source = AudioContext.prototype.createMediaElementSource
  const read = AnalyserNode.prototype.getByteFrequencyData
  const trace = window.foliumTrace = {
    frames: [], created: 0, duplicates: 0, ended: [], reads: 0, stalls: [], tasks: [],
    reset() {
      trace.frames = []
      trace.duplicates = trace.reads = 0
      trace.ended = []
      delete trace.mediaEvent
      delete trace.clockSpan
      trace.stalls = []
      trace.tasks = []
      seen.clear()
      trace.start = performance.now()
    },
    report(side) {
      const port = ports.get(side)
      if (!port) throw Error('没有收到舞台配置 ' + side)
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          port.removeEventListener('message', receive)
          reject(Error('舞台未回复采样诊断 ' + side))
        }, 2500)
        function receive({ data }) {
          if (!data?.samplingReport) return
          clearTimeout(timeout)
          port.removeEventListener('message', receive)
          resolve(data.samplingReport.folium)
        }
        port.addEventListener('message', receive)
        post.call(port, { sampleProbe: true })
      })
    },
    summary(clockIds = []) {
      const summary = {}
      const clocks = new Set(clockIds)
      for (const side of ['main', 'studio']) {
        const frames = trace.frames.filter(item => item.side === side)
        const gaps = []
        const counts = {}
        let back = 0, maxPower = 0, minPower = 1
        for (const [i, f] of frames.entries()) {
          counts[f.source] = (counts[f.source] ?? 0) + 1
          if (f.id < frames[i - 1]?.id && f.session === frames[i - 1].session) back++
          const gap = f.sent - frames[i - 1]?.sent
          if (gap > 100 && gaps.length < 12) gaps.push({ at: f.sent - gap, gap })
          maxPower = Math.max(maxPower, f.power)
          if (f.source !== 'silent') minPower = Math.min(minPower, f.power)
        }
        const formats = [...new Set(frames.filter(f => f.size).map(f => f.rate + '/' + f.size))]
        const linked = frames.filter(f => clocks.has(f.session + '/' + f.id)).length
        // 只比较主舞台连续播放区间内已发出的时钟，排除起播前和自然结束后的静音时钟。
        const live = new Set(frames.filter(f => f.source === 'live').map(f => f.session + '/' + f.id))
        const from = clockIds.findIndex(key => live.has(key))
        const to = clockIds.findLastIndex(key => live.has(key))
        const matching = from < 0 ? [] : clockIds.slice(from, to + 1)
        const missing = matching.filter(key => !live.has(key)).length
        summary[side] = { counts, back, gaps, minPower, maxPower, formats, linked, clocks: matching.length, missing,
          shared: frames.filter(f => f.size > 1024).length }
      }
      return { ...summary, ended: trace.ended, clockSpan: trace.clockSpan,
        stalls: trace.stalls, tasks: trace.tasks, elapsed: performance.now() - trace.start,
        reads: trace.reads, nodes: seen.size, duplicates: trace.duplicates, created: trace.created }
    }
  }
  if (window === window.top && PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    new PerformanceObserver(list => {
      for (const task of list.getEntries()) {
        if (!(task.startTime >= trace.start) || task.duration < 80 || trace.tasks.length >= 12) continue
        trace.tasks.push({ at: Math.round(performance.timeOrigin + task.startTime), duration: task.duration, scope: task.name })
      }
    }).observe({ type: 'longtask' })
  }
  // 只在主窗口观察长动画帧。保留时段和脚本开销，避免把同步停顿一概归因于着色器。
  if (window === window.top && PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    new PerformanceObserver(list => {
      for (const frame of list.getEntries()) {
        if (!(frame.startTime >= trace.start) || frame.duration < 80 || trace.stalls.length >= 12) continue
        trace.stalls.push({ at: Math.round(performance.timeOrigin + frame.startTime),
          duration: Math.round(frame.duration), scripts: Math.round(frame.scripts.reduce((sum, s) => sum + s.duration, 0)),
          render: frame.renderStart ? Math.round(frame.startTime + frame.duration - frame.renderStart) : 0 })
      }
    }).observe({ type: 'long-animation-frame' })
  }
  MessagePort.prototype.postMessage = function (data, ...rest) {
    if (data?.config?.mode) ports.set(data.config.isPreviewMode ? 'studio' : 'main', this)
    const s = data?.spectrum
    if (s) {
      const side = this === ports.get('main') ? 'main' : this === ports.get('studio') ? 'studio' : 'closed'
      if (side === 'main') trace.lastTime = data.mediaTime
      if (s.session !== data.session || side === 'closed' || s.bins !== data.bins ||
          !Number.isFinite(s.power) || s.power < 0 || s.power > 1) throw Error('舞台帧归属或量程不符')
      trace.frames.push({ side, id: s.frameId, session: s.session, source: s.source, sent: data.sent,
        rate: s.sampleRate, size: s.fftSize, power: s.power })
      if (side === 'main' && s.source === 'live') trace.live?.(s.session)
    }
    return post.call(this, data, ...rest)
  }
  AudioContext.prototype.createAnalyser = function () {
    trace.created++
    return create.call(this)
  }
  AudioContext.prototype.createMediaElementSource = function (media) {
    for (const type of ['playing', 'waiting', 'seeking', 'ratechange', 'ended'])
      media.addEventListener(type, () => trace.mediaEvent?.(type, media, this))
    media.addEventListener('ended', () => trace.ended.push(media.currentTime))
    return source.call(this, media)
  }
  const last = new WeakMap()
  AnalyserNode.prototype.getByteFrequencyData = function (bytes) {
    read.call(this, bytes)
    // 音频图原有的 1,024 点播放时钟单独保留，只统计共享的背景分析器。
    if (this.fftSize === 1024) return
    const tick = document.timeline.currentTime
    if (tick !== null && last.get(this) === tick) trace.duplicates++
    last.set(this, tick)
    seen.add(this)
    trace.reads++
  }
}

// 提示词、文字 PV 和编号场景在沙箱子页绘制。要等临时空白页完成导航才能检查真正的画布。
export async function foliumScene(host, mode) {
  if (!/^mod:lizi-\d+-/.test(mode) && !['mod:visualizer-prompt:prompt', 'mod:visualizer-kinetic:kinetic'].includes(mode))
    return host
  const element = await host.locator('iframe[srcdoc]').first().elementHandle()
  const child = await element.contentFrame()
  await child.waitForURL('about:srcdoc', { waitUntil: 'load' })
  return child
}

// 模组可以只读取时钟，不能把没有注册 onFrame 或没有调用音频接口视为加载失败。
export async function checkFoliumPair(page, win, mode, session, gl2, preset) {
  const created = await page.evaluate(() => window.foliumTrace.created)
  const read = side => page.evaluate(side => window.foliumTrace.report(side), side)
  await page.locator('.folia-launch').click()
  await page.locator('.folia-current button:last-child').click()
  const workspace = page.locator('.fx-workspace')
  try {
    const editor = workspace.locator('.fx-screen iframe.folia[data-stage-state=ready]')
    await editor.waitFor()
    const child = await (await editor.elementHandle()).contentFrame()
    await child.locator('#stage[data-mode="' + mode + '"]').waitFor({ state: 'attached' })
    if (preset) await child.locator('[data-motion-preset="' + preset + '"] .yura-kinetic').waitFor()
    const scene = await foliumScene(child, mode)
    await scene.waitForLoadState('load')
    if (gl2) await scene.waitForFunction(() => window.__foliaDraws?.gl2 > 0)
    if (mode === 'mod:lizi-701-daw-lens:stage') await scene.waitForFunction(() => window.__foliaDraws?.gl1 > 0)
    await scene.waitForFunction(() => window.document.body?.childElementCount > 0)
    const rect = await editor.boundingBox()
    assert.ok(rect && rect.width > 0 && rect.height > 0)
    const capture = async () => Buffer.from((await readFrame(win, rect, false)).bytes, 'base64')
    const first = await capture()
    await page.waitForTimeout(550)
    let pixels = changed(first, await capture())
    // 个别样式仅在换行时更新，保留原行四秒的观察区间。
    if (pixels < 20) {
      await page.waitForTimeout(4000)
      pixels = changed(first, await capture())
    }
    assert.ok(pixels >= 20, '参数预览未观察到有效画面变化 ' + pixels)
    const gl = await scene.evaluate(() => window.__foliaDraws)
    assert.ok(gl && !gl.failed && !gl.lost, 'Preview WebGL failed')
    const main = await read('main')
    const studio = await read('studio')
    assert.equal(main.session, session)
    assert.equal(studio.session, session)
    assert.equal(main.source, 'live')
    assert.equal(studio.source, 'preview')
    const stats = await page.evaluate(() => window.foliumTrace.summary())
    assert.equal(stats.created, created)
    assert.ok(!stats.main.counts.preview && !stats.studio.counts.live && stats.studio.counts.preview > 0)
    assert.equal(stats.main.back + stats.studio.back + stats.duplicates, 0)
    return { live: stats.main.counts.live, preview: stats.studio.counts.preview, pixels, gl: gl.gl1 + gl.gl2,
      consumed: [main.consumed, studio.consumed], callbacks: [main.presented, studio.presented] }
  } finally {
    await page.keyboard.press('Escape')
    await workspace.waitFor({ state: 'detached' })
    // 参数编辑先返回样式目录，再关闭目录，避免下一轮被上一层对话框挡住。
    await page.locator('.style-tune-current:focus').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.style-tools').waitFor({ state: 'detached' })
  }
}

// 编号舞台每帧可发出数百次绘制指令。按文档时钟归并，单独记录实际收到的歌词时钟和频谱。
export function observeEmbeddedDraws() {
  // 每个内嵌文档只保留一份绘制计数和一对消息监听器。
  if (location.href !== 'about:srcdoc' || window.starTrace) return
  let tick, start, last, first, calls, ticks, packets, audible, time, playing, lastPacket, maxPacketGap, lost = 0
  let song, firstSongDraw, keywords, spectra, inits, songTick, resumedPosition
  let lastTick, maxTickGap, beforeDraw, canvas, redraws, wrongTime, fullRedraws, deferred
  let peakAge, signals, expired, gpuChecks, gpuBusy, earlySignals, earlyDraws
  const packetStalls = []
  const packetDelays = []
  const tickStalls = []
  const stalls = []
  let traceSide, earlyTrace
  const changes = []
  const gaps = []
  // 传送门整曲前半段可能已出现十余次百毫秒抖动。保留最长的十二段并维持发生顺序，
  // 否则后半段数秒的呈现停顿只有最大值，无法按时间与同一批 PCM 核对。
  function recordStall(rows, entry) {
    if (rows.length === 12) {
      const shortest = rows.reduce((a, b) => a.gap <= b.gap ? a : b)
      if (entry.gap <= shortest.gap) return
      rows.splice(rows.indexOf(shortest), 1)
    }
    rows.push(entry)
  }
  const reset = () => {
    start = performance.now()
    last = tick = first = lastPacket = undefined
    lastTick = beforeDraw = deferred = undefined
    songTick = resumedPosition = undefined
    tickStalls.length = maxTickGap = redraws = wrongTime = fullRedraws = 0
    earlySignals = earlyDraws = 0
    packetDelays.length = packetStalls.length = peakAge = signals = expired = 0
    gpuChecks = gpuBusy = 0
    stalls.length = changes.length = gaps.length = calls = ticks = packets = audible = maxPacketGap = 0
    keywords = spectra = inits = 0
  }
  reset()
  window.addEventListener('webglcontextlost', () => lost++, true)
  window.addEventListener('message', ({ source, data }) => {
    if (source !== window.parent || data?.__c100 !== 1) return
    if (data.type === 'init' || data.type === 'tick' || data.type === 'live') deferred = undefined
    if (data.type === 'kw') keywords++
    if (data.type === 'init') {
      inits++
      const name = data.payload.song?.name
      // 区分换曲、占位行和歌词回填，避免把同一首歌的重复初始化当成多次切歌。
      if (changes.length < 8) changes.push({
        ms: Math.round(performance.now() - start), changed: name !== song,
        lines: data.payload.lines?.length, duration: Math.round(data.payload.duration),
        position: Number.isFinite(time) ? Math.round(time * 1000) : null
      })
      if (name !== song) {
        // 只认测试用标题，不向日志写入媒体元数据。首绘计时从新歌曲初始化后开始。
        song = name
        firstSongDraw = undefined
        songTick = resumedPosition = undefined
        audible = 0
      }
    }
    if (data.type === 'tick') {
      const now = performance.now()
      if (lastTick !== undefined) maxTickGap = Math.max(maxTickGap, now - lastTick)
      if (now - lastTick > 100)
        recordStall(tickStalls, { at: Math.round(performance.timeOrigin + lastTick), gap: Math.round(now - lastTick) })
      lastTick = now
      ticks++
      time = data.payload.time
      songTick = time
      playing = data.payload.playing
    }
    if (data.type === 'live') {
      const signal = data.payload.lmRedraw
      const age = signal ? Date.now() - signal.sent : null
      if (signal) {
        beforeDraw = calls
        signals++
        if (signal.early) earlySignals++
        peakAge = Math.max(peakAge, age)
        if (age < 0 || age >= 100) expired++
      }
      const now = performance.now()
      const delay = window.paintDelay
      if (delay && !delay.elapsed && delay.arrivals.length < 64) {
        // 只在注入停绘期间记录到达顺序，区分包过期、两次送达过近及单纯的频段更新。
        delay.arrivals.push({
          at: Math.round(now - delay.start), gap: Math.round((now - last) * 10) / 10,
          age, sent: signal?.sent, issuedAt: signal?.issuedAt, playing, hidden: document.hidden
        })
      }
      // 端口短时迟到和跨过频谱有效期分开保留，避免一次长测中前者掩盖后者。
      if (now - lastPacket > 100)
        recordStall(now - lastPacket >= 350 ? packetStalls : packetDelays, {
          at: Math.round(performance.timeOrigin + lastPacket), gap: Math.round(now - lastPacket),
          age, signals, hidden: document.hidden })
      if (lastPacket !== undefined) maxPacketGap = Math.max(maxPacketGap, now - lastPacket)
      lastPacket = now
      packets++
      if (data.payload.spectrum?.length) spectra++
      if (data.payload.level > 0) audible++
    }
  }, true)
  function afterDraw({ source, data }) {
    if (source !== window.parent || beforeDraw === undefined || !data?.payload?.lmRedraw) return
    const drew = calls > beforeDraw
    beforeDraw = undefined
    if (drew) recordDraw(data.payload, false)
    else deferred = data.payload
  }
  function recordDraw(payload, delayed) {
    const delay = window.paintDelay
    if (delay && !delay.elapsed && delay.arrivals.length) {
      const entry = delay.arrivals.at(-1)
      entry.drew = true
      if (delayed) entry.deferredMs = Math.round(performance.now() - delay.start) - entry.at
    }
    redraws++
    if (payload.lmRedraw.early) earlyDraws++
    const state = window.__stage?.()
    if (state?.t !== payload.lmRedraw.time) wrongTime++
    if (payload.spectrum?.length && state?.spectrumBins === payload.spectrum.length) fullRedraws++
    if (!window.paintDelay || window.paintDelay.elapsed) return
    const images = window.paintDelay.images
    if (!fullRedraws && images.length >= 2) return
    // 只读回停绘期间的画面，恢复后的常规帧不能参与比较。玻璃视窗每次补绘同时采集缩略图和细节。
    function capture(width, height) {
      const image = document.createElement('canvas')
      image.width = width
      image.height = height
      const ctx = image.getContext('2d')
      ctx.drawImage(canvas, 0, 0, width, height)
      return new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer)
    }
    images.push({ sample: capture(80, 48), detail: fullRedraws ? capture(320, 192) : undefined })
  }
  const proto = WebGL2RenderingContext.prototype
  const query = proto.clientWaitSync
  if (query) proto.clientWaitSync = function (sync, flags, timeout) {
    const status = query.call(this, sync, flags, timeout)
    if ((beforeDraw !== undefined || deferred) && !flags && !timeout) {
      gpuChecks++
      if (status === this.TIMEOUT_EXPIRED) gpuBusy++
    }
    return status
  }
  for (const op of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
    const draw = proto[op]
    proto[op] = function (...args) {
      const current = document.timeline.currentTime
      // 延后的补绘在消息处理结束后才进入 WebGL。只认下一次实际绘制，要求位置相符，
      // 在整次绘制返回后取像素。恢复回调、后续时钟或已过期的旧包不能用于确认。
      let delayed
      if (deferred) {
        const signal = deferred.lmRedraw
        const age = Date.now() - signal.sent
        if (age >= 0 && age < 100 && window.__stage?.()?.t === signal.time &&
            (!window.paintDelay || !window.paintDelay.elapsed)) delayed = deferred
        deferred = undefined
      }
      // 合成停顿时文档时钟也可能冻结。每次中继只用它的第一条真实绘制指令划分新帧。
      if (tick !== current || beforeDraw === calls || delayed) {
        canvas = this.canvas
        const now = performance.now()
        first ??= performance.timeOrigin + now
        if (song) firstSongDraw ??= performance.timeOrigin + now
        if (last !== undefined) gaps.push(now - last)
        // 两侧可能先后就绪。以新歌收到自己的时钟及非零频谱之后真正绘制的帧为准，不能沿用旧歌位置。
        if (song && playing && audible && gaps.length && Number.isFinite(songTick) && songTick >= 0 && songTick < 2)
          resumedPosition ??= songTick
        // 由真实的 WebGL 绘制边界标记卡顿，父窗口仍有动画回调时也能封存对应的追踪。
        if (traceSide !== undefined && (earlyTrace ? now - start >= 5000 && now - last > 50 : now - last > 150)) {
          performance.mark('lm-folium-draw-' + traceSide)
          window.top.postMessage({ foliumDraw: traceSide, at: performance.timeOrigin + last, gap: now - last }, '*')
          traceSide = undefined
        }
        if (now - last > 100) recordStall(stalls, {
          at: Math.round(performance.timeOrigin + last), gap: Math.round(now - last),
          timeline: Math.round(current - tick), time: Math.round(time * 1000)
        })
        tick = current
        last = now
      }
      calls++
      const result = draw.apply(this, args)
      if (delayed) queueMicrotask(() => recordDraw(delayed, true))
      return result
    }
  }
  window.starTrace = {
    reset(side, early = false) {
      reset()
      traceSide = side
      earlyTrace = early
      // 捕获阶段先记下绘制次数，舞台就绪后在其消息处理器后检查同一条消息。
      // 子文档的加载事件与舞台就绪没有固定顺序。重复测量复用同一个处理器。
      window.addEventListener('message', afterDraw)
    },
    get ready() { return gaps.length > 1 },
    get time() { return time },
    resumed(index) {
      return song === '舞台测试 ' + index && resumedPosition !== undefined && playing
    },
    finish() {
      const sorted = [...gaps].sort((a, b) => a - b)
      const round = n => Math.round(n * 10) / 10
      const p = value => round(sorted[Math.ceil(gaps.length * value) - 1])
      const lines = window.__stage?.()?.lines
      return {
        draws: calls ? gaps.length + 1 : 0, calls, ticks, packets, audible, time, playing, lost, first,
        stageLines: Number.isSafeInteger(lines) ? lines : undefined,
        keywords, spectra, inits, changes: changes.slice(), stalls: stalls.slice(), firstSongDraw,
        resumedPosition, songIndex: ['舞台测试 0', '舞台测试 1'].indexOf(song),
        maxTickGap: round(maxTickGap), tickStalls: tickStalls.slice(), redraws, wrongTime, fullRedraws,
        signals, earlySignals, earlyDraws, expired, peakAge, gpuChecks, gpuBusy,
        packetStalls: packetStalls.slice(), packetDelays: packetDelays.slice(),
        width: innerWidth, height: innerHeight, maxPacketGap: round(maxPacketGap),
        fps: round(1000 * gaps.length / (performance.now() - start)),
        p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1),
        over50: gaps.filter(n => n > 50).length, over100: gaps.filter(n => n > 100).length
      }
    }
  }
}

// 星潮每次绘制前清空一次画布。记录调用时间，避免每帧从显存读取像素。
export function observeStardrift() {
  const proto = CanvasRenderingContext2D.prototype
  const clear = proto.clearRect
  let last, tick, start, duplicates, fail = false, slowUntil = 0, faults = 0
  const gaps = []
  const reset = () => {
    start = performance.now()
    last = tick = undefined
    gaps.length = duplicates = 0
  }
  reset()
  proto.clearRect = function (...args) {
    if (this.canvas.isConnected && this.canvas.closest('[data-folium-kind=visualizer]')) {
      const now = performance.now()
      if (last !== undefined) gaps.push(now - last)
      if (tick === document.timeline.currentTime) duplicates++
      tick = document.timeline.currentTime
      last = now
      if (fail) {
        fail = false
        faults++
        throw new Error('Folium test draw failure')
      }
      if (now < slowUntil) {
        // 仅合成音频故障场景调用，单次占用限制在约 11 毫秒。
        while (performance.now() - now < 11) { /* 模拟单个模组同步绘制超支 */ }
      }
    }
    return clear.apply(this, args)
  }
  window.starTrace = {
    reset,
    inject() {
      fail = true
      slowUntil = performance.now() + 1200
    },
    finish() {
      const sorted = [...gaps].sort((a, b) => a - b)
      const round = n => Math.round(n * 10) / 10
      return {
        draws: last === undefined ? 0 : gaps.length + 1, duplicates, faults,
        fps: round(1000 * gaps.length / (performance.now() - start)),
        p50: round(sorted[Math.ceil(gaps.length * 0.5) - 1]),
        p95: round(sorted[Math.ceil(gaps.length * 0.95) - 1]), max: round(sorted.at(-1)),
        over100: gaps.filter(n => n > 100).length
      }
    }
  }
}
