// 原始采样加三个分数相位只用于旁路检测，不重采样音乐。跨渲染边界保留插值窗两侧。
const support = 32
const span = 2 * support
function sincPhase(phase) {
  const c = Float64Array.from({ length: span }, (_, k) => {
    const w = Math.PI * (k - support + 1 - phase)
    return (Math.sin(w) / w) * (0.42 + 0.5 * Math.cos(w / support) + 0.08 * Math.cos(2 * w / support))
  })
  const scale = c.reduce((a, b) => a + b)
  return c.map(x => x / scale)
}
const quarter = sincPhase(0.25), half = sincPhase(0.5)
// 兼容使用 BS.1770-5 附录 2 短 FIR 的接收器，明亮信号的通带波动可能超过长 sinc 估值。
// 另两个相位为这两相的反序。
const bsOuter = [14, 90, -161, 272, -487, 1125, 7964, -838, 390, -218, 122, -68]
const bsInner = [-239, 240, -424, 730, -1364, 3810, 6388, -1641, 832, -477, 271, -155]
function estimatePeak(x, base, peak) {
  // 用相邻四倍采样点拟合抛物线减少相间漏峰，顶点位于中心区间。
  let prior = 0, last = 0
  for (let i = 0; i <= 128; i++) {
    let a = 0, b = 0, c = 0
    for (let k = 0; k < support; k++) {
      const p = x[i + k], q = x[i + span - 1 - k]
      const u = quarter[k], v = quarter[span - 1 - k]
      a += p * u + q * v
      b += (p + q) * half[k]
      c += q * u + p * v
    }
    for (let k = 0; k < 4; k++) {
      const y = k === 0 ? x[i + support - 1] : k === 1 ? a : k === 2 ? b : c
      const v = Math.abs(last)
      if ((i || k > 1) && v > base && v >= Math.abs(prior) && v >= Math.abs(y)) {
        const d = Math.abs(2 * last - prior - y)
        peak = Math.max(peak, v + (d > 1e-12 ? (prior - y) ** 2 / (8 * d) : 0))
      }
      prior = last
      last = y
    }
    let u = 0, v = 0, w = 0, z = 0
    for (let k = 0; k < 12; k++) {
      const p = x[i + support - 6 + k], q = x[i + support + 5 - k]
      u += p * bsOuter[k]
      v += p * bsInner[k]
      w += q * bsOuter[k]
      z += q * bsInner[k]
    }
    const short = Math.max(Math.abs(u), Math.abs(v), Math.abs(w), Math.abs(z)) / 8192
    peak = Math.max(peak, Math.abs(a), Math.abs(b), Math.abs(c), short)
  }
  return peak
}

// 等下一块左右声道都就绪才释放前一块。共用增益保留反相素材的声像，保护级后禁止再加增益大于一的音量或混音环节。
export class PeakGuard {
  constructor(ahead) {
    this.left = ahead ? new Float32Array(128) : null
    this.right = ahead ? new Float32Array(128) : null
    this.window = new Float32Array(128 + span)
    this.bypassTime = Math.round(sampleRate * 0.06)
    this.holdTime = Math.round(sampleRate * 0.045)
    this.shortHold = Math.round(sampleRate * 0.008)
    this.fastRelease = 1 - Math.exp(-1 / (sampleRate * 0.032))
    this.release = 1 - Math.exp(-1 / (sampleRate * 0.14))
    this.reset()
  }
  reset() {
    this.left?.fill(0)
    this.right?.fill(0)
    this.bypass = this.hold = this.previousPeak = 0
    this.gain = this.bound = 1
    this.protected = false
    this.limit = 1
  }
  process(l, r, limiter, ceiling = 1, processed = false) {
    let peak = 0
    const n = l.length
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(l[i])) l[i] = 0
      if (!Number.isFinite(r[i])) r[i] = 0
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
    }
    const delayed = this.left?.length === n
    const active = delayed && (processed || limiter)
    const maximum = Math.min(ceiling, limiter ? 0.944060876 : 1)
    const guard = active || (delayed && this.protected)
    const limit = guard ? Math.min(this.limit, maximum) : maximum
    const samplePeak = peak
    // 系数绝对值之和小于三，低电平块不会越限，可免插值，旁路逐位一致。
    if (guard && Math.max(peak, this.previousPeak) * 3 > limit) {
      const x = this.window
      for (let i = 0; i < span; i++) x[i] = this.left[i + n - span]
      x.set(l, span)
      peak = estimatePeak(x, limit * 0.8, peak)
      for (let i = 0; i < span; i++) x[i] = this.right[i + n - span]
      x.set(r, span)
      peak = estimatePeak(x, limit * 0.8, peak)
    }
    // 两块均未超限后精确恢复单位增益，避免指数释放无法完全回到原值而衰减干声。
    if (!processed && !limiter && this.protected) this.bypass = this.bypassTime
    if (processed || limiter || samplePeak > 1) this.bypass = 0
    this.protected = !!(processed || limiter)
    this.limit = maximum
    this.previousPeak = samplePeak
    const bound = peak > limit ? limit / peak : 1
    const current = delayed ? this.bound : bound
    const start = Math.min(this.gain, current)
    let gain = start
    // 孤立小峰不应压低下一音。严重过载尤其低音和长尾使用慢包络，每个立体声块计算一次，保留直通路径。
    const depth = guard ? Math.max(0, Math.min(1, (0.84 - Math.min(bound, start)) / 0.34)) : 1
    const slow = depth * depth * (3 - 2 * depth)
    const release = this.fastRelease + slow * (this.release - this.fastRelease)
    if (bound < start || current < this.gain)
      this.hold = Math.round(this.shortHold + slow * (this.holdTime - this.shortHold))
    const restore = this.bypass && !guard && current === 1 && bound === 1
    if (restore) this.hold = 0
    for (let i = 0; i < n; i++) {
      if (restore && this.bypass) {
        gain += (1 - gain) / this.bypass--
      } else if (bound < start) {
        // 插值窗到达延迟块右端前完成起效。
        const t = guard ? Math.min(1, (i + 1) / (n - span)) : (i + 1) / n
        gain = start + (bound - start) * t * t * (3 - 2 * t)
      } else if (this.hold > 0) this.hold--
      else gain = Math.min(bound, current, gain + (1 - gain) * release)
      if (delayed) {
        const a = this.left[i], b = this.right[i]
        this.left[i] = l[i]
        this.right[i] = r[i]
        l[i] = a * gain
        r[i] = b * gain
      } else {
        l[i] *= gain
        r[i] *= gain
      }
    }
    this.gain = gain
    this.bound = bound
  }
}

