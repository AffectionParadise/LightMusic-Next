import type { Frame } from './chorus'
import type { SongSection } from '../shared/songSections'

type Frames = (Frame | undefined)[]
// A deep vocal breath can split an entrance into two local peaks.
// Accept a pickup only if the level recovers for several frames and
// the second performance sustains the same passage.
export function recoveredAttack(frames: Frames, parts: SongSection[], guess: number) {
  const [a, b] = parts
  if (!a?.end || !b?.end || a.end - a.start < 22 || a.end - a.start > 48 || b.start - a.end < 8) return
  const x = Math.round(2 * a.start),
    y = Math.round(2 * b.start)
  const db = (i: number) => frames[i]?.energy ?? NaN
  const avg = (k: number, n: number) => {
    let s = 0
    for (let i = k; i < k + n; i++) s += db(i) / n
    return s
  }
  for (let i = x - 10; i <= x + 9; i++) {
    const j = y + i - x
    const before = avg(i - 5, 5),
      after = avg(i + 1, 6)
    if (!(
      after > db(i) + 14 &&
      db(i + 1) > db(i) + 5 &&
      db(i + 2) > db(i) + 11 &&
      after > db(i + 5) - 5 &&
      avg(j + 1, 6) > avg(j - 5, 5) - 6
    ))
      continue
    const t = (i + 1) / 2
    if (Math.abs(guess - t) < 2) continue
    const delayed = t > guess && before > db(i) + 16 && avg(i - 4, 3) > after + 3 && guess < a.start
    const early = t < guess && after > before + 7 && after > avg(x, 10) - 4 && i <= x - 5
    if (delayed || early) return t
  }
}

// The last two performances can have different endings. Compare
// spectral motion of the first against each, on an identical clock.
// A sustained note in one rendition need not occur in the other.
export function repeatedRelease(frames: Frames, parts: SongSection[]) {
  const [a, b, c] = parts
  if (!a?.end || !b?.end || !c?.end) return
  const span = a.end - a.start
  if (
    span < 20 ||
    span > 46 ||
    Math.abs(b.end - b.start - span) > 1 ||
    Math.abs(c.end - c.start - span) > 1
  )
    return
  const ends = [a, b, c].map((p) => Math.round(2 * p.end!))
  if (ends[2] + 17 >= frames.length) return
  const width = frames[ends[0]]?.shape.length
  if (!width || width < 3) return
  const block = ends.map((center) => {
    const v = Array.from(frames.slice(center - 18, center + 18))
    if (v.length !== 36 || v.some((x) => x?.shape.length !== width)) return
    const mean = new Float64Array(width)
    for (const f of v) for (let j = 0; j < width; j++) mean[j] += f!.shape[j] / 36
    return v.map((f) => {
      const diff = f!.shape.map((x, i) => x - mean[i])
      const scale = Math.sqrt(
        Math.max(
          0.05,
          diff.reduce((s, x) => s + x * x, 0)
        )
      )
      return diff.map((x) => x / scale)
    })
  })
  const [x, y, z] = block
  if (!x || !y || !z) return
  const compare = (other: Float32Array[]) => {
    const sum = [0]
    for (let j = 0; j < x.length; j++) {
      let score = 0
      for (let k = 0; k < width; k++) score += x[j][k] * other[j][k]
      sum.push(sum[j] + score)
    }
    return (at: number, n: number) => (sum[18 + at + n] - sum[18 + at]) / n
  }
  const second = compare(y),
    third = compare(z)
  let best = 0,
    edge = 0
  for (let j = -9; j <= 10; j++) {
    const a = second(j - 8, 8),
      b = third(j - 8, 8),
      d = second(j, 6),
      e = third(j, 6)
    const score = a + b - d - e
    if (score > best) {
      best = score
      edge = j
    }
  }
  const before = second(edge - 8, 8),
    later = third(edge - 8, 8),
    after = second(edge, 6),
    last = third(edge, 6)
  // At a common stop the main arrangement can carry on without
  // the hook. Do not follow it to an unrelated subsequent accent.
  if (
    Math.abs(edge) <= 3 &&
    Math.min(before, later) > 0.65 &&
    Math.max(before, later) > 0.8 &&
    best > 1.1 &&
    Math.min(after, last) < 0.12
  )
    return a.end + edge / 2
  // A close reprise can hide the tail of the previous one. Require
  // the independent, more distant take to confirm the extra phrase.
  const direct = c.start - b.end < 12 && b.start - a.end > 24
  if (direct && edge >= 6 && later > 0.6 && before > 0.4 && Math.max(after, last) < 0.25 && best > 0.7)
    return a.end + edge / 2
}
