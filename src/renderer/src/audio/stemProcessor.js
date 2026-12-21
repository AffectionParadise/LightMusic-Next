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
      this.closed = true
    }
  }
  process(inputs, outputs, params) {
    if (this.closed) return false
    const input = inputs[0],
      dst = outputs[0]
    if (!input.length) return true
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
    return true
  }
}
registerProcessor('light-stems', StemMixer)
