// Return the difference from the direct stereo path. State-variable filters
// keep the poles fixed while controls move, so gains can ramp without
// interpolating unstable IIR coefficients. No per-sample allocations.
class Band {
  constructor(hz) {
    const g = Math.tan(Math.PI * Math.min(hz / sampleRate, 0.45))
    const k = hz >= 8000 ? 1.55 : 0.8
    this.a = 1 / (1 + g * (g + k))
    this.b = g * this.a
    this.c = g * this.b
    this.k = k
    this.reset()
  }
  reset() {
    this.s1 = this.s2 = this.mix = this.target = 0
  }
  run(x, smoothing) {
    const d = x - this.s2
    const band = this.a * this.s1 + this.b * d
    const low = this.s2 + this.b * this.s1 + this.c * d
    this.s1 = 2 * band - this.s1
    this.s2 = 2 * low - this.s2
    this.mix += (this.target - this.mix) * smoothing
    return x + this.mix * this.k * band
  }
}

class ListeningStage extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ramp = 1 / (sampleRate * 0.012)
    this.smooth = 1 - Math.exp(-1 / (sampleRate * 0.009))
    this.fastTime = 1 - Math.exp(-1 / (sampleRate * 0.003))
    this.slowTime = 1 - Math.exp(-1 / (sampleRate * 0.095))
    this.lfeTime = 1 - Math.exp((-2 * Math.PI * 80) / sampleRate)
    this.banks = null
    this.walls = new Float32Array(Math.ceil(sampleRate * 0.09) + 1)
    this.seatL = new Float32Array(Math.ceil(sampleRate * 0.005) + 1)
    this.seatR = new Float32Array(this.seatL.length)
    this.seat = this.pendingSeat = null
    this.options = null
    this.reset()
    this.port.onmessage = ({ data }) => {
      this.protectedOutput = data.protectedOutput
      if (data.reset) this.reset()
      const p = data.settings
      this.active = !!p
      if (!p) return
      if (!this.banks) {
        this.banks = [0, 1].map(() => p.frequencies.map((hz) => new Band(hz)))
      }
      for (let c = 0; c < 2; c++)
        for (let b = 0; b < 6; b++) this.banks[c][b].target = 10 ** (p.tones[c * 6 + b] / 20) - 1
      const times = [
        [9, 17],
        [13, 27],
        [16, 24],
        [6, 13],
        [29, 47],
        [43, 79]
      ][p.space]
      this.nextA = Math.round((times[0] * sampleRate) / 1000)
      this.nextB = Math.round((times[1] * sampleRate) / 1000)
      if (!this.transition) this.moveTaps()
      const s = p.seat
      this.pendingSeat = s ? {
        ...s, left: Math.round(sampleRate * s.leftDelay), right: Math.round(sampleRate * s.rightDelay)
      } : null
      if (!this.seatFade) this.moveSeat()
      this.options = p
    }
  }
  moveSeat() {
    const old = this.seat, next = this.pendingSeat
    if (old?.left === next?.left && old?.right === next?.right &&
        old?.leftGain === next?.leftGain && old?.rightGain === next?.rightGain &&
        old?.crossfeed === next?.crossfeed) return
    this.oldSeat = old
    this.seat = next
    this.seatFade = this.mix > 0 ? 1 : 0
  }
  seatSample(config, channel, dry) {
    if (!config) return dry
    const n = this.seatL.length
    const a = this.seatL[(this.seatPos + n - config.left) % n] * config.leftGain
    const b = this.seatR[(this.seatPos + n - config.right) % n] * config.rightGain
    return channel === 0 ? a + config.crossfeed * (b - a) : b + config.crossfeed * (a - b)
  }
  // Keep both read heads fixed throughout a crossfade. Several selections
  // can arrive in one render block. Only the latest destination is pending.
  moveTaps() {
    if (this.tapA === this.nextA && this.tapB === this.nextB) return
    if (this.mix > 0) {
      this.fromA = this.tapA
      this.fromB = this.tapB
      this.transition = 1
    }
    this.tapA = this.nextA
    this.tapB = this.nextB
  }
  reset() {
    this.pos = this.mix = this.fast = this.slow = this.power = this.bassPower = 0
    this.lowL = this.lowR = this.width = this.push = this.bass = 0
    this.transition = this.cinema = this.hall = this.smart = 0
    this.walls.fill(0)
    this.seatL.fill(0)
    this.seatR.fill(0)
    this.seatPos = this.seatFade = 0
    this.seat = this.pendingSeat
    if (this.banks) for (const bank of this.banks) for (const f of bank) f.reset()
  }
  // Keep moderate input linear and approach full scale smoothly at high levels.
  peak(x) {
    // Preserve the linear signal when the final linked limiter is available.
    if (this.protectedOutput) return x
    const a = Math.abs(x)
    return a <= 0.84 ? x : Math.sign(x) * (0.84 + 0.14 * Math.tanh((a - 0.84) / 0.14))
  }
  process(inputs, outputs) {
    const input = inputs[0],
      output = outputs[0]
    if (!input.length) return true
    const l = input[0],
      r = input[1] || l
    const left = output[0],
      right = output[1]
    // Web Audio clears output buffers before each call. Zero is exact bypass.
    if (!this.options || (!this.active && this.mix === 0)) return true
    const p = this.options,
      ring = this.walls,
      size = ring.length
    const smoothing = this.smooth
    for (let i = 0; i < left.length; i++) {
      this.mix = Math.max(0, Math.min(1, this.mix + (this.active ? this.ramp : -this.ramp)))
      this.width += (p.width - this.width) * smoothing
      this.bass += (p.bass - this.bass) * smoothing
      this.push += (p.push - this.push) * smoothing
      let a = l[i],
        b = r[i]
      for (let k = 0; k < 6; k++) {
        a = this.banks[0][k].run(a, smoothing)
        b = this.banks[1][k].run(b, smoothing)
      }
      this.lowL += (a - this.lowL) * this.lfeTime
      this.lowR += (b - this.lowR) * this.lfeTime
      // A linked detector keeps the phantom center stable. In Smart mode
      // the bass lift falls as the low band takes over the energy budget.
      const low = this.lowL * this.lowL + this.lowR * this.lowR
      this.power += this.slowTime * (a * a + b * b - this.power)
      this.bassPower += this.slowTime * (low - this.bassPower)
      this.smart += (Number(p.smart) - this.smart) * smoothing
      const adaptive = 1 - (this.smart * (4 * this.bassPower)) / (this.power + 4 * this.bassPower + 1e-7)
      const bass = 1.15 * this.bass * adaptive
      a += this.lowL * bass
      b += this.lowR * bass
      const mid = (a + b) * 0.5,
        side = (a - b) * 0.5
      let rearA = ring[(this.pos + size - this.tapA) % size]
      let rearB = ring[(this.pos + size - this.tapB) % size]
      // Crossfade old and new reflection positions, without bending pitch.
      if (this.transition > 0) {
        rearA += this.transition * (ring[(this.pos + size - this.fromA) % size] - rearA)
        rearB += this.transition * (ring[(this.pos + size - this.fromB) % size] - rearB)
        this.transition = Math.max(0, this.transition - this.ramp)
        if (!this.transition) this.moveTaps()
      }
      this.hall += (Number(p.space === 4) - this.hall) * smoothing
      this.cinema += (Number(p.space === 2) - this.cinema) * smoothing
      ring[this.pos] = side + 0.37 * mid + this.hall * (0.36 * rearA + 0.21 * rearB)
      this.pos = (this.pos + 1) % size
      let center = mid
      let wide = side + this.width * (0.36 * side + 0.31 * rearA - 0.22 * rearB)
      // Stereo-derived center, LFE and two delayed surrounds fold into stereo.
      const lfe = 0.5 * (this.lowL + this.lowR)
      center += this.width * (this.cinema * (0.08 * mid + 0.14 * lfe) + this.hall * 0.13 * (rearA + rearB))
      wide += this.width * this.cinema * (0.13 * rearA - 0.19 * rearB)
      a = center + wide
      b = center - wide
      this.seatL[this.seatPos] = a
      this.seatR[this.seatPos] = b
      if (this.seat || this.seatFade) {
        const oldL = a, oldR = b
        a = this.seatSample(this.seat, 0, oldL)
        b = this.seatSample(this.seat, 1, oldR)
        if (this.seatFade) {
          a += this.seatFade * (this.seatSample(this.oldSeat, 0, oldL) - a)
          b += this.seatFade * (this.seatSample(this.oldSeat, 1, oldR) - b)
          this.seatFade = Math.max(0, this.seatFade - this.ramp)
          if (!this.seatFade) this.moveSeat()
        }
      }
      this.seatPos = (this.seatPos + 1) % this.seatL.length
      const level = Math.max(Math.abs(a), Math.abs(b))
      this.fast += this.fastTime * (level - this.fast)
      this.slow += this.slowTime * (level - this.slow)
      const attack = Math.min(1, Math.max(0, (this.fast - this.slow) / (this.slow + 0.03)))
      const gain = (1 + this.push * (0.1 + 0.36 * attack)) / (1 + this.push * 0.7 * this.slow)
      left[i] = this.mix * (this.peak(a * gain) - l[i])
      right[i] = this.mix * (this.peak(b * gain) - r[i])
    }
    if (!this.active && this.mix === 0) {
      this.reset()
      this.options = null
    }
    return true
  }
}
registerProcessor('listening-stage', ListeningStage)
