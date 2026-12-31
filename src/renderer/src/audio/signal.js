// 构建产物独立载入音频线程。滤波历史和缓冲属于每个音频图，采样循环不分配内存。
import { DeviceCorrection, Headphones } from './worklet/devices.js'
import { RoomStage } from './worklet/room.js'
import { ViperStage } from './worklet/viper.js'
import { PeakGuard, StereoMorph, LinkedCompressor } from './worklet/dynamics.js'
import { ReferenceDelay, TapeTexture } from './worklet/timing.js'
import { LiveBalance } from './worklet/balance.js'

class Processor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.alignment = new ReferenceDelay()
    this.guard = new PeakGuard(options?.processorOptions?.lookahead)
    this.compressor = new LinkedCompressor()
    this.morph = new StereoMorph()
    // 两个重叠音粒共用立体声对齐结果，按所需音程读取，仅移动起点以同步输入输出，变调不变时长。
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
      // 换台和切换效果时保留同一前瞻缓冲，不重置机架及历史。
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
      // 实测前导响应已占用这部分时钟补偿，避免重复计算。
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
  // 以归一化互相关搜索附近周期，先粗采样再逐采样细化，控制计算量。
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
      // 切换模式和实时拖动滑块时也使用短交叉淡化。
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
      if (this.token === null) {
        this.samples = null
        this.port.onmessage = null
      }
    }
  }
  process(inputs) {
    if (this.token === null) return false
    if (this.token < 0) return true
    const [left, right] = inputs[0]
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
