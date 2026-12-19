import type { Frame } from './chorus'
import type { LyricPlan } from './chorusLyrics'
import type { SongSection } from '../shared/songSections'

type Point = { time: number; features: number[] }
type Edge = Pick<SongSection, 'start' | 'end'>
type Rows = LyricPlan['rows']

// Ridge-regularized conditional logit, fitted offline on chorus-phrases.
// In order: audio start, audio end, combined start, combined end.
// Recreate with chorus-cache.mjs --playback-cache --phrases --calibrate.
// prettier-ignore
const coefficients = [
  [0.2301,-0.2585,-0.1629,-0.0936,0.3672,0.223,-0.0225,0.5689,0.0605,-0.0256,-0.2032,0.216,0.3016,0.2296,0.3936,-0.2816,1.0113,0.2575,-0.0334,-0.1129,0.3225,-0.0125,0.0386,-0.1868,0.279,0.0573,0.3129],
  [-0.3569,-0.3426,-0.146,-0.1808,0.1901,0.301,0.3133,0.3036,0.0073,0.1683,0.3624,0.0053,0.1293,-0.0324,0.1831,-0.0535,0.5852,0.6704,0.0516,-0.0801,0.0696,0.1468,-0.0708,0.0617,-0.3081,0.0649,0.0158],
  [0.0318,-0.239,-0.2558,-0.1619,0.1895,0.125,0.1941,0.4086,0.0709,-0.0424,0.0963,0.1474,0.2485,0.4137,0.0209,-0.1483,0.808,0.1199,0.025,-0.1055,0.0814,0.0481,0.0155,-0.0899,0.373,0.1174,0.1806,0.4871,1.1581,-0.2248,0.2948,0.2948,-0.3301,-0.0237,-0.1332,-0.3939],
  [0.0033,-0.2086,-0.2872,-0.1657,0.0999,0.3107,0.4875,0.2132,0.0343,0.0793,0.124,0.1492,0.182,-0.0031,0.08,-0.016,0.5134,0.7074,-0.0035,-0.0381,0.1701,0.0576,-0.0186,0.1375,-0.3818,-0.0622,0.0882,-0.1139,0.1907,-0.1147,0.0797,0.3459,0.218,-0.4643,-0.561,0.108]
]
// Candidate offsets run from outside the phrase towards its interior.
// Each observation covers one half second. Positive contrasts always
// mean the inside is louder than the outside, even at the release.
export function localGrid(
  frames: (Frame | undefined)[],
  ranges: Edge[],
  release: boolean,
  rows?: Rows
): Point[] | undefined {
  if (!ranges[0]?.end || !ranges[1]?.end || ranges[0].end - ranges[0].start < 12) return
  const column = release ? 'end' : 'start'
  const a = ranges[0][column],
    b = ranges[1][column]
  if (a === undefined || b === undefined) return
  const u = Math.round(2 * a),
    v = Math.round(2 * b),
    direction = release ? -1 : 1
  if (Math.min(u, v) < 16 || Math.max(u, v) + 16 >= frames.length) return
  const one = (k: number, j: number) => k + direction * j - (release ? 1 : 0)
  const smooth = (x: number) => Math.max(-1, Math.min(1, x))
  const energy = (k: number, j: number) => frames[one(k, j)]!.energy
  for (const k of [u, v]) for (let i = -14; i < 14; i++) if (!frames[k + i]) return
  // Preserve exact, isolated cuts into silence or a different source.
  if ([u, v].every((k) => energy(k, 0) - energy(k, -1) > 8)) return
  const width = frames[u]!.shape.length
  if (width < 3) return
  const trace = (k: number) => {
    const out = []
    for (let j = -13; j < 13; j++) {
      const f = frames[one(k, j)]!
      let high = 0
      for (let i = width - Math.floor(width / 3); i < width; i++) high += f.shape[i]
      out.push([f.energy, high / Math.floor(width / 3)])
    }
    return out
  }
  const x = trace(u),
    y = trace(v)
  // A flat sound gives no local timing evidence.
  if (x.every(([db, h]) => db === x[0][0] && h === x[0][1])) return
  const diff = (x: number[][], i: number, n: number, c = 0) => {
    let total = 0
    for (let j = 0; j < n; j++) total += x[i + 13 + j][c] - x[i + 12 - j][c]
    return total / n
  }
  const contour = (k: number, i: number, n: number) => {
    let change = 0
    for (let j = 0; j < width; j++) {
      let d = 0
      for (let m = 0; m < n; m++) d += frames[one(k, i + m)]!.shape[j] - frames[one(k, i - m - 1)]!.shape[j]
      change += d * d
    }
    return Math.min(2, (Math.sqrt(change / width) / n) * 3)
  }
  const cross: number[] = []
  for (let i = -12; i < 12; i++) {
    const p = frames[one(u, i)]!.shape,
      q = frames[one(v, i)]!.shape
    let sum = 0
    for (let j = 0; j < width; j++) sum += (p[j] - q[j]) ** 2
    cross.push(Math.min(2, (sum / width) * 4))
  }
  const positions = rows?.filter((l) => l.start < a + 5 && l.sungUntil > a - 6)
  const anchored = positions?.some((l) => Math.abs((release ? l.end : l.start) - a) < 0.03)
  const timed = positions?.some((l) => l.timed && Math.abs((release ? l.end : l.start) - a) < 0.03)
  const points = []
  for (let i = -6; i <= 6; i++) {
    const time = (u + direction * i) / 2
    const offset = direction * (time - a)
    // Offset prior, short and sustained contrasts, timbre change and
    // disagreement between takes on either side of this candidate.
    const features = [
      offset / 2,
      Math.abs(offset),
      Math.log(1 + offset * offset * 4),
      Math.max(0, 1 - Math.abs(offset) * 1.8)
    ]
    for (const w of [x, y])
      features.push(
        smooth(diff(w, i, 1) / 5),
        smooth(diff(w, i, 3) / 5),
        smooth(diff(w, i, 6) / 5),
        smooth(diff(w, i, 4, 1) * 5)
      )
    features.push(contour(u, i, 4), contour(v, i, 4))
    let shared = 0
    for (let k = 0; k < 4; k++) shared += cross[i + 11 - k] - cross[i + 12 + k]
    features.push(shared / 4)
    // A short rest before the downbeat is not the downbeat itself.
    for (const w of [x, y]) {
      const d = (k: number) => smooth(diff(w, i + k, 2) / 4)
      features.push(d(-2), d(1), d(2), smooth(diff(w, i, 1, 1) * 5))
    }
    features.push(contour(u, i - 2, 3), contour(u, i + 2, 3))
    const contrast = (i: number) => cross[i + 10] + cross[i + 11] - cross[i + 12] - cross[i + 13]
    features.push(contrast(i - 2) / 2, contrast(i + 2) / 2)

    if (positions) {
      let here = 0,
        early = 0,
        late = 0,
        bound = 0,
        word = 0
      for (const l of positions) {
        const edge = release ? l.end : l.start
        const relative = (time - edge) * direction
        here = Math.max(here, Math.max(0, 1 - Math.abs(relative) * 1.5))
        early = Math.max(early, Math.max(0, 1 - Math.abs(relative + 0.5) * 1.5))
        late = Math.max(late, Math.max(0, 1 - Math.abs(relative - 0.5) * 1.5))
        if (l.timed) {
          bound = Math.max(bound, Math.max(0, 1 - Math.abs(relative)))
          word = Math.max(word, Math.max(0, 1 - Math.abs(time - (release ? l.sungUntil : l.start))))
        }
      }
      features.push(
        here,
        early,
        late,
        bound,
        word,
        anchored ? offset : 0,
        timed ? offset : 0,
        timed ? Math.abs(offset) : 0,
        anchored ? Math.abs(offset) : 0
      )
    }
    points.push({ time, features })
  }
  return points
}
export function weightsFor(grid: Point[], coeff: number[]) {
  const scores = grid.map(({ features }) => features.reduce((sum, f, j) => sum + f * coeff[j], 0))
  const top = Math.max(...scores)
  const raw = scores.map((x) => Math.exp(x - top))
  const norm = raw.reduce((s, x) => s + x, 0)
  return raw.map((x) => x / norm)
}
function estimate(grid: Point[] | undefined, coeff: number[], base: number) {
  if (!grid) return base
  const weights = weightsFor(grid, coeff)
  const clamp = (x: number) => Math.round(1000 * Math.min(base + 1.5, Math.max(base - 1.5, x))) / 1000
  // Maximize probability within one second (half weight at the
  // edges of the window). Prefer the median when peaks nearly tie.
  let sum = 0
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]
    if (sum + w >= 0.5) {
      const median = grid[i].time + (grid[1].time - grid[0].time) * ((0.5 - sum) / w - 0.5)
      let best = -1,
        mode = grid[i].time
      for (let j = 2; j < weights.length - 2; j++) {
        const mass = weights[j - 2] + weights[j + 2] + 2 * (weights[j - 1] + weights[j] + weights[j + 1])
        const val = mass - 0.06 * Math.abs(grid[j].time - median)
        if (val > best) {
          best = val
          mode = grid[j].time
        }
      }
      return clamp(mode)
    }
    sum += w
  }
  return base
}

