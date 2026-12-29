// 隔离窗口内旁路记录，整曲结束后一次性取回。每帧只留标量，避免存储音频或读回显存。
export function observeAmbient() {
  const api = AudioContext.prototype
  const attach = api.createMediaElementSource
  const media = new Set()
  let capture, lastRead, lastSignal
  const mark = (kind, value) => capture?.events.push({ kind, value, at: performance.now() })
  api.createMediaElementSource = function (el) {
    media.add(el)
    for (const type of ['playing', 'pause', 'seeking', 'seeked', 'ended', 'error']) {
      el.addEventListener(type, () => mark(type, el.currentTime))
    }
    return attach.call(this, el)
  }
  window.light.onSeek(c => mark('ack', c.time))
  document.addEventListener('pointerup', e => {
    if (e.target.matches?.('.seek-rail input')) mark('up', Number(e.target.value))
  }, true)
  const read = AnalyserNode.prototype.getByteFrequencyData
  AnalyserNode.prototype.getByteFrequencyData = function (bins) {
    read.call(this, bins)
    if (this.fftSize === 1024 || !capture) return
    lastRead = performance.now()
    const tick = document.timeline.currentTime
    if (tick !== null && capture.lastTick === tick && capture.lastNode === this) capture.duplicates++
    capture.lastNode = this
    capture.lastTick = tick
    capture.sampleRate = this.context.sampleRate
    capture.fftSize = this.fftSize
    // 过滤静音区和首尾的空数据，不把静止帧计为漏绘。
    lastSignal = bins.some(v => v > 30)
    capture.reads++
    capture.nodes.add(this)
    if (lastSignal && !capture.firstSignal) capture.firstSignal = lastRead
  }
  let delay = 0
  const Original = window.Worker
  window.Worker = class extends Original {
    constructor(url, options) {
      super(url, options)
      if (!String(url).includes('stillArtwork')) return
      mark('worker')
      let pending = 0
      this.addEventListener('message', () => pending--)
      this.postMessage = (...args) => {
        pending++
        if (capture) capture.inFlight = Math.max(capture.inFlight, pending)
        if (delay) setTimeout(() => super.postMessage(...args), delay)
        else super.postMessage(...args)
      }
    }
  }
  const proto = CanvasRenderingContext2D.prototype
  const scale = proto.scale
  const fill = proto.fillRect
  const rows = new WeakMap()
  proto.scale = function (x, y) {
    scale.call(this, x, y)
    if (!capture || this.canvas.dataset.scene !== 'player') return
    const series = this.canvas.parentElement?.matches('main') ? capture.page : capture.preview
    const f = { at: performance.now(), zoom: (x - 1) * 100, light: 0,
      read: lastRead, signal: lastSignal, fps: Number(this.canvas.dataset.linkFps),
      enhanced: this.canvas.hasAttribute('data-link-beat') }
    rows.set(this, f)
    series.push(f)
  }
  proto.fillRect = function (...args) {
    const f = rows.get(this)
    if (capture && f) f.light = Math.max(f.light, this.globalAlpha * 100)
    return fill.apply(this, args)
  }
  const player = () => [...media].find(el => !el.paused && !el.seeking && el.readyState >= 2)
  window.ambientTrace = {
    player, mark,
    ended: () => capture.events.some(e => e.kind === 'ended'),
    start(ms) {
      delay = ms
      lastRead = lastSignal = undefined
      capture = { start: performance.now(), initial: player()?.currentTime, page: [], preview: [],
        events: [], nodes: new Set(), reads: 0, duplicates: 0, inFlight: 0 }
    },
    finish() {
      delay = 0
      const result = { ...capture, end: performance.now(), nodes: capture.nodes.size, lastNode: undefined }
      capture = undefined
      return result
    }
  }
}

const round = value => Number.isFinite(value) ? +value.toFixed(2) : null
const quantile = (values, q) => round(values.sort((a, b) => a - b)[Math.ceil(values.length * q) - 1])

export function summarize(trace) {
  function surface(rows) {
    const gaps = [], lag = [], steps = [], changes = [], tiers = []
    let blanks = 0
    for (const [i, f] of rows.entries()) {
      if (f.fps && f.fps !== tiers.at(-1)?.[0]) tiers.push([f.fps, round(f.at - trace.start)])
      if (f.read != null && f.signal) lag.push(f.at - f.read)
      if (!i) continue
      const prev = rows[i - 1]
      if (f.signal && prev.signal) gaps.push(f.at - prev.at)
      steps.push(Math.abs(f.zoom - prev.zoom))
      changes.push(Math.abs(f.light - prev.light))
      if (prev.light > 3 && f.light < 0.2 && rows[i + 1]?.light > 3) blanks++
    }
    const response = trace.events.filter(e => e.kind === 'playing' || e.kind === 'seeked').map(e => {
      const f = rows.find(row => row.read >= e.at && row.signal)
      return [e.kind, round(f?.at - e.at)]
    })
    return {
      count: rows.length, fps: round(rows.length * 1000 / (trace.end - trace.start)),
      enhanced: rows.filter(f => f.enhanced).length,
      firstEnhanced: round(rows.find(f => f.enhanced)?.at - trace.start),
      firstSignalLag: round(rows.find(f => f.signal)?.at - trace.firstSignal),
      lag95: quantile(lag, 0.95), gap50: quantile(gaps, 0.5), gap95: quantile(gaps, 0.95), maxGap: quantile(gaps, 1),
      long50: gaps.filter(n => n > 50).length, long100: gaps.filter(n => n > 100).length,
      zoomStep: quantile(steps, 1), lightStep: quantile(changes, 1), blanks, tiers, response
    }
  }
  const page = surface(trace.page)
  const preview = surface(trace.preview)
  const sync = [], diff = []
  let p = 0
  for (const f of trace.preview) {
    while (p + 1 < trace.page.length && trace.page[p + 1].at <= f.at) p++
    const nearest = trace.page.slice(p, p + 2).sort((a, b) => Math.abs(a.at - f.at) - Math.abs(b.at - f.at))[0]
    if (nearest && f.signal && nearest.signal) {
      sync.push(Math.abs(nearest.at - f.at))
      diff.push(Math.abs(nearest.zoom - f.zoom))
    }
  }
  return {
    elapsed: round(trace.end - trace.start), reads: trace.reads, nodes: trace.nodes,
    sampleRate: trace.sampleRate, fftSize: trace.fftSize, duplicates: trace.duplicates,
    workers: trace.events.filter(e => e.kind === 'worker').length, inFlight: trace.inFlight,
    sync95: quantile(sync, 0.95), zoomDiff95: quantile(diff, 0.95), page, preview,
    events: trace.events.filter(e => e.kind !== 'worker').map(e => [e.kind, round(e.at - trace.start), round(e.value)])
  }
}
