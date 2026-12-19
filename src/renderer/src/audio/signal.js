// Keep the previous render quantum until both channels of the next one
// are known. A common gain preserves the stereo image, including anti-phase
// material. Never put the volume control or a second summing bus after the
// protection stage with gain > 1.
class PeakGuard {
  constructor(ahead) {
    this.left = ahead ? new Float32Array(128) : null
    this.right = ahead ? new Float32Array(128) : null
    this.holdTime = Math.round(sampleRate * 0.045)
    this.release = 1 - Math.exp(-1 / (sampleRate * 0.14))
    this.reset()
  }
  reset() {
    this.left?.fill(0)
    this.right?.fill(0)
    this.hold = 0
    this.gain = this.bound = 1
  }
  process(l, r, limiter) {
    let peak = 0
    const n = l.length
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(l[i])) l[i] = 0
      if (!Number.isFinite(r[i])) r[i] = 0
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
    }
    // Without the optional limiter preserve legal full-scale PCM unchanged.
    const bound = limiter ? Math.min(1, 0.944060876 / Math.max(peak, 1e-12)) : peak > 1 ? 1 / peak : 1
    const delayed = this.left?.length === n
    const current = delayed ? this.bound : bound
    const start = Math.min(this.gain, current)
    let gain = start
    if (bound < start || current < this.gain) this.hold = this.holdTime
    for (let i = 0; i < n; i++) {
      if (bound < start) {
        const t = (i + 1) / n
        gain = start + (bound - start) * t * t * (3 - 2 * t)
      } else if (this.hold > 0) this.hold--
      else gain = Math.min(bound, current, gain + (1 - gain) * this.release)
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

// Waveform-synchronized overlap-add. At unity pitch only the guard adds delay.
class Processor extends AudioWorkletProcessor {
  constructor(options) {
    super()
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
    this.port.onmessage = ({ data }) => {
      this.compressor.configure(data)
      this.morph.configure(data)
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
        level = this.compressor.level(l, r) * 0.5,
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
    this.guard.process(out[0], out[1], limiter)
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
