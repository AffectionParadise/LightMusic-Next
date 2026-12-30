import assert from 'node:assert/strict'
import { changed, readFrame } from './folia-gpu.mjs'

// 在隔离测试页按端口记录标量，不保留音频、原始频谱和歌词。
export function observeFolium() {
  const ports = new Map()
  const seen = new Set()
  const post = MessagePort.prototype.postMessage
  const create = AudioContext.prototype.createAnalyser
  const source = AudioContext.prototype.createMediaElementSource
  const read = AnalyserNode.prototype.getByteFrequencyData
  const trace = window.foliumTrace = {
    frames: [], created: 0, duplicates: 0, ended: [], reads: 0,
    reset() {
      trace.frames = []
      trace.duplicates = trace.reads = 0
      trace.ended = []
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
        const counts = {}
        let back = 0, maxPower = 0, minPower = 1
        for (const [i, f] of frames.entries()) {
          counts[f.source] = (counts[f.source] ?? 0) + 1
          if (f.id < frames[i - 1]?.id && f.session === frames[i - 1].session) back++
          maxPower = Math.max(maxPower, f.power)
          if (f.source !== 'silent') minPower = Math.min(minPower, f.power)
        }
        const formats = [...new Set(frames.filter(f => f.size).map(f => f.rate + '/' + f.size))]
        const linked = frames.filter(f => clocks.has(f.session + '/' + f.id)).length
        summary[side] = { counts, back, minPower, maxPower, formats, linked, shared: frames.filter(f => f.size > 1024).length }
      }
      return { ...summary, ended: trace.ended, elapsed: performance.now() - trace.start,
        reads: trace.reads, nodes: seen.size, duplicates: trace.duplicates, created: trace.created }
    }
  }
  MessagePort.prototype.postMessage = function (data, ...rest) {
    if (data?.config?.mode) ports.set(data.config.isPreviewMode ? 'studio' : 'main', this)
    const s = data?.spectrum
    if (s) {
      const side = this === ports.get('main') ? 'main' : this === ports.get('studio') ? 'studio' : 'closed'
      if (side === 'main') trace.lastTime = data.mediaTime
      if (s.session !== data.session || side === 'closed' || s.bins !== data.bins ||
          !Number.isFinite(s.power) || s.power < 0 || s.power > 1) throw Error('舞台帧归属或量程不符')
      trace.frames.push({ side, id: s.frameId, session: s.session, source: s.source,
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
