// Adapted from Folia 0.8.6 expansionGesture. The streaming mixer has no
// random access to stems. Capture one beat of attacks, then read from a
// bounded stereo slice without allocating or delaying the underlying decks.
class DrumRoll {
  constructor(beat, pivot, lead, intensity) {
    this.beat = Math.round(beat * sampleRate)
    this.depth = intensity >= 75 ? 3 : intensity >= 50 ? 2 : 1
    const length = intensity >= 100 ? 12 : 2 ** this.depth
    const beats = Math.min(length, Math.floor((pivot - lead) / beat) - 1)
    this.end = Math.round(pivot * sampleRate)
    this.start = this.end - beats * this.beat
    this.capture = this.start - this.beat
    this.tail = intensity >= 75 ? Math.round(this.beat * (intensity >= 100 ? 1 : 0.5)) : 0
    this.repeat = this.end - this.start - this.tail
    this.amount = intensity / 100
    this.rise = intensity >= 100 ? 0.2 : this.depth === 3 ? 0.12 : this.depth === 2 ? 0.06 : 0.02
    this.edge = Math.round(0.002 * sampleRate)
    this.l = new Float32Array(this.beat)
    this.r = new Float32Array(this.beat)
    this.lp = 1 - Math.exp(-2 * Math.PI * 220 / sampleRate)
    this.slew = 1 - Math.exp(-1 / (0.04 * sampleRate))
    this.lowL = this.lowR = this.power = this.peak = this.offset = this.count = 0
    this.previous = -1
    this.done = false
  }
  apply(dst, time) {
    const frame = Math.round(time * sampleRate)
    const left = dst[0], right = dst[1]
    // Never replay material after a seek, an underrun or a suspended clock.
    if (frame >= this.end || (this.previous >= 0 &&
      (frame <= this.previous || frame - this.previous > Math.max(3 * left.length, sampleRate * 0.025)))) {
      this.done = true
      return
    }
    if (frame + left.length <= this.capture) return
    this.previous = frame
    for (let j = 0; j < left.length; j++) {
      const now = frame + j
      if (now < this.capture) continue
      if (now >= this.end) break
      if (now < this.start) {
        const i = now - this.capture
        this.lowL += this.lp * (left[j] - this.lowL)
        this.lowR += this.lp * (right[j] - this.lowR)
        const a = left[j] - this.lowL, b = right[j] - this.lowR
        const power = a * a + b * b
        this.power += this.slew * (power - this.power)
        const attack = Math.max(0, 1 - 3 * this.power / (power + 1e-7))
        this.l[i] = a * attack
        this.r[i] = b * attack
        if (power * attack > this.peak) {
          this.peak = power * attack
          this.offset = (i + this.beat - this.edge) % this.beat
        }
        this.count++
        continue
      }
      if (this.peak < 0.0004 || this.count < this.beat * 0.9) {
        this.done = true
        return
      }
      const t = now - this.start
      let index, envelope
      if (t < this.repeat) {
        // Powers of two preserve beat alignment as the subdivisions get faster.
        const level = Math.min(this.depth, 1 + Math.floor(Math.floor(t / this.beat) * this.beat * this.depth / this.repeat))
        const span = this.beat / (1 << level)
        const local = t % span
        const rate = 1 + this.rise * t / this.repeat
        index = (this.offset + local * rate) % this.beat
        envelope = Math.min(1, local / this.edge, (span - local) / this.edge,
          (this.repeat - t) / this.edge)
      } else {
        const f = (t - this.repeat) / this.tail
        // The final ramp travels 1.8 times its nominal span. Cap the read
        // distance at one beat so a single captured kick never sounds twice.
        const span = Math.min(this.tail, this.beat / 1.8)
        index = (this.offset + this.beat * 2 + span * (0.35 - f - 0.8 * f * f)) % this.beat
        envelope = Math.min(1, (t - this.repeat) / this.edge, (1 - f) / 0.35)
      }
      const i = Math.floor(index), next = (i + 1) % this.beat
      const gain = this.amount * 0.65 * envelope
      const x = this.l[i] + (this.l[next] - this.l[i]) * (index - i)
      const y = this.r[i] + (this.r[next] - this.r[i]) * (index - i)
      left[j] += Math.max(0, 1 - Math.abs(left[j])) * Math.tanh(x) * gain
      right[j] += Math.max(0, 1 - Math.abs(right[j])) * Math.tanh(y) * gain
    }
  }
}

