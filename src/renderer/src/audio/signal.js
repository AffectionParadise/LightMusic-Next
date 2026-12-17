// Waveform-synchronized overlap-add. Unity pitch has a zero-delay dry path.
class Processor extends AudioWorkletProcessor {
  constructor() {
    super()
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
      if (data.reset) {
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
    if (!input.length) return true
    const { stereo = 0, karaoke = 0, taps, limiter } = this.options
    const midGain = 1 - karaoke * 0.01,
      sideGain = 1 + stereo * 0.01
    for (let i = 0; i < out[0].length; i++) {
      const l = input[0][i],
        r = input[1]?.[i] ?? l,
        mid = (l + r) * 0.5 * midGain,
        side = (l - r) * 0.5 * sideGain
      const t = this.n++
      // A short crossfade also covers mode changes and live slider edits.
      if (this.ratio !== this.target && this.blend === 0) {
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
        if (taps) {
          value = 0
          for (let k = 0; k < taps.length; k++) value += taps[k] * hist[(t - k) & 511]
        }
        out[ch][i] = limiter ? Math.min(0.98, Math.max(-0.98, value)) : value
      }
      if (this.ratio !== 1) {
        this.a += this.ratio
        this.b += this.ratio
        this.step++
      }
    }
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
