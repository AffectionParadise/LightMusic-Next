import { StereoTone } from './stereoTone.js'

// 切换时保留两套独立的 DDC 级联，避免跨耳机插值极点产生共振。
class DeviceBank {
  constructor(plan) {
    this.filters = []
    this.gain = plan.gain
    this.key = plan.key
    const c = plan.coefficients
    for (let i = 0; i < c.length; i += 5) {
      const filter = new StereoTone()
      filter.configure(c.slice(i, i + 5), 0)
      this.filters.push(filter)
    }
  }
  sample(x, channel) {
    x *= this.gain
    for (let i = 0; i < this.filters.length; i++) x = this.filters[i].filter(x, channel)
    return x
  }
  reset() {
    for (const filter of this.filters) filter.state.fill(0)
  }
}

// 按 128 帧均匀分区，不增加块延迟。首区直接使用当前输入，其余频谱在首次使用前逐回调准备，
// 处理时不分配傅里叶变换缓存。
const reverse = Uint8Array.from({ length: 256 }, (_, i) => {
  let j = 0
  for (let b = 0; b < 8; b++) { j = 2 * j + (i & 1); i >>= 1 }
  return j
})
const cosines = Float64Array.from(reverse, (_, i) => Math.cos(i * Math.PI / 128))
const sines = Float64Array.from(reverse, (_, i) => Math.sin(i * Math.PI / 128))
function transform(real, imag, inverse) {
  for (let i = 0; i < 256; i++) {
    const j = reverse[i]
    if (i >= j) continue
    const a = real[i], b = imag[i]
    real[i] = real[j]; imag[i] = imag[j]
    real[j] = a; imag[j] = b
  }
  for (let half = 1; half < 256; half *= 2) {
    const step = 128 / half
    for (let i = 0; i < 256; i += 2 * half) {
      for (let j = i, k = 0; j < i + half; j++, k += step) {
        const p = j + half, c = cosines[k], s = inverse ? sines[k] : -sines[k]
        const a = real[p] * c - imag[p] * s, b = real[p] * s + imag[p] * c
        real[p] = real[j] - a
        imag[p] = imag[j] - b
        real[j] += a
        imag[j] += b
      }
    }
  }
}

class HeadphoneEar {
  constructor(curve) {
    this.curve = curve
    this.count = Math.ceil(curve.length / 128)
    this.filters = new Float32Array(258 * this.count)
    this.history = new Float32Array(258 * this.count)
    this.re = new Float64Array(256)
    this.im = new Float64Array(256)
    this.overlap = new Float32Array(128)
    this.input = new Float32Array(128)
    this.built = 0
    this.reset()
  }
  reset() {
    this.history.fill(0)
    this.input.fill(0)
    this.overlap.fill(0)
    this.block = this.age = this.pending = 0
  }
  spectrum(x, start, dest, offset) {
    const r = this.re, s = this.im
    for (let k = 0; k < 128; k++) r[k] = x[start + k] ?? 0
    r.fill(0, 128)
    s.fill(0)
    transform(r, s, false)
    for (let k = 0; k <= 128; k++) {
      dest[offset + k] = r[k]
      dest[offset + k + 129] = s[k]
    }
  }
  render(x, out) {
    const h = this.filters, a = this.history, r = this.re, s = this.im
    for (let from = 0; from < x.length;) {
      const n = Math.min(128 - this.pending, x.length - from)
      for (let j = 0; j < n; j++) this.input[this.pending + j] = x[from + j]
      if (this.built <= this.age && this.built < this.count) {
        this.spectrum(this.curve, this.built * 128, h, this.built * 258)
        this.built++
      }
      this.spectrum(this.input, 0, a, this.block * 258)
      r.fill(0)
      s.fill(0)
      for (let p = 0, b = this.block; p <= this.age; p++) {
        let u = b * 258, v = p * 258
        for (let k = 0; k <= 128; k++, u++, v++) {
          r[k] += a[u] * h[v] - a[u + 129] * h[v + 129]
          s[k] += a[u] * h[v + 129] + a[u + 129] * h[v]
        }
        if (--b < 0) b = this.count - 1
      }
      for (let k = 1; k < 128; k++) {
        r[256 - k] = r[k]
        s[256 - k] = -s[k]
      }
      transform(r, s, true)
      for (let j = 0; j < n; j++) {
        const idx = this.pending + j
        out[from + j] = this.overlap[idx] + r[idx] / 256
      }
      from += n
      this.pending += n
      if (this.pending === 128) {
        for (let k = 0; k < 128; k++) this.overlap[k] = r[128 + k] / 256
        if (++this.block >= this.count) this.block = 0
        if (this.age < this.count - 1) this.age++
        this.pending = 0
        this.input.fill(0)
      }
    }
  }
}
class HeadphonePair {
  constructor(plan) {
    this.key = plan.key
    this.lead = plan.lead
    this.ears = plan.ears.map(h => new HeadphoneEar(h))
    this.a = new Float32Array(128)
    this.b = new Float32Array(128)
  }
  prime() {
    // 输入输出同时淡化。冷启动的 FIR 在首采样出现阶跃，强反射可能在输出淡化后重现该阶跃，
    // 如录音室第 1729 帧的强回声。
    this.rise = this.remaining = Math.ceil(sampleRate * 0.012)
  }
  render(l, r) {
    if (this.remaining) {
      for (let i = 0; i < l.length; i++) {
        const t = this.remaining ? 1 - this.remaining-- / this.rise : 1
        const w = t * t * (3 - 2 * t)
        this.a[i] = l[i] * w
        this.b[i] = r[i] * w
      }
      // 傅里叶变换写出前先复制输入块。
      l = this.a
      r = this.b
    }
    this.ears[0].render(l, this.a)
    this.ears[1].render(r, this.b)
  }
  reset() {
    this.remaining = 0
    for (const ear of this.ears) ear.reset()
  }
}

