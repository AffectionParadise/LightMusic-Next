import { StereoTone } from './stereoTone.js'

// 常规采样率下仅失真增量使用两倍采样。两组多相全通级联分别在整形前去镜像、抽取前去高频，干声无延迟。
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

// 从受限频带生成高次分音。平方前用两级带通衰减低频和接近奈奎斯特频率的成分。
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
    // 直流处设零点的双线性高通。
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
      // 短时联动均方根在突发强音时减小增益，停顿时先于长时检测恢复单位增益以免放大底噪。短窗波动预留 1 dB。
      const slow = Math.max(this.energy, 0.7943 * this.fastEnergy)
      const powerForGain = slow + p.reference * (this.fastEnergy - slow)
      const requested = this.fastEnergy < 0.000003 ? 1 : p.target / Math.sqrt(powerForGain)
      // 最大值只限制安全上限。参考增益次线性增长，在八倍前已趋于饱和。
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
    // 两声道联动检测峰值和衰减，瞬态可比持续音保留更多余量。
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
      // 保持系数按经过时间计算。按单采样百分比缩放会使 48 kHz 下多数档位仅剩几个采样。仅放慢恢复，不放慢起效。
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
export class ViperStage {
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
    // 无关状态更新不能重启参数渐变。
    if (plan && this.enabled && !reset && this.target.delay === plan.delay &&
        morphKeys.every(key => this.target[key] === plan[key]) &&
        plan.bass.every((v, i) => this.target.bass[i] === v) &&
        plan.clarity.every((v, i) => this.target.clarity[i] === v)) return
    this.enabled = !!plan
    if (!plan) return
    const frames = this.mix === 0 ? 0 : this.fade
    if (!frames) {
      // 实时启用时长延迟可能超过旁路渐变，保留干声直至每个读头都有有效历史。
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
    // 整流泛音路径单独提取低频，仅对新增谐波去直流，确保中性设置不对干声做高通。
    this.low[ch] += p.bassPole * (x - this.low[ch])
    this.sub[ch] += p.bassPole * (this.low[ch] - this.sub[ch])
    const sub = this.sub[ch]
    let y = this.clarity.filter(bass, ch)
    this.presence[ch] += this.detailPole * (y - this.presence[ch])
    const edge = y - this.presence[ch]
    this.detailAvg[ch] += this.detailTime * (Math.abs(edge) - this.detailAvg[ch])
    // 原本明亮的信号少增强弱音细节。
    if (p.detail) y += p.detail * edge * 0.88 / (1 + 14 * this.detailLevel)
    this.treble[ch] += this.analogPole * (y - this.treble[ch])
    if (p.analog) {
      const warm = this.treble[ch]
      y += p.analog * (0.32 * (warm - y) + 0.13 * warm -
        0.55 * this.amp.process(warm, ch))
    }
    if (p.exciter || p.ozone) {
      // 明亮信号压缩临场感增量，左右共用检测器，避免单侧瞬态改变声像。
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
  // 左路直达声无延迟。差分模式可独立于立体声宽度调节右路延迟。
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
    // 固定读头间交叉淡化，避免滑动抽头引起音高扫动。淡化期间合并中间修改。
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
    // 参考差分环绕保留左路干声并延迟右路，过渡中两个读头延迟均固定。
    this.rightDelta = p.rightDelay * (farRight - this.right[this.pos])
    // 用固定短路径模拟远耳和两次墙面早期反射，改变房间大小时直达声仍无延迟。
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
    // 宽度调节配合侧向扩散反射，仅用高通后的差信号，折为单声道时两路回声相消。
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
    // 合并后由末端联动峰值保护处理，此处削波会使过载的均衡或 FIR 信号永久失真。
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
        // 近似模拟共振分量的振幅压缩。两声道共用包络，持续低音不影响干声起音和无关中频。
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