// 系数插值等价于同一历史的两路 FIR 输出交叉淡化，每声道只需一次点积。
export class StereoMorph {
  constructor() {
    this.taps = new Float64Array(257)
    this.steps = new Float64Array(257)
    this.taps[0] = this.mid = this.side = this.size = 1
    this.remaining = 0
    this.identity = [1]
    this.target = this.identity
    this.midTarget = this.sideTarget = 1
  }
  configure(data) {
    const mid = 1 - (data.karaoke || 0) / 100
    const side = 1 + (data.stereo || 0) / 100
    const taps = data.taps || this.identity
    if (!data.reset && mid === this.midTarget && side === this.sideTarget &&
        taps.length === this.target.length && taps.every((x, i) => x === this.target[i])) return
    this.midTarget = mid
    this.sideTarget = side
    this.target = taps
    this.size = Math.max(this.size, taps.length)
    const frames = Math.round(sampleRate * 0.015)
    this.remaining = data.reset ? 0 : frames
    if (!this.remaining) return this.finish()
    this.midStep = (mid - this.mid) / frames
    this.sideStep = (side - this.side) / frames
    for (let i = 0; i < this.size; i++) this.steps[i] = ((taps[i] ?? 0) - this.taps[i]) / frames
  }
  finish() {
    this.mid = this.midTarget
    this.side = this.sideTarget
    this.taps.fill(0)
    this.taps.set(this.target)
    this.size = this.target.length
  }
  advance() {
    if (--this.remaining === 0) return this.finish()
    this.mid += this.midStep
    this.side += this.sideStep
    for (let k = 0; k < this.size; k++) this.taps[k] += this.steps[k]
  }
}

// 立体声峰值检测使用 6 dB 软拐点，仅衰减，调阈值不能自动补偿弱音增益。
export class LinkedCompressor {
  constructor() {
    this.attack = 1 - Math.exp(-1 / (0.004 * sampleRate))
    this.release = 1 - Math.exp(-1 / (0.115 * sampleRate))
    this.disable = 1 - Math.exp(-1 / (0.009 * sampleRate))
    this.reset()
  }
  reset() {
    this.gain = 1
    this.peak = 0
  }
  configure({ reset, ratio = 1, threshold = -18 }) {
    if (reset) this.reset()
    this.slope = 1 - 1 / Math.max(1, ratio)
    this.threshold = threshold
    this.knee = 10 ** ((threshold - 3) / 20)
  }
  level(l, r) {
    if (!this.slope) {
      this.peak = 0
      if (this.gain >= 0.999999) return (this.gain = 1)
      this.gain += (1 - this.gain) * this.disable
      return this.gain
    }
    this.peak = Math.max(Math.abs(l), Math.abs(r), this.peak * (1 - this.release))
    let target = 1
    if (this.peak > this.knee) {
      const over = 20 * Math.log10(this.peak) - this.threshold
      const reduction = over >= 3 ? over : (over + 3) ** 2 / 12
      target = 10 ** (-this.slope * reduction / 20)
    }
    this.gain += (target - this.gain) * (target < this.gain ? this.attack : this.release)
    return this.gain
  }
}