export class DeviceCorrection {
  constructor() {
    this.frames = Math.ceil(sampleRate * 0.02)
    this.current = this.next = this.requested = null
    this.left = 0
  }
  configure(plan) {
    if (this.requested?.key === plan?.key) return
    this.requested = plan?.ears ? new HeadphonePair(plan) : plan ? new DeviceBank(plan) : null
    if (!this.left) this.start()
  }
  start() {
    this.next = this.requested
    this.left = this.current === this.next ? 0 : this.frames
  }
  reset() {
    this.current = this.next = this.requested
    this.current?.reset()
    this.left = 0
  }
  process(l, r) {
    for (let i = 0; i < l.length; i++) {
      const a = this.current
      const x = a ? a.sample(l[i], 0) : l[i]
      const y = a ? a.sample(r[i], 1) : r[i]
      if (!this.left) {
        l[i] = x
        r[i] = y
        continue
      }
      const b = this.next
      const t = 1 - --this.left / this.frames
      const mix = t * t * (3 - 2 * t)
      l[i] = x + mix * ((b ? b.sample(l[i], 0) : l[i]) - x)
      r[i] = y + mix * ((b ? b.sample(r[i], 1) : r[i]) - y)
      if (!this.left) {
        this.current = b
        if (this.requested !== b) this.start()
      }
    }
  }
}

// 新通道对须预填真实输入。预热时旧通道仍可听，前次淡化结束后才启动下一次。
export class Headphones extends DeviceCorrection {
  start() {
    super.start()
    if (this.left) this.next?.prime()
    this.warm = this.next?.lead ?? 0
  }
  process(l, r) {
    const a = this.current, b = this.left ? this.next : null
    a?.render(l, r)
    b?.render(l, r)
    for (let i = 0; i < l.length; i++) {
      const x = a ? a.a[i] : l[i], y = a ? a.b[i] : r[i]
      if (!this.left || this.warm > 0) {
        if (this.left) this.warm--
        l[i] = x
        r[i] = y
        continue
      }
      const t = 1 - Math.max(0, --this.left) / this.frames
      const w = t * t * (3 - 2 * t)
      l[i] = x + w * ((b ? b.a[i] : l[i]) - x)
      r[i] = y + w * ((b ? b.b[i] : r[i]) - y)
      if (!this.left) {
        for (let j = i + 1; j < l.length && b; j++) {
          l[j] = b.a[j]
          r[j] = b.b[j]
        }
        this.current = b
        this.next = null
        if (this.requested !== b) this.start()
        break
      }
    }
  }
}