// In a direct reprise the second performance can stay loud while
// the first decays into a break. Follow a sustained, gradual fade to
// its first trough, never a transient dip in both performances.
function releaseTail(frames: (Frame | undefined)[], parts: SongSection[]) {
  const [a, b] = parts
  if (
    !a?.end ||
    !b?.end ||
    a.end - a.start < 24 ||
    Math.abs(a.end - a.start - b.end + b.start) > 1 ||
    b.start - a.end < 10
  )
    return
  const k = Math.round(2 * a.end),
    l = Math.round(2 * b.end)
  const mean = (k: number, n = 3) => {
    let v = 0
    for (let i = 0; i < n; i++) v += frames[k + i]?.energy ?? NaN
    return v / n
  }
  const first = mean(k - 6, 6),
    next = mean(l - 6, 6)
  if (!(
    Math.abs(first - next) < 3 &&
    mean(k) > first - 2 &&
    mean(l + 4, 6) > next - 2 &&
    mean(k + 4, 4) < mean(k) - 2
  ))
    return
  const middle = mean(k + 3)
  if (
    mean(k) < first &&
    mean(k) > first - 1.5 &&
    middle < first - 3 &&
    middle > first - 7 &&
    mean(k + 6) < middle - 2 &&
    mean(k + 9) < first - 8
  ) {
    let valley = k + 6
    for (let i = k + 7; i <= k + 10; i++) if (mean(i, 1) < mean(valley, 1)) valley = i
    if (mean(valley + 2, 2) > mean(valley, 1) + 2 && mean(valley, 1) > first - 14) return valley / 2
  }
  if (mean(k, 2) > first - 1.5 && mean(k, 2) - mean(k + 2, 2) > 1) return (k + 1) / 2
}
// A synchronized hard stop in the backing shortly after both timed
// vocals end is not a reason to stretch the words to the stop.
function pairedStop(frames: (Frame | undefined)[], pair: SongSection[], rows: Rows) {
  const ends = pair.map((p) => p.end!)
  if (!ends.every((t) => rows.some((l) => l.timed && Math.abs(l.sungUntil - t) < 0.03))) return false
  return [1, 2, 3].some((j) =>
    ends.every((t) => {
      const i = Math.round(2 * t) + j
      const before = frames[i - 1],
        after = frames[i]
      return before && after && before.energy - after.energy > 8
    })
  )
}

