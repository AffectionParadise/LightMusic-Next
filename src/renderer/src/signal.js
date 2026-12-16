// Dual delay pitch shifter with complementary windows. The dry path has no added latency.
class Processor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.memory = [new Float32Array(8192), new Float32Array(8192)]
    this.history = [new Float32Array(512), new Float32Array(512)]
    this.phase = 0
    this.n = 0
    this.options = {}
    this.port.onmessage = ({ data }) => {
      if (data.reset) {
        for (const a of [...this.memory, ...this.history]) a.fill(0)
        this.phase = 0
      }
      this.options = data
    }
  }
  sample(buffer, i) {
    const n = Math.floor(i),
      a = buffer[n & 8191]
    return a + (buffer[(n + 1) & 8191] - a) * (i - n)
  }
  process(inputs, outputs) {
    const input = inputs[0],
      out = outputs[0]
    if (!input.length) return true
    const { pitch = 0, stereo = 0, karaoke = 0, taps, limiter } = this.options
    const length = Math.min(7500, Math.round(sampleRate * 0.052)),
      shift = (1 - 2 ** (pitch / 12)) / length
    const midGain = 1 - karaoke * 0.01,
      sideGain = 1 + stereo * 0.01
    for (let i = 0; i < out[0].length; i++) {
      const l = input[0][i],
        r = input[1]?.[i] ?? l,
        mid = (l + r) * 0.5 * midGain,
        side = (l - r) * 0.5 * sideGain
      const t = this.n++,
        phase = this.phase,
        other = (phase + 0.5) % 1
      const win = pitch ? 0.5 - 0.5 * Math.cos(2 * Math.PI * phase) : 0
      for (let ch = 0; ch < out.length; ch++) {
        let value = mid + (ch ? -side : side)
        const buf = this.memory[ch],
          hist = this.history[ch]
        buf[t & 8191] = value
        if (pitch)
          value =
            this.sample(buf, t - phase * length - 2) * win +
            this.sample(buf, t - other * length - 2) * (1 - win)
        hist[t & 511] = value
        if (taps) {
          value = 0
          for (let k = 0; k < taps.length; k++) value += taps[k] * hist[(t - k) & 511]
        }
        out[ch][i] = limiter ? Math.min(0.98, Math.max(-0.98, value)) : value
      }
      this.phase = (phase + shift + 1) % 1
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
