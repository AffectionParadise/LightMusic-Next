import type { Frame } from './chorus'
type Frames = (Frame | undefined)[]
// Compare blocks of music on both sides of a potential boundary.
// Normalizing by the variation within each block keeps a single
// snare hit from scoring like a sustained change of arrangement.
export function phraseContext(
  frames: Frames,
  first: number,
  second: number,
  release: boolean,
  radius: number
) {
  const sign = release ? -1 : 1
  const clip = (x: number) => Math.max(-1, Math.min(1, x))
  const pad = 16
  const width = frames[first]!.shape.length
  const take = (at: number) => {
    const n = (radius + pad) * 2
    const bands = new Float64Array(width * (n + 1))
    const levels = Array.from({ length: 6 }, () => new Float64Array(n + 1))
    const offset = radius + pad
    // The inner window was checked by localGrid. At the outer
    // margin extend its last valid frame, never bridge a missing bar.
    let lo = at,
      hi = at
    while (at - lo <= offset && frames[lo - 1]?.shape.length === width) lo--
    while (hi - at <= offset && frames[hi + 1]?.shape.length === width) hi++
    for (let j = 0; j < n; j++) {
      const pos = at + sign * (j - offset) - (release ? 1 : 0)
      const v = frames[Math.max(lo, Math.min(hi, pos))]!
      let square = 0,
        bass = 0,
        air = 0
      for (let k = 0; k < width; k++) {
        const a = v.shape[k]
        bands[(j + 1) * width + k] = bands[j * width + k] + a
        square += a * a
        if (k < width / 3) bass += a
        if (k >= (width * 2) / 3) air += a
      }
      let floor = v.energy,
        top = v.energy
      if (v.fine)
        for (let k = 0; k < 24; k += 3) {
          floor = Math.min(floor, v.fine[k])
          top = Math.max(top, v.fine[k])
        }
      const values = [
        square / width,
        (bass * 3) / width,
        (air * 3) / width,
        v.energy,
        floor,
        top - v.energy
      ]
      for (let k = 0; k < values.length; k++) levels[k][j + 1] = levels[k][j] + values[k]
    }
    return (i: number, w: number) => {
      const mid = i + offset
      const diff = (k: number) => (levels[k][mid + w] - 2 * levels[k][mid] + levels[k][mid - w]) / w
      let change = 0,
        spread = 0,
        midChange = 0
      for (let k = 0; k < width; k++) {
        const m = bands[mid * width + k]
        const a = (m - bands[(mid - w) * width + k]) / w
        const b = (bands[(mid + w) * width + k] - m) / w
        change += (a - b) ** 2
        if (k >= width / 3 && k < (2 * width) / 3) midChange += (a - b) ** 2
        spread += a * a + b * b
      }
      const variance = (levels[0][mid + w] - levels[0][mid - w]) / w - spread / width
      const step = change / width
      const novelty = step / (Math.max(0, variance) + step + 0.02)
      return [
        novelty,
        clip(3 * Math.sqrt(step) - 0.5),
        clip(3 * Math.sqrt((midChange * 3) / width) - 0.5),
        clip(3 * diff(1)),
        clip(3 * diff(2)),
        clip(diff(3) / 5),
        clip(diff(4) / 6),
        clip(diff(5) / 3)
      ]
    }
  }
  const a = take(first),
    b = take(second)
  return (features: number[], i: number) => {
    for (const w of [4, 12]) {
      const x = a(i, w),
        y = b(i, w)
      features.push(...x, ...y)
      for (const k of [0, 3, 4, 5]) features.push(Math.min(x[k], y[k]), Math.abs(x[k] - y[k]))
      const u = a(i - 3, w),
        v = a(i + 3, w)
      for (const k of [0, 4, 5]) features.push(x[k] - u[k], x[k] - v[k])
    }
  }
}
