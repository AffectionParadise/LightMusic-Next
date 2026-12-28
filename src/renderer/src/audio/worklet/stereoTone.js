export class StereoTone {
  constructor() {
    this.coeff = new Float64Array(5)
    this.delta = new Float64Array(5)
    this.state = new Float64Array(8)
  }
  configure(target, frames) {
    this.target = target
    if (!frames) {
      this.state.fill(0)
      this.coeff.set(target)
    } else {
      for (let j = 0; j < 5; j++) this.delta[j] = (target[j] - this.coeff[j]) / frames
    }
  }
  advance(last) {
    if (last) this.coeff.set(this.target)
    else for (let j = 0; j < 5; j++) this.coeff[j] += this.delta[j]
  }
  filter(x, ch) {
    const c = this.coeff, h = this.state, i = ch * 4
    const y = c[0] * x + c[1] * h[i] + c[2] * h[i + 1] - c[3] * h[i + 2] - c[4] * h[i + 3]
    h[i + 1] = h[i]
    h[i] = x
    h[i + 3] = h[i + 2]
    h[i + 2] = y
    return y
  }
}
