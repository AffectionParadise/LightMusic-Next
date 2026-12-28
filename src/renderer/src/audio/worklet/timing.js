// 各模式共用立体声环形缓冲。平滑切换读点避免变调，禁止读取未写入区。
export class ReferenceDelay {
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

// 波形同步重叠相加。按需启用参考时序，左右延迟一致、底噪独立。缓冲可容纳 192 kHz 下 6 毫秒，
// 采样循环不分配内存也不发消息。
export class TapeTexture {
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
