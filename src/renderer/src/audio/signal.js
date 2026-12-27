// This source is shipped verbatim to AudioWorklet. All delay lines and filter
// histories belong to one playback graph, with no allocations in the sample loop.
class StereoTone {
  constructor() {
    this.coeff = new Float64Array(5)
    this.delta = new Float64Array(5)
    this.state = new Float64Array(8)
  }
  configure(target, frames) {
    this.target = target
    if (!frames) {
      this.state.fill(0)
      this.coeff.set(target)
    } else {
      for (let j = 0; j < 5; j++) this.delta[j] = (target[j] - this.coeff[j]) / frames
    }
  }
  advance(last) {
    if (last) this.coeff.set(this.target)
    else for (let j = 0; j < 5; j++) this.coeff[j] += this.delta[j]
  }
  filter(x, ch) {
    const c = this.coeff, h = this.state, i = ch * 4
    const y = c[0] * x + c[1] * h[i] + c[2] * h[i + 1] - c[3] * h[i + 2] - c[4] * h[i + 3]
    h[i + 1] = h[i]
    h[i] = x
    h[i + 3] = h[i + 2]
    h[i + 2] = y
    return y
  }
}

// Keep complete DDC cascades separate during a change. Interpolating individual
// poles across two unrelated headphones can produce audible resonances.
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

// Uniform 128-frame partitions, zero additional block delay. The direct
// partition uses the current input, and later spectra are prepared one
// per callback before their first use. No FFT scratch allocation in process.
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
    // Fade the input as well as the output. A cold FIR sees a step at
    // sample zero. Every strong reflection repeats it, often *after*
    // the output crossfade (Studio has a strong return at frame 1729).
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
      // Each input chunk is copied before the FFT writes its output.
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