// A causal, complementary bank. The last band is the exact residual.
// No dry/wet delay, buffering or temporary arrays in the render callback.
// Keep these boundaries paired with the MDX bins in mixModels.ts.
class StemMixer extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'progress', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]
  }
  constructor(options) {
    super()
    const { stems, side, seconds, lead, pivot, bass } = options.processorOptions
    this.neural = options.processorOptions.neural
    if (this.neural) {
      this.previousRow = 0
      this.hist = [new Float32Array(128), new Float32Array(128)]
      this.index = 0
    }
    this.incoming = side === 1
    const { beat, roll } = options.processorOptions
    const swap = lead + pivot * (seconds - lead)
    if (!this.incoming && roll > 0 && roll <= 100 && beat >= 0.25 && beat <= 1 &&
      swap - lead >= 3 * beat && swap <= seconds && sampleRate <= 384000)
      this.roll = new DrumRoll(beat, swap, lead, roll)
    this.seconds = seconds
    this.lead = lead
    this.pivot = pivot
    this.bass = bass
    this.levels = stems.map((data) =>
      Float32Array.from(data, (digit) => (digit === '-' ? -1 : parseInt(digit, 16) / 15))
    )
    this.split = Float64Array.from(
      [138, 280, 560, 1120, 2240, 4480, 8960],
      (hz) => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate)
    )
    this.filters = new Float64Array(14)
    this.fast = new Float64Array(8)
    this.slow = new Float64Array(8)
    this.mask = new Float64Array(8)
    this.duck = new Float64Array(4)
    this.attack = 1 - Math.exp(-1 / (0.003 * sampleRate))
    this.sustain = 1 - Math.exp(-1 / (0.055 * sampleRate))
    this.slew = 1 - Math.exp(-1 / (0.014 * sampleRate))
    this.closed = false
    this.port.onmessage = () => {
      this.roll = undefined
      this.closed = true
    }
  }
  process(inputs, outputs, params) {
    if (this.closed) return false
    const input = inputs[0],
      dst = outputs[0]
    if (!input.length) {
      if (this.roll?.previous >= 0) this.roll = undefined
      return true
    }
    const left = input[0],
      right = input[1] || left
    const time = params.progress[0] * this.seconds
    if (this.neural) {
      const bank = this.neural
      const end = bank.length / 128 - 1
      const target = time >= this.seconds ? end : Math.min(time * 50, end)
      // Reconstruct smooth sample-by-sample gains from the k-rate clock.
      const start = this.previousRow
      this.previousRow = target
      const l = this.hist[0],
        r = this.hist[1]
      for (let j = 0; j < left.length; j++) {
        const row = start + (target - start) * ((j + 1) / left.length)
        const lo = Math.floor(row) * 128,
          hi = Math.min(lo + 128, bank.length - 128)
        const fraction = row - Math.floor(row)
        const index = (this.index = (this.index + 1) & 127)
        l[index] = left[j]
        r[index] = right[j]
        let a = 0,
          b = 0
        for (let k = 0; k < 128; k++) {
          const h = bank[lo + k] + fraction * (bank[hi + k] - bank[lo + k])
          a += h * l[(index - k) & 127]
          b += h * r[(index - k) & 127]
        }
        dst[0][j] = a
        dst[1][j] = b
      }
      if (this.roll && !this.roll.done) this.roll.apply(dst, time)
      return true
    }
    const t = Math.max(0, Math.min(1, (time - this.lead) / Math.max(0.01, this.seconds - this.lead)))
    const a = this.levels[0],
      b = this.levels[1]
    const pos = Math.min(a.length - 9, Math.floor(time * 10) * 9)
    const voice = this.incoming ? b : a
    const overlap = Math.min(a[pos], b[pos])
    const active = Math.min(1, t * 8, (1 - t) * 8)
    // First keep the outgoing phrase, then leave space for the incoming one.
    const exchange = Math.min(1, Math.max(0, (t - this.pivot) * 6 + 0.5))
    const offside = this.incoming ? 1 - exchange : exchange
    const conflict = Math.max(0, Math.min(1, (overlap - 0.32) / 0.4))
    const voiceCut = offside * active * conflict * 0.85
    const kickCut = offside * active * 0.38
    const bassCut = this.bass ? offside * active * 0.78 : 0
    const backingCut = 0.08 * active
    const filters = this.filters,
      fast = this.fast,
      slow = this.slow,
      duck = this.duck
    for (let j = 0; j < left.length; j++) {
      duck[0] += this.slew * (voiceCut - duck[0])
      duck[1] += this.slew * (kickCut - duck[1])
      duck[2] += this.slew * (bassCut - duck[2])
      duck[3] += this.slew * (backingCut - duck[3])
      let prevL = 0,
        prevR = 0,
        cutL = 0,
        cutR = 0
      const l = left[j],
        r = right[j]
      for (let k = 0; k < 8; k++) {
        let bandL = l,
          bandR = r
        if (k < 7) {
          const pole = this.split[k]
          bandL = filters[k] += pole * (l - filters[k])
          bandR = filters[k + 7] += pole * (r - filters[k + 7])
        }
        const x = bandL - prevL,
          y = bandR - prevR
        prevL = bandL
        prevR = bandR
        const power = x * x + y * y
        fast[k] += (power - fast[k]) * this.attack
        slow[k] += (power - slow[k]) * this.sustain
        const hit = Math.min(0.94, Math.max(0, (fast[k] - 1.45 * slow[k]) / (fast[k] + 1e-10)))
        const mdx = voice[pos + 1 + k]
        // Without MDX, only attenuate the stable centre of vocal bands.
        const target = mdx >= 0 ? mdx : k >= 1 && k <= 5 ? voice[pos] * 0.76 : 0
        const mask = (this.mask[k] += this.slew * (target - this.mask[k]))
        const center = (x + y) * 0.5
        const vL = mask * (mdx >= 0 ? x : center) * (1 - hit)
        const vR = mask * (mdx >= 0 ? y : center) * (1 - hit)
        const bass = k === 0 ? 1 : k === 1 ? 0.38 : 0
        const residual = hit * duck[1] + (1 - hit) * (bass * duck[2] + (1 - bass) * duck[3])
        cutL += vL * duck[0] + (x - vL) * residual
        cutR += vR * duck[0] + (y - vR) * residual
      }
      dst[0][j] = l - cutL
      dst[1][j] = r - cutR
    }
    if (this.roll && !this.roll.done) this.roll.apply(dst, time)
    return true
  }
}
registerProcessor('light-stems', StemMixer)
