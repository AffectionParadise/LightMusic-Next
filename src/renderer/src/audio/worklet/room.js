// 分散稀疏的早期反射而不增强特定频率。每声道两种全通延迟，只扩散湿声输入。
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
// 参考响应先经八个梳状反射，左右相差 23 个采样，再经四级扩散。跨采样率保持秒数一致，仅激活时分配内存。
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

// 四路反馈延迟网络用归一化哈达玛矩阵保持能量，低通和小于一的环路增益耗散能量。切换房间时交叉淡化固定结构，
// 避免尾音重采样。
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
    // 新房间首个回声可能晚于干声切换，发送端同时淡入，重置时保留脉冲。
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
export class RoomStage {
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