class DeviceCorrection {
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

// A new pair needs real input before its direct arrival. Leave the old
// pair audible while priming, and finish a fade before starting another.
class Headphones extends DeviceCorrection {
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

// Run only the added distortion at 2x on standard-rate devices. A pair of
// polyphase all-pass cascades rejects images before the waveshaper and
// rejects the upper octave before decimation. The dry path stays undelayed.
class HarmonicPath {
  constructor(shape) {
    this.shape = shape
    this.history = new Float64Array(26)
  }
  reset() {
    this.history.fill(0)
  }
  phase(x, i, a, b, c) {
    const h = this.history
    const u = a * x + h[i]
    h[i] = x - a * u
    const v = b * u + h[i+1]
    h[i+1] = u - b * v
    const w = c * v + h[i+2]
    h[i+2] = v - c * w
    return w
  }
  even(x, i) {
    return this.phase(x, i, 0.07986643, 0.54535365, 0.83441189)
  }
  odd(x, i) {
    return this.phase(x, i, 0.28382934, 0.69028690, 0.91717819)
  }
  process(x, ch) {
    if (sampleRate >= 88200) return this.shape(x)
    const i = ch * 13
    const a = this.shape(this.even(x, i)), b = this.shape(this.odd(x, i+3))
    const out = (this.even(a, i+6) + this.history[i+12]) * 0.5
    this.history[i+12] = this.odd(b, i+9)
    return out
  }
}

// Generate upper partials from a restricted source band. Two cascaded bandpass
// sections attenuate both bass and content close to Nyquist before squaring.
class OvertoneBand {
  constructor() {
    const angle = 2 * Math.PI * Math.min(5200 / sampleRate, 0.18)
    const alpha = Math.sin(angle) / 3
    const c = [alpha / (1 + alpha), 0, -alpha / (1 + alpha),
      -2 * Math.cos(angle) / (1 + alpha), (1 - alpha) / (1 + alpha)]
    this.first = new StereoTone()
    this.second = new StereoTone()
    this.first.configure(c, 0)
    this.second.configure(c, 0)
    this.hp = new Float64Array(4)
    this.shaper = new HarmonicPath(x => x * x / (0.09 + Math.abs(x)))
    // Bilinear high-pass with a zero at DC.
    this.pole = 1 / (1 + Math.tan(Math.PI * Math.min(7600 / sampleRate, 0.32)))
  }
  reset() {
    this.first.state.fill(0)
    this.second.state.fill(0)
    this.hp.fill(0)
    this.shaper.reset()
  }
  process(x, ch) {
    const band = this.second.filter(this.first.filter(x, ch), ch)
    const rectified = this.shaper.process(band, ch)
    const y = this.pole * (this.hp[ch] + rectified - this.hp[ch + 2])
    this.hp[ch + 2] = rectified
    this.hp[ch] = y
    return y * 0.56
  }
}

// Scatter sparse early arrivals without boosting any particular frequency.
// Each channel has two distinct all-pass times; only the wet input is diffused.
class RoomDiffuser {
  constructor(ms, feedback) {
    this.buffer = new Float32Array(Math.max(1, Math.round(sampleRate * ms / 1000)))
    this.g = feedback
    this.reset()
  }
  reset() {
    this.buffer.fill(0)
    this.pos = 0
  }
  tick(x) {
    const y = this.buffer[this.pos] - this.g * x
    this.buffer[this.pos] = x + this.g * y
    if (++this.pos === this.buffer.length) this.pos = 0
    return y
  }
}
// The reference impulse starts with eight comb arrivals, 23 samples
// apart between channels, then four diffusion stages. Keep time in seconds
// across output rates. Allocate only on activation, never per sample.
class DiffuseChannel {
  constructor(spread) {
    const delay = n => new Float32Array(Math.round((n + spread) * sampleRate / 48000))
    this.lines = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617, 556, 441, 341, 225].map(delay)
    this.heads = new Uint32Array(12)
    this.tone = new Float64Array(8)
  }
  clear() {
    for (const line of this.lines) line.fill(0)
    this.heads.fill(0)
    this.tone.fill(0)
  }
  sample(input, feedback, damping) {
    const heads = this.heads, low = this.tone
    let sum = 0
    for (let i = 0; i < 8; i++) {
      const line = this.lines[i], pos = heads[i], delayed = line[pos]
      sum += delayed
      low[i] = delayed + damping * (low[i] - delayed)
      line[pos] = input + feedback * low[i]
      heads[i] = pos + 1 === line.length ? 0 : pos + 1
    }
    for (let i = 8; i < 12; i++) {
      const line = this.lines[i], pos = heads[i], delayed = line[pos]
      line[pos] = sum + 0.5 * delayed
      sum = delayed - sum
      heads[i] = pos + 1 === line.length ? 0 : pos + 1
    }
    return sum
  }
}

// A four-line feedback delay network. The normalized Hadamard matrix
// preserves energy, each low-pass and the sub-unity loop gain dissipate it.
// Changing the room crossfades two fixed geometries instead of resampling a tail.
class ReflectionTank {
  constructor(plan) {
    this.length = Math.ceil(sampleRate * 0.11)
    this.ring = new Float32Array(4 * this.length)
    this.tone = new Float64Array(4)
    this.diffusers = [
      new RoomDiffuser(3.37, 0.61), new RoomDiffuser(5.03, -0.53),
      new RoomDiffuser(3.79, 0.61), new RoomDiffuser(5.47, -0.53)
    ]
    this.clear(plan)
  }
  clear(plan, live = false) {
    this.send = live ? 0 : 1
    this.sendStep = 1 / Math.ceil(sampleRate * 0.012)
    this.plan = plan
    this.pos = 0
    this.ring.fill(0)
    this.tone.fill(0)
    for (const d of this.diffusers) d.reset()
    this.ramp = 0
    if (plan?.reference) {
      this.west ??= new DiffuseChannel(0)
      this.east ??= new DiffuseChannel(23)
      this.west.clear()
      this.east.clear()
    }
    this.feedback = plan?.feedback ?? 0
    this.dry = plan?.dry ?? 1
    this.wet = plan?.wet ?? 0
    this.damping = plan?.damping ?? 0
    this.width = plan?.width ?? 0
  }
  adjust(plan) {
    const p = this.plan
    if (!p || !plan || p.reference !== plan.reference) return false
    if (!p.reference && (p.feedback !== plan.feedback ||
        !p.delays.every((d, i) => d === plan.delays[i]))) return false
    this.plan = plan
    this.ramp = Math.round(0.02 * sampleRate)
    return true
  }
  tick(l, r) {
    const p = this.plan
    if (!p) {
      this.l = l
      this.r = r
      return
    }
    if (this.ramp) {
      const k = 1 / this.ramp--
      this.wet += k * (p.wet - this.wet)
      this.dry += k * (p.dry - this.dry)
      this.damping += k * (p.damping - this.damping)
      this.feedback += k * (p.feedback - this.feedback)
      this.width += k * (p.width - this.width)
    }
    if (p.reference) {
      if (this.send < 1) this.send = Math.min(1, this.send + this.sendStep)
      const input = (l + r) * 0.015 * this.send
      const a = this.west.sample(input, this.feedback, this.damping)
      const b = this.east.sample(input, this.feedback, this.damping)
      const mid = 0.5 * (a + b)
      const side = 0.5 * this.width * (a - b)
      this.l = l * this.dry + this.wet * (mid + side)
      this.r = r * this.dry + this.wet * (mid - side)
      return
    }
    const v = this.tone, n = this.length, i = this.pos
    for (let k = 0; k < 4; k++) {
      let j = i - p.delays[k]
      if (j < 0) j += n
      v[k] += this.damping * (this.ring[j + k * n] - v[k])
    }
    const a = v[0] + v[1], b = v[0] - v[1]
    const c = v[2] + v[3], d = v[2] - v[3]
    const g = 0.5 * p.feedback
    const paths = this.diffusers
    // A new room can return its first echo after the dry crossfade
    // finishes. Fade its send as well, preserving impulses on a reset.
    if (this.send < 1) this.send = Math.min(1, this.send + this.sendStep)
    const x = paths[1].tick(paths[0].tick(l * this.send))
    const y = paths[3].tick(paths[2].tick(r * this.send))
    this.ring[i] = x + g * (a + c)
    this.ring[i+n] = y + g * (b + d)
    this.ring[i+2*n] = y + g * (a - c)
    this.ring[i+3*n] = -x + g * (b - d)
    this.pos = i + 1 === n ? 0 : i + 1
    const center = 0.35 * (a - d), side = 0.35 * this.width * (b + c)
    this.l = this.dry * l + this.wet * (center + side)
    this.r = this.dry * r + this.wet * (center - side)
  }
}
class RoomStage {
  constructor() {
    this.frames = Math.ceil(sampleRate * 0.045)
    this.left = 0
    this.plan = null
    this.key = 'null'
  }
  configure(plan, reset) {
    plan = plan || null
    const key = JSON.stringify(plan)
    if (this.key === key && !reset) return
    this.key = key
    this.plan = plan
    if (!this.current && !plan) return
    if (!this.current) {
      this.current = new ReflectionTank(null)
      this.next = new ReflectionTank(null)
    }
    if (reset) {
      this.current.clear(plan)
      this.left = 0
    } else if (this.left) this.next.adjust(plan)
    else if (!this.current.adjust(plan)) this.start()
  }
  start() {
    this.next.clear(this.plan, true)
    this.left = this.frames
  }
  process(l, r) {
    for (let i = 0; i < l.length; i++) {
      const a = this.current, b = this.next
      a.tick(l[i],r[i])
      if (!this.left) {
        l[i] = a.l
        r[i] = a.r
        continue
      }
      b.tick(l[i],r[i])
      const t = 1 - --this.left / this.frames
      l[i] = a.l + (b.l - a.l) * t
      r[i] = a.r + (b.r - a.r) * t
      if (!this.left) {
        this.current = b
        this.next = a
        if (b.plan !== this.plan) this.start()
      }
    }
  }
}

class ViperDynamics {
  constructor() {
    const pole = seconds => 1 - Math.exp(-1 / (seconds * sampleRate))
    this.average = pole(0.075)
    this.fastAverage = pole(0.008)
    this.reset()
  }
  reset() {
    this.fastEnergy = this.energy = this.bass = this.air = this.detector = 0
    this.level = 1
    this.reduction = 0
  }
  bassGain(l, r, p) {
    const power = (l * l + r * r) * 0.5
    this.bass += (power - this.bass) * (power > this.bass ? p.dynamicAttack : p.dynamicRelease)
    return p.dynamic / (1 + 48 * this.bass)
  }
  gain(l, r, p) {
    const power = (l * l + r * r) * 0.5
    this.energy += this.average * (power - this.energy)
    this.fastEnergy += this.fastAverage * (power - this.fastEnergy)
    let gain = p.trim
    if (p.agc > 0) {
      // The short linked RMS releases boost on sudden loud sections and
      // returns to unity in pauses, before the long detector can raise hiss.
      // Leave 1 dB of margin for ordinary ripple in the short window.
      const slow = Math.max(this.energy, 0.7943 * this.fastEnergy)
      const powerForGain = slow + p.reference * (this.fastEnergy - slow)
      const requested = this.fastEnergy < 0.000003 ? 1 : p.target / Math.sqrt(powerForGain)
      // The maximum is a safety limit, not a fixed boost. The reference
      // lift grows sublinearly and saturates well below the 8x position.
      let target = Math.min(p.maxGain, requested)
      if (p.reference && requested > 1) {
        const boost = (0.69 + 0.11 * p.agc) * Math.log(requested)
        const limited = 1 + Math.min(boost, (p.maxGain - 1) / p.agc)
        target += p.reference * (limited - target)
      }
      this.level += (target - this.level) * (target > this.level ? p.rise : p.fall)
      const down = this.level < 1 ? (1.9 - 0.9 * p.agc) * p.agc * (1 - p.agc) : 0
      const weight = Math.min(1, p.agc + p.reference * down)
      gain *= Math.min(p.maxGain, 1 + weight * (this.level - 1))
    } else this.level = 1
    const peak = Math.max(Math.abs(l), Math.abs(r))
    // Link the crest detector and the attenuation across channels. Peak
    // transients can be given more headroom than sustained material.
    const rms = Math.sqrt(this.energy)
    const detect = p.crest > 1 ? Math.max(rms, peak / p.crest) : peak
    const transient = Math.min(1, Math.max(0, peak / (rms + 0.0001) - 1))
    const attack = p.attack / (1 + 3 * transient * p.autoAttack)
    const sustain = Math.min(1, rms / (this.detector + 0.0001))
    const release = p.release * (1 + p.autoRelease * (1 - sustain)) /
      (1 + sustain * (p.adapt + p.autoRelease))
    this.detector += (detect - this.detector) * (detect > this.detector ? attack : release)
    if (p.compression > 0 && this.detector > 0.0001) {
      const over = 20 * Math.log10(this.detector) - p.threshold
      const half = p.knee * 0.5
      const above = over >= half ? over : over <= -half ? 0 : (over + half) ** 2 / (2 * p.knee)
      const reduction = p.compression * above
      // The hold coefficient represents elapsed time, not a fraction of a
      // single sample. A percentage multiplier collapses most of the range
      // to a few samples at 48 kHz. Only slow down recovery, never attack.
      this.reduction = reduction + Math.max(0, this.reduction - reduction) * p.hysteresis
      gain *= 10 ** (-this.reduction / 20)
    } else this.reduction = 0
    gain *= p.makeup
    return gain
  }
}

const morphKeys = [
  'bassPole', 'subwoofer', 'harmonics', 'pure', 'detail', 'exciter', 'ozone', 'analog', 'tube',
  'cross', 'width', 'field', 'depth', 'center', 'monoBass', 'room',
  'dynamicPole', 'dynamic', 'agc', 'maxGain', 'target', 'rise', 'fall',
  'compression', 'threshold', 'attack', 'release', 'ceiling', 'trim',
  'knee', 'hysteresis', 'makeup', 'crest', 'adapt', 'autoAttack', 'autoRelease',
  'dynamicHigh', 'dynamicAttack', 'dynamicRelease', 'dynamicAir', 'balance', 'reference', 'rightDelay'
]
class ViperStage {
  constructor() {
    this.bass = new StereoTone()
    this.clarity = new StereoTone()
    this.dynamic = new ViperDynamics()
    this.exciter = new OvertoneBand()
    this.valve = new HarmonicPath(x => (0.38 - 1.45 * x) * x * x / (1 + 2.5 * x * x))
    this.amp = new HarmonicPath(x => x * x * x / (1 + x * x))
    this.subRise = 1 - Math.exp(-1 / (0.012 * sampleRate))
    this.subFall = 1 - Math.exp(-1 / (0.16 * sampleRate))
    this.dynamicLow = new Float64Array(2)
    this.dynamicTop = new Float64Array(2)
    this.presence = new Float64Array(2)
    this.detailAvg = new Float64Array(2)
    this.treble = new Float64Array(2)
    this.detailPole = 1 - Math.exp(-2 * Math.PI * 3300 / sampleRate)
    this.detailTime = 1 - Math.exp(-1 / (0.025 * sampleRate))
    this.analogPole = 1 - Math.exp(-2 * Math.PI * 6200 / sampleRate)
    this.monoPole = 1 - Math.exp(-2 * Math.PI * 135 / sampleRate)
    this.low = new Float64Array(2)
    this.sub = new Float64Array(2)
    this.dc = new Float64Array(2)
    this.dcPole = 1 - Math.exp(-2 * Math.PI * 18 / sampleRate)
    this.crossPole = 1 - Math.exp(-2 * Math.PI * 700 / sampleRate)
    this.crossDelay = Math.round(sampleRate * 0.00028)
    this.feed = new Float32Array(this.crossDelay)
    this.side = new Float32Array(Math.ceil(sampleRate * 0.06) + 2)
    this.right = new Float32Array(this.side.length)
    this.fieldHigh = new Float32Array(this.side.length)
    this.fieldPole = 1 - Math.exp(-2 * Math.PI * 220 / sampleRate)
    this.fieldLag = Math.round(sampleRate * .034)
    this.mid = new Float32Array(this.side.length)
    this.depthNear = Math.round(sampleRate * 0.0023)
    this.depthFar = Math.round(sampleRate * 0.0081)
    this.ear = Math.round(sampleRate * 0.00046)
    this.early = Math.round(sampleRate * 0.0052)
    this.fieldEarly = Math.round(sampleRate * 0.02)
    this.late = Math.round(sampleRate * 0.0179)
    this.fade = Math.ceil(sampleRate * 0.012)
    this.delayLeft = 0
    this.mix = 0
    this.enabled = false
    this.params = {}
  }
  configure(plan, reset) {
    if (reset) this.mix = 0
    // Unrelated player updates must not restart a live parameter ramp.
    if (plan && this.enabled && !reset && this.target.delay === plan.delay &&
        morphKeys.every(key => this.target[key] === plan[key]) &&
        plan.bass.every((v, i) => this.target.bass[i] === v) &&
        plan.clarity.every((v, i) => this.target.clarity[i] === v)) return
    this.enabled = !!plan
    if (!plan) return
    const frames = this.mix === 0 ? 0 : this.fade
    if (!frames) {
      // On a live enable, a long tap can outlast the bypass fade. Keep
      // the dry signal until each read head has a valid sample history.
      this.liveAge = reset ? Infinity : 0
      this.delay = this.toDelay = plan.delay
      this.delayLeft = 0
    } else if (plan.delay !== this.delay && !this.delayLeft) {
      this.toDelay = plan.delay
      this.delayLeft = this.fade
    }
    if (frames && !this.params.exciter && !this.params.ozone && (plan.exciter || plan.ozone)) this.exciter.reset()
    if (!frames || (!this.params.tube && plan.tube)) this.valve.reset()
    if (!frames || (!this.params.analog && plan.analog)) this.amp.reset()
    if (!frames) {
      this.dynamic.reset()
      this.exciter.reset()
      this.dynamicLow.fill(0)
      this.dynamicTop.fill(0)
      this.presence.fill(0)
      this.detailAvg.fill(0)
      this.treble.fill(0)
      this.mid.fill(0)
      this.fieldHigh.fill(0)
      this.fieldLow = 0
      this.bassSide = this.reflection = 0
      this.low.fill(0)
      this.sub.fill(0)
      this.excursion = 0
      this.dc.fill(0)
      this.side.fill(0)
      this.right.fill(0)
      this.feed.fill(0)
      this.lp = this.pos = this.cursor = 0
      this.mix = reset ? 1 : 0
    }
    this.bass.configure(plan.bass, frames)
    this.clarity.configure(plan.clarity, frames)
    this.target = plan
    this.remaining = frames
    if (!frames) for (const k of morphKeys) this.params[k] = plan[k]
  }
  advance() {
    const n = this.remaining--
    this.bass.advance(n === 1)
    this.clarity.advance(n === 1)
    const p = this.params
    for (let i = 0; i < morphKeys.length; i++) {
      const key = morphKeys[i]
      p[key] += (this.target[key] - p[key]) / n
    }
  }
  color(x, bass, ch) {
    const p = this.params
    // Isolate bass for the rectified overtone path. Remove DC from only
    // the added harmonics so a neutral setting never high-passes the dry input.
    this.low[ch] += p.bassPole * (x - this.low[ch])
    this.sub[ch] += p.bassPole * (this.low[ch] - this.sub[ch])
    const sub = this.sub[ch]
    let y = this.clarity.filter(bass, ch)
    this.presence[ch] += this.detailPole * (y - this.presence[ch])
    const edge = y - this.presence[ch]
    this.detailAvg[ch] += this.detailTime * (Math.abs(edge) - this.detailAvg[ch])
    // Boost quiet detail less aggressively on already bright material.
    if (p.detail) y += p.detail * edge * 0.88 / (1 + 14 * this.detailLevel)
    this.treble[ch] += this.analogPole * (y - this.treble[ch])
    if (p.analog) {
      const warm = this.treble[ch]
      y += p.analog * (0.32 * (warm - y) + 0.13 * warm -
        0.55 * this.amp.process(warm, ch))
    }
    if (p.exciter || p.ozone) {
      // Compress the presence contribution on bright signals. Sharing a
      // detector prevents changing the image on a hard-panned transient.
      const air = p.ozone / (1 + 7 * this.detailLevel)
      const drive = p.exciter + air * (1 - 0.6 * p.exciter)
      y += drive * this.exciter.process(x, ch)
    }
    const extra = p.harmonics * sub * sub / (0.03 + Math.abs(sub)) +
      p.pure * (0.62 * sub * sub / (0.07 + Math.abs(sub)) - 0.7 * sub * sub * sub / (0.09 + sub * sub)) +
      (p.tube ? p.tube * this.valve.process(y, ch) : 0)
    this.dc[ch] += this.dcPole * (extra - this.dc[ch])
    return y + extra - this.dc[ch]
  }
  tap(delay, ring = this.side, fallback = 0) {
    let read = this.pos - delay
    if (read < 0) read += ring.length
    const i = Math.floor(read)
    const value = ring[i] + (read - i) * (ring[i + 1 === ring.length ? 0 : i + 1] - ring[i])
    if (this.liveAge >= delay + this.fade) return value
    const t = Math.max(0, (this.liveAge - delay) / this.fade)
    return fallback + (value - fallback) * t * t * (3 - 2 * t)
  }
  // The left direct path stays undelayed. The differential mode can
  // delay the right signal independently of the stereo width stage.
  space(side, mid) {
    const p = this.params
    this.lp += this.crossPole * (side - this.lp)
    const feed = this.feed[this.cursor]
    this.feed[this.cursor] = this.lp
    if (++this.cursor === this.feed.length) this.cursor = 0
    this.bassSide += this.monoPole * (side - this.bassSide)
    const high = side - this.lp
    const ring = this.side
    ring[this.pos] = high
    // Crossfade fixed read heads. Sliding a single delay tap produces an
    // audible pitch sweep. Coalesce intermediate edits while a fade runs.
    let delayed = this.tap(this.delay)
    this.right[this.pos] = mid - side
    let farRight = this.tap(this.delay, this.right, mid - side)
    if (this.delayLeft) {
      const mix = 1 - --this.delayLeft / this.fade
      delayed += (this.tap(this.toDelay) - delayed) * mix
      farRight += (this.tap(this.toDelay, this.right, mid - side) - farRight) * mix
      if (!this.delayLeft) {
        this.delay = this.toDelay
        if (this.target.delay !== this.delay) {
          this.toDelay = this.target.delay
          this.delayLeft = this.fade
        }
      }
    }
    // Differential surround in the reference keeps L dry and shifts R.
    // Keep the two read heads at fixed delays throughout the transition.
    this.rightDelta = p.rightDelay * (farRight - this.right[this.pos])
    // Model the far ear and two early wall reflections with short, fixed
    // paths. The direct path is undelayed, including when changing room size.
    this.mid[this.pos] = mid
    this.fieldLow += this.fieldPole * (mid - this.fieldLow)
    this.fieldHigh[this.pos] = mid - this.fieldLow
    let lateral = 0
    this.reflection = 0
    if (p.room) {
      const ear = (this.pos + ring.length - this.ear) % ring.length
      const early = (this.pos + ring.length - this.early) % ring.length
      const late = (this.pos + ring.length - this.late) % ring.length
      this.reflection = p.room * (0.125 * this.mid[ear] + 0.18 * this.mid[early] +
        0.12 * p.room * this.mid[late] - 0.12 * mid)
      lateral = p.room * (-0.125 * ring[ear] + 0.21 * ring[early] - 0.16 * p.room * ring[late] -
        0.15 * (this.lp + feed))
    }
    // Pair the width control with diffuse lateral reflections. Use only
    // the high-passed difference so folding to mono cancels both returns.
    if (p.depth) {
      const near = ring[(this.pos + ring.length - this.depthNear) % ring.length]
      const far = ring[(this.pos + ring.length - this.depthFar) % ring.length]
      lateral += p.depth * (1-p.reference) * (0.16 * near - 0.105 * far)
      const level = p.reference * p.depth
      const first = p.reference * (0.22 * Math.min(1, 4 * p.depth) + 0.14 * p.depth)
      lateral += level * (0.19 * this.tap(this.fieldLag) - 0.08 * near) + first * this.tap(this.fieldEarly)
      this.reflection += first * this.tap(this.fieldEarly, this.fieldHigh) +
        level * (-0.14 * this.tap(this.fieldLag, this.fieldHigh) - 0.32 * mid)
    }
    if (this.liveAge < ring.length + this.fade) this.liveAge++
    if (++this.pos === ring.length) this.pos = 0
    return p.width * (high - delayed) - p.cross * (this.lp + feed) +
      p.field * (1-.89*p.reference) * (side - this.bassSide) - p.monoBass * this.bassSide + lateral
  }
  output(dry, wet) {
    // The final linked peak guard sees the combined signal. Clipping either
    // channel here would permanently distort an overloaded EQ/FIR before it.
    return dry + this.mix * (wet - dry)
  }
  process(left, right) {
    for (let i = 0; i < left.length; i++) {
      if (this.remaining) this.advance()
      if (this.enabled) this.mix = Math.min(1, this.mix + 1 / this.fade)
      else {
        this.mix = Math.max(0, this.mix - 1 / this.fade)
        if (!this.mix) return
      }
      const p = this.params, low = this.dynamicLow
      low[0] += p.dynamicPole * (left[i] - low[0])
      low[1] += p.dynamicPole * (right[i] - low[1])
      const top = this.dynamicTop
      top[0] += p.dynamicHigh * (left[i] - top[0])
      top[1] += p.dynamicHigh * (right[i] - top[1])
      const boost = this.dynamic.bassGain(low[0], low[1], p)
      const dl = left[i] - top[0], dr = right[i] - top[1]
      const hf = 0.5 * (dl * dl + dr * dr)
      this.dynamic.air += (hf - this.dynamic.air) *
        (hf > this.dynamic.air ? p.dynamicAttack : p.dynamicRelease)
      const air = p.dynamicAir / (1 + 48 * this.dynamic.air)
      this.detailLevel = Math.max(this.detailAvg[0], this.detailAvg[1])
      const x = left[i] + boost * low[0] + air * dl
      const y = right[i] + boost * low[1] + air * dr
      let a = this.bass.filter(x, 0), b = this.bass.filter(y, 1)
      if (p.subwoofer) {
        // Approximate excursion compression on the resonant contribution.
        // Share one envelope across both channels, leaving the dry attack
        // and unrelated mids untouched on a sustained bass note.
        const dx = a - x, dy = b - y
        const energy = Math.max(dx * dx, dy * dy)
        this.excursion += (energy - this.excursion) *
          (energy > this.excursion ? this.subRise : this.subFall)
        const over = Math.max(0, this.excursion - 0.04)
        const ease = p.subwoofer * (1 - Math.sqrt(0.12 / (0.12 + over)))
        a -= dx * ease
        b -= dy * ease
      } else this.excursion = 0
      let l = this.color(x, a, 0)
      let r = this.color(y, b, 1)
      const mid = (l + r) * 0.5
      const delta = this.space((l - r) * 0.5, mid)
      const center = mid * p.center + this.reflection
      l += center + delta
      r += center - delta + this.rightDelta
      const gain = this.dynamic.gain(l, r, p)
      left[i] = this.output(left[i], l * gain * (1 - Math.max(0, p.balance)))
      right[i] = this.output(right[i], r * gain * (1 + Math.min(0, p.balance)))
    }
  }
}

// Three fractional phases plus the original samples. The detector is
// outside the audio path: no resampling of the user's music. Retain both
// halves of the interpolation window across render boundaries.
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
// Also cover receivers using the short BS.1770-5 Annex 2 example FIR.
// Its passband ripple can exceed the long sinc estimate on bright signals.
// The other two phases are reversed copies of these two.
const bsOuter = [14, 90, -161, 272, -487, 1125, 7964, -838, 390, -218, 122, -68]
const bsInner = [-239, 240, -424, 730, -1364, 3810, 6388, -1641, 832, -477, 271, -155]
function estimatePeak(x, base, peak) {
  // A parabola through the surrounding 4x samples reduces missed
  // extrema between phases. The vertex is inside the centre interval.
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

// Keep the previous render quantum until both channels of the next one
// are known. A common gain preserves the stereo image, including anti-phase
// material. Never put the volume control or a second summing bus after the
// protection stage with gain > 1.
class PeakGuard {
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
    // The absolute coefficient sum is below three. Quiet blocks cannot
    // cross the limit and need no interpolation. Bypass remains bit exact.
    if (guard && Math.max(peak, this.previousPeak) * 3 > limit) {
      const x = this.window
      for (let i = 0; i < span; i++) x[i] = this.left[i + n - span]
      x.set(l, span)
      peak = estimatePeak(x, limit * 0.8, peak)
      for (let i = 0; i < span; i++) x[i] = this.right[i + n - span]
      x.set(r, span)
      peak = estimatePeak(x, limit * 0.8, peak)
    }
    // Once both blocks are clean, fade back to exact unity. The ordinary
    // exponential release never reaches unity and can dim the dry signal.
    if (!processed && !limiter && this.protected) this.bypass = this.bypassTime
    if (processed || limiter || samplePeak > 1) this.bypass = 0
    this.protected = !!(processed || limiter)
    this.limit = maximum
    this.previousPeak = samplePeak
    const bound = peak > limit ? limit / peak : 1
    const current = delayed ? this.bound : bound
    const start = Math.min(this.gain, current)
    let gain = start
    // A small isolated crest should not dim the next note. Keep a
    // slower envelope for deep overload, especially bass and long tails.
    // Compute once per stereo quantum. Preserve the unprocessed path.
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
        // Finish the attack before the interpolation window reaches
        // the right edge of the delayed block.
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

// Interpolating coefficients is equivalent to crossfading two FIR outputs
// with the same history, with just one dot product per channel.
class StereoMorph {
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

// Stereo peak detector, 6 dB soft knee. Attenuation only: a change in
// threshold must never silently add make-up gain to quiet passages.
class LinkedCompressor {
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

// One stereo ring shared by the modes. Switching read positions with a
// raised crossfade avoids a pitch glide. Never switch into unwritten audio.
class ReferenceDelay {
  constructor() {
    const length = Math.ceil(sampleRate * 0.22)
    this.left = new Float32Array(length)
    this.right = new Float32Array(length)
    this.fade = Math.ceil(sampleRate * 0.02)
    this.configure(0, true)
  }
  configure(delay, reset) {
    this.target = Math.max(0, Math.min(this.left.length - 1, delay))
    if (!reset) return
    this.left.fill(0)
    this.right.fill(0)
    this.pos = this.remaining = this.age = 0
    this.current = this.next = this.target
  }
  process(l, r) {
    const a = this.left, b = this.right, n = a.length
    for (let i = 0; i < l.length; i++) {
      const pos = this.pos
      a[pos] = l[i]
      b[pos] = r[i]
      if (!this.remaining && this.current !== this.target && this.age >= this.target) {
        this.next = this.target
        this.remaining = this.fade
      }
      if (this.current || this.remaining) {
        const prev = pos < this.current ? pos + n - this.current : pos - this.current
        l[i] = a[prev]
        r[i] = b[prev]
        if (this.remaining) {
          const next = pos < this.next ? pos + n - this.next : pos - this.next
          const t = 1 - --this.remaining / this.fade
          const w = t * t * (3 - 2 * t)
          l[i] += (a[next] - l[i]) * w
          r[i] += (b[next] - r[i]) * w
          if (!this.remaining) this.current = this.next
        }
      }
      if (this.age < n) this.age++
      this.pos = pos + 1 === n ? 0 : pos + 1
    }
  }
}

// Waveform-synchronized overlap-add. Reference timing is opt-in.
// Matched delay for both channels, independent hiss. The ring is large
// enough for 6 ms at 192 kHz. No allocations or messages in the sample loop.
class TapeTexture {
  constructor() {
    this.left = new Float32Array(2048)
    this.right = new Float32Array(2048)
    this.written = this.phase = 0
    this.step = 2 * Math.PI * 0.62 / sampleRate
    this.slew = 1 - Math.exp(-1 / (0.004 * sampleRate))
    this.drive = this.crush = this.wow = this.noise = 0
  }
  configure(p) {
    const unit = x => Math.min(1, Math.max(0, (x || 0) / 100))
    this.d = 8 * unit(p.tapeDrive)
    this.c = unit(p.tapeCrush)
    this.w = unit(p.tapeWow)
    this.h = 0.004 * unit(p.tapeNoise) ** 2
    if (p.reset || p.running === false) {
      this.written = this.phase = 0
      this.drive = this.d
      this.crush = this.c
      this.wow = this.w
      this.noise = this.h
    }
    this.active = !!(this.d || this.c || this.w || this.h || this.drive || this.crush || this.wow || this.noise)
  }
  glide(now, target) {
    return Math.abs(target - now) < 0.0000001 ? target : now + (target - now) * this.slew
  }
  process(left,right) {
    for (let i = 0; i < left.length; i++) {
      this.drive = this.glide(this.drive,this.d)
      this.crush = this.glide(this.crush,this.c)
      this.wow = this.glide(this.wow,this.w)
      this.noise = this.glide(this.noise,this.h)
      let l = left[i], r = right[i]
      if (this.wow) {
        const pos = this.written++ & 2047
        this.left[pos] = l
        this.right[pos] = r
        this.phase = (this.phase + this.step) % (2 * Math.PI)
        const delay = Math.min(this.written - 1, sampleRate * 0.003 * this.wow * (1 + Math.sin(this.phase)))
        const a = (pos - Math.floor(delay)) & 2047, b = (a - 1) & 2047, f = delay % 1
        l = this.left[a] + f * (this.left[b] - this.left[a])
        r = this.right[a] + f * (this.right[b] - this.right[a])
      } else this.written = 0
      if (this.drive) {
        const scale = 1 + this.drive
        l = l * scale / (1 + this.drive * Math.abs(l))
        r = r * scale / (1 + this.drive * Math.abs(r))
      }
      if (this.crush) {
        const steps = 2 ** Math.round(15 - 12 * this.crush)
        l = Math.round(l * steps) / steps
        r = Math.round(r * steps) / steps
      }
      if (this.noise) {
        l += (Math.random() * 2 - 1) * this.noise
        r += (Math.random() * 2 - 1) * this.noise
      }
      left[i] = l
      right[i] = r
    }
    this.active = !!(this.d || this.c || this.w || this.h || this.drive || this.crush || this.wow || this.noise)
  }
}

// Estimate during playback only when smart balance has no offline reading.
// The two K filters run at the context rate. Half-second blocks gate silence
// and the worklet only reports changes at the listening-time checkpoints.
class LiveWeight {
  constructor() {
    const t = Math.tan(Math.PI * 1681.97445 / sampleRate)
    const a = t / .70717524, k = 1 + a + t*t, h = 10 ** (3.99984385/20), m = h ** .49966677
    this.b0 = (h + m*a + t*t) / k
    this.b1 = 2 * (t*t - h) / k
    this.b2 = (h - m*a + t*t) / k
    this.a1 = 2*(1-t*t)/k
    this.a2 = (a-1-t*t)/k
    const f = Math.tan(Math.PI * 38.13547 / sampleRate), q = f / .500327
    this.c1 = 2*(1-f*f)/(1+q+f*f)
    this.c2 = (q-1-f*f)/(1+q+f*f)
    this.clear()
  }
  clear() { this.x1=this.x2=this.v1=this.v2=this.y1=this.y2=0 }
  filter(x) {
    const v=this.b0*x+this.b1*this.x1+this.b2*this.x2+this.a1*this.v1+this.a2*this.v2
    const y=v-2*this.v1+this.v2+this.c1*this.y1+this.c2*this.y2
    this.x2=this.x1; this.x1=x; this.v2=this.v1; this.v1=v; this.y2=this.y1; this.y1=y
    return y*y
  }
}

class LiveBalance {
  constructor(port) {
    this.port=port
    this.left=new LiveWeight()
    this.right=new LiveWeight()
    this.span=Math.round(sampleRate/2)
    this.gain=this.goal=1
    this.slide=1
  }
  configure(data) {
    if(data.reset || data.gainRevision!==this.revision || data.liveTarget!==this.target) {
      this.revision=data.gainRevision
      this.target=data.liveTarget
      this.left.clear()
      this.right.clear()
      this.power=this.frames=this.blocks=this.average=this.peak=0
      this.goal=1
      if(data.reset)this.gain=1
      this.slide=1-Math.exp(-1/(sampleRate*.08))
    }
    this.running=data.running
  }
  sample(l,r,mixing) {
    if(this.running && this.target && !mixing) {
      this.power+=this.left.filter(l)+this.right.filter(r)
      this.peak=Math.max(this.peak,Math.abs(l),Math.abs(r))
      if(++this.frames>=this.span)this.block()
    }
    this.gain+=(this.goal-this.gain)*this.slide
    if(Math.abs(this.goal-this.gain)<1e-7)this.gain=this.goal
    return this.gain
  }
  block() {
    const power=this.power/this.frames
    this.power=this.frames=0
    if(!Number.isFinite(power)||power<.00001)return
    const n=++this.blocks
    this.average+=(power-this.average)/Math.min(n,60)
    if(n!==4 && n!==12 && n!==24 && n%60!==0)return
    const lufs=10*Math.log10(this.average)-.691
    const db=Math.max(-24,Math.min(0,this.target-lufs,-1-20*Math.log10(Math.max(.001,this.peak))))
    this.goal=10**(db/20)
    this.slide=1-Math.exp(-1/(sampleRate*(n<60 ? .32 : 1.2)))
    this.port.postMessage({type:'liveGain',revision:this.revision,db,seconds:n/2})
  }
}

class Processor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.alignment = new ReferenceDelay()
    this.guard = new PeakGuard(options?.processorOptions?.lookahead)
    this.compressor = new LinkedCompressor()
    this.morph = new StereoMorph()
    // Two overlapping grains share a stereo alignment decision. Both read
    // at the requested musical ratio. Only the grain start moves to keep
    // input and output clocks equal, so changing key never changes duration.
    this.memory = [new Float32Array(16384), new Float32Array(16384)]
    this.hop = Math.round(Math.min(sampleRate, 192000) * 0.016)
    this.seek = Math.round(Math.min(sampleRate, 192000) * 0.006)
    this.window = Float32Array.from(
      { length: this.hop },
      (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / this.hop)
    )
    this.blend = 0
    this.ramp = 1 / Math.round(sampleRate * 0.005)
    this.ratio = 1
    this.target = 1
    this.history = [new Float32Array(512), new Float32Array(512)]
    this.n = 0
    this.options = {}
    this.viper = new ViperStage()
    this.tape = new TapeTexture()
    this.balance = new LiveBalance(this.port)
    this.ddc = new DeviceCorrection()
    this.voicing = new DeviceCorrection()
    this.phones = new Headphones()
    this.room = new RoomStage()
    this.port.onmessage = ({ data }) => {
      // Keep the same lookahead buffer through deck promotion and FX
      // changes. A transition must not reset the rack or its histories.
      if (data.type === 'mixGuard') {
        this.mixing = !!data.active
        return
      }
      if (data.type === 'ddc') return this.ddc.configure(data.plan)
      if (data.reset) this.ddc.reset()
      this.voicing.configure(data.viper?.bank)
      if (data.reset) this.voicing.reset()
      this.phones.configure(data.viper?.phones)
      if (data.reset) this.phones.reset()
      this.room.configure(data.viper?.verb, data.reset)
      this.viper.configure(data.viper, data.reset)
      // The measured leading response already consumes this part of
      // the clock correction. Never count it twice.
      this.alignment.configure((data.viper?.padding ?? 0) - (data.viper?.phones?.lead ?? 0), data.reset)
      this.compressor.configure(data)
      this.morph.configure(data)
      this.tape.configure(data)
      this.balance.configure(data)
      if (data.reset) {
        this.guard.reset()
        this.n = 0
        for (const a of [...this.memory, ...this.history]) a.fill(0)
        this.blend = 0
        this.ratio = 1
      }
      this.target = 2 ** ((data.pitch || 0) / 12)
      this.options = data
    }
  }
  sample(buffer, i) {
    const n = Math.floor(i),
      a = buffer[n & 16383]
    return a + (buffer[(n + 1) & 16383] - a) * (i - n)
  }
  // Normalized cross-correlation searches nearby waveform cycles. Coarse
  // sampling followed by a one-sample refinement keeps the work bounded.
  align(origin) {
    const first = Math.round(this.a)
    const shift = origin - first
    const channel = this.memory
    const stride = Math.max(1, Math.round(sampleRate / 8000))
    const coarse = Math.max(1, Math.round(sampleRate / 12000))
    const span = Math.round(this.hop * this.ratio * 0.67)
    let energyLeft = 0,
      energyRight = 0
    for (let j = 0; j < span; j += stride) {
      const i = (first + j) & 16383
      energyLeft += channel[0][i] ** 2
      energyRight += channel[1][i] ** 2
    }
    if (energyLeft + energyRight < 1e-9) return origin
    const buf = channel[energyLeft >= energyRight ? 0 : 1]
    let best = -Infinity,
      offset = 0
    for (let pass = 0; pass < 2; pass++) {
      const from = pass ? Math.max(-this.seek, offset - coarse) : -this.seek
      const until = pass ? Math.min(this.seek, offset + coarse) : this.seek
      for (let k = from; k <= until; k += pass ? 1 : coarse) {
        let dot = 0,
          energy = 0
        for (let j = 0; j < span; j += stride) {
          const ref = buf[(first + j) & 16383],
            candidate = buf[(origin + j + k) & 16383]
          dot += ref * candidate
          energy += candidate * candidate
        }
        const score =
          dot / Math.sqrt(energy * Math.max(energyLeft, energyRight) + 1e-16) -
          (0.004 * Math.abs(k)) / this.seek
        if (score > best) {
          best = score
          offset = k
        }
      }
    }
    return this.a + shift + offset
  }
  process(inputs, outputs) {
    const input = inputs[0],
      out = outputs[0]
    const { limiter } = this.options
    const morph = this.morph
    for (let i = 0; i < out[0].length; i++) {
      if (morph.remaining) morph.advance()
      const l = input[0]?.[i] || 0,
        r = input[1]?.[i] ?? l,
        attenuation = this.balance.target || this.balance.gain !== 1 ? this.balance.sample(l,r,this.mixing) : 1,
        level = this.compressor.level(l, r) * 0.5 * attenuation,
        mid = (l + r) * level * morph.mid,
        side = (l - r) * level * morph.side
      const t = this.n++
      // A short crossfade also covers mode changes and live slider edits.
      if (this.ratio !== this.target && this.blend === 0 && t >= 2 * this.hop + this.seek + 4) {
        this.ratio = this.target
        this.a = this.b = t - 2 * this.hop - this.seek - 4
        this.step = 0
      }
      if (this.ratio !== 1) {
        this.blend = Math.max(
          0,
          Math.min(1, this.blend + (this.ratio === this.target ? this.ramp : -this.ramp))
        )
        if (this.step === this.hop) {
          this.step = 0
          this.a = this.b
          this.b = this.align(t - 2 * this.hop - this.seek - 4)
        }
      }
      for (let ch = 0; ch < out.length; ch++) {
        let value = mid + (ch ? -side : side)
        const buf = this.memory[ch],
          hist = this.history[ch]
        buf[t & 16383] = value
        if (this.blend > 0) {
          const a = this.sample(buf, this.a),
            b = this.sample(buf, this.b)
          value += this.blend * (a + (b - a) * this.window[this.step] - value)
        }
        hist[t & 511] = value
        if (morph.size === 1) value *= morph.taps[0]
        else {
          value = 0
          for (let k = 0; k < morph.size; k++) value += morph.taps[k] * hist[(t - k) & 511]
        }
        out[ch][i] = value
      }
      if (this.ratio !== 1) {
        this.a += this.ratio
        this.b += this.ratio
        this.step++
      }
    }
    if (this.ddc.current || this.ddc.left) this.ddc.process(out[0], out[1])
    if (this.voicing.current || this.voicing.left) this.voicing.process(out[0], out[1])
    if (this.phones.current || this.phones.left) this.phones.process(out[0], out[1])
    if (this.room.left || this.room.current?.plan) this.room.process(out[0], out[1])
    if (this.viper.enabled || this.viper.mix) this.viper.process(out[0], out[1])
    if (this.tape.active) this.tape.process(out[0],out[1])
    this.alignment.process(out[0], out[1])
    const active = this.mixing || this.tape.active || this.viper.enabled || this.viper.mix || this.ddc.current || this.ddc.left ||
      this.options.protect || this.options.taps || this.options.pitch || this.options.stereo || this.options.karaoke ||
      this.options.ratio > 1
    const ceiling = this.viper.enabled ? this.viper.params.ceiling : 1
    this.guard.process(out[0], out[1], limiter, active ? Math.min(0.944060876, ceiling) : 1, !!active)
    return true
  }
}
registerProcessor('light-signal', Processor)
class Tap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samples = new Float32Array(1024)
    this.token = -1
    this.i = 0
    this.port.onmessage = (e) => {
      this.token = e.data
      this.i = 0
    }
  }
  process(inputs) {
    const [left, right] = inputs[0]
    if (this.token < 0) return true
    for (let i = 0; i < (left?.length || 128); i++) {
      this.samples[this.i++] = left?.[i] || 0
      this.samples[this.i++] = right?.[i] || 0
      if (this.i === 1024) {
        const bytes = new Uint8Array(this.samples.buffer)
        this.port.postMessage({ bytes, token: this.token }, [bytes.buffer])
        this.samples = new Float32Array(1024)
        this.i = 0
      }
    }
    return true
  }
}
registerProcessor('light-tap', Tap)