// Work on copies. A display correction must never change which
// passages count as a pair or accumulate over later lyric updates.
export function refineTimes(
  frames: (Frame | undefined)[],
  parts: SongSection[],
  rows?: Rows,
  anchors = parts
) {
  if (parts.length < 2) return parts
  return parts.map((part, i) => {
    if (!part.end) return part
    const other = parts[i === 0 ? 1 : 0]
    const pair = [part, other]
    const index = rows ? 2 : 0
    const start = estimate(localGrid(frames, pair, false, rows), coefficients[index], part.start)

    let end = estimate(localGrid(frames, pair, true, rows), coefficients[index + 1], part.end)
    if (
      i === 0 &&
      anchors[0]?.end &&
      Math.abs(anchors[0].start - part.start) < 2 &&
      Math.abs(anchors[0].end - part.end) < 3
    ) {
      const tail = releaseTail(frames, anchors)
      // Word times already account for short releases. Extend only
      // a fade beyond the last word when no new line intervenes.
      if (tail && (!rows || (tail > part.end && !rows.some((l) => l.start >= part.end! && l.start < tail))))
        end = Math.max(end, tail)
    }
    if (rows && end > part.end && pairedStop(frames, pair, rows)) end = part.end
    // Preserve adjoining repeats, including a shared lyric boundary.
    const safeStart = i && part.start - (parts[i - 1].end ?? 0) <= 3 ? part.start : start
    const next = parts[i + 1]
    const safeEnd = next && (next.start - part.end <= 3 || next.start - end < 1.5) ? part.end : end

    if (safeEnd - safeStart < 12 || (part.start === safeStart && part.end === safeEnd)) return part
    return {
      ...part,
      start: safeStart,
      end: safeEnd,
      estimate: rows ? ('combined' as const) : part.estimate
    }
  })
}
