import { earlierTake } from './chorusEarlier'
import { checkReturns, detachedBuild, laterRefrain } from './chorusReturns'
import { refineAudioEdges, type Evidence } from './chorusEdges'
import type { Frame } from './chorus'
import type { Range } from './chorusLyrics'

type Frames = (Frame | undefined)[]
// Durations inside the scan are in half-second frames. Keep only prefix
// sums for a single delay, not a full track-by-track similarity matrix.
function integral(values: number[]) {
  const out = new Float64Array(values.length + 1)
  for (let i = 0; i < values.length; i++) out[i + 1] = out[i] + (values[i] ?? 0)
  return out
}
function mean(sum: Float64Array, i: number, count: number) {
  return (sum[Math.min(i + count, sum.length - 1)] - sum[Math.max(0, i)]) / count
}

function describe(frames: Frames, bands: number) {
  const n = frames.length
  const spectrum = Array.from({ length: bands }, (_, k) => integral(frames.map((x) => x?.shape[k] ?? 0)))
  // Subtract the local ten-second timbre in each frequency band. Two
  // performances can have different accompaniment and mastering. A held
  // chord without spectral motion should contribute almost no evidence.
  const moving = frames.map((x, i) => {
    if (!x) return
    const from = Math.max(0, Math.min(i - 10, n - 20))
    const a = x.shape.map((v, k) => v - mean(spectrum[k], from, 20))
    const norm = Math.sqrt(a.reduce((s, v) => s + v * v, 0))
    if (norm < 0.22) return
    for (let k = 0; k < bands; k++) a[k] /= norm
    return a
  })
  // A robust loudness reference prevents a single peak from changing the
  // score of the whole song. Blend in the upper third of the log spectrum
  // to locate changes in instrumentation even on compressed recordings.
  const db = frames.map((f) => f?.energy ?? 0)
  const peak = db.slice().sort((a, b) => a - b)[Math.floor(0.87 * n)]
  const energy = integral(db.map((e) => Math.max(e - peak, -12)))
  const top = Math.max(1, Math.floor(bands / 3))
  const level = integral(
    frames.map((x, i) => {
      if (!x) return -15
      let high = 0
      for (let k = bands - top; k < bands; k++) high += x.shape[k]
      return Math.max(-10, db[i] - peak) + 14 * (high / top - 0.6)
    })
  )
  const entry = new Float64Array(n)
  const exit = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let novelty = 0
    for (const band of spectrum) novelty += (mean(band, i, 16) - mean(band, i - 16, 16)) ** 2
    const change = Math.min(Math.sqrt(novelty), 2.5) - 1.2
    const rise = mean(level, i, 12) - mean(level, i - 12, 12)
    const onset = mean(energy, i, 5) - mean(energy, i - 6, 6)
    entry[i] = Math.min(1.5, 0.17 * rise + 0.14 * change + 0.12 * onset)
    exit[i] = 0.12 * Math.min(5, -rise) + 0.08 * change
  }
  return { moving, level, entry, exit }
}

export function recurringAudio(
  frames: Frames,
  loop: (start: number) => boolean,
  similarity: (a: number, b: number, len: number) => number
): Range[] {
  const n = frames.length
  const bands = frames.find(Boolean)?.shape.length
  if (!bands || n < 64) return []
  const { moving, level, entry, exit } = describe(frames, bands)
  const corr = new Float64Array(n + 1)
  const average = (i: number, len: number) => (corr[i + len] - corr[i]) / len
  const loops = frames.map((_, k) => loop(k))
  // A changed lead-in can mask the short cycle at the opening.
  // Inspect both sides of the anchor. Entering on the last bars of
  // a loop should not allow it through when the instrumentation changes.
  const blocked = (k: number) => loops[k] || loops[k - 6] || loops[k - 12] || loops[k + 6] || loops[k + 12]
  const holes = integral(Array.from(frames, (x) => (x ? 0 : 1)))
  // A short pair needs stronger support than a long match. Apply the
  // higher threshold after checking for the shared pickup.
  let best = 2.35
  let winner: Range[] = []
  function compare(gap: number) {
    for (let i = 0; i < n - gap; i++) {
      const a = moving[i],
        b = moving[i + gap]
      let dot = 0
      if (a && b) for (let k = 0; k < a.length; k++) dot += a[k] * b[k]
      corr[i + 1] = corr[i] + dot
    }
  }
  for (let gap = Math.max(32, Math.round(n * 0.15)); gap < Math.min(n - 30, n * 0.8); gap++) {
    const limit = n - gap
    compare(gap)
    // Require both halves of the opening to match. Prefer an entrance
    // after a verse and a second performance after another full section.
    // Score plausible first occurrences by position only after requiring a match.
    const last = Math.min(Math.floor(0.6 * n), limit - 30)
    for (let i = 10; i <= last; i++) {
      const b = i + gap
      const opening = average(i, 24)
      if (opening < 0.22 || average(i, 12) < 0.09 || average(i + 12, 12) < 0.1 || blocked(i) || blocked(b))
        continue
      if (i < 0.12 * n && b > 0.82 * n) continue
      const before = average(i - 10, 10)
      const begin =
        0.55 * (entry[i] + 0.5 * entry[b]) +
        0.85 * Math.min(0.55, opening - before) -
        Math.abs(0.3 - i / n) * 5.4 -
        Math.abs(0.39 - gap / n) * 2.3 -
        Math.max(0, i / n - 0.44) * 32
      // Score every possible release up to 66 s instead of stopping at
      // the first changed word or drum fill. Do not join across missing
      // audio, or let the start of the second take overlap the first.
      const maxLength = Math.min(132, limit - i - 4, gap - 3)
      for (let len = 26; len <= maxLength; len += 2) {
        const j = i + len
        if (holes[j] !== holes[i] || holes[j + gap] !== holes[b]) break
        if (average(j - 14, 14) < 0.16) continue
        const match = average(i, len)
        if (match < 0.29 || match * Math.sqrt(len) < 1.8) continue
        const after = average(j, Math.min(limit - j, 12))
        const finish = 0.5 * exit[j] + 0.18 * exit[j + gap] + 1.2 * (match - after)
        const sustain = mean(level, i, len) + mean(level, b, len)
        const score =
          begin +
          finish +
          3 * match +
          0.4 * opening +
          0.095 * sustain +
          Math.min(len, 60) * 0.023 -
          Math.max(0, len - 72) * 0.016
        if (score <= best) continue
        best = score
        winner = [i, b].map((k) => ({ start: k / 2, end: (k + len) / 2 }))
      }
    }
  }
  if (!winner.length) return winner
  // The local mean also moves just outside a loud phrase. Snap to a
  // sharp, sustained edge only if both performances have the same step.
  const [a, b] = winner
  const gap = Math.round((b.start - a.start) * 2)
  const energy = integral(frames.map((x) => x?.energy ?? 0))
  const edge = (at: number, sign: number) => {
    let best = 8,
      chosen = at
    for (let i = at - 6; i <= at + 6; i++) {
      if (i < 4 || i + gap + 4 > n) continue
      const change = (k: number) => sign * (mean(energy, k, 4) - mean(energy, k - 4, 4))
      const jump = Math.min(change(i), change(i + gap))
      if (jump > best) {
        best = jump
        chosen = i
      }
    }
    return chosen
  }
  compare(gap)
  let start = edge(a.start * 2, 1)
  let end = edge(a.end * 2, -1)
  // A changed opening may leave only a short highly correlated suffix.
  // Restore the pickup only at a joint rise in both performances. For
  // long phrases require a continuous match up to a distinct boundary.
  const short = end - start < 38 && start + gap + 24 <= n
  for (let i = Math.max(12, start - (short ? 36 : 52), end - 128, end - gap + 3); i <= start - 14; i++) {
    if (blocked(i) || blocked(i + gap)) continue
    const rise = Math.min(entry[i], entry[i + gap])
    const onset = average(i, 12)
    if (
      short
        ? rise > 0.95 && onset > 0.1 && average(start, 24) > 0.47 && average(i, end - i) > 0.28
        : onset > 0.55 &&
          average(i - 12, 12) < 0.25 &&
          average(i, end - i) > 0.68 &&
          average(i, start - i) > 0.63 &&
          average(start - 12, 12) > 0.45
    ) {
      start = i
      break
    }
  }
  if (best < 2.6 && end - start < 40) return []
  // A fade in the reprise can keep energy high after the first take
  // has ended. Trim a trailing mismatch back to a confirmed phrase.
  if (b.end * 2 > n * 0.92 && end - start >= 60) {
    for (let i = end - 20; i < end - 7; i++) {
      if (i < start + 28) continue
      if (average(i - 8, 8) > 0.4 && average(i, 8) < 0.2 && average(end - 8, 8) < 0.2) {
        end = i
        break
      }
    }
  }
  const evidence: Evidence = {
    frames: n,
    gap,
    moving,
    entry,
    exit,
    motion: (i, len) => (i < 0 || i + len > n - gap ? 0 : average(i, len)),
    timbre: (i, len) => similarity(i, i + gap, len),
    level: (i, len) => mean(energy, i, len),
    weightedLevel: (i, len) => mean(level, i, len)
  }
  const refined = refineAudioEdges(start, end, evidence)
  if (!blocked(refined.start) && !blocked(refined.start + gap)) {
    start = refined.start
    end = refined.end
  }
  if (
    end - start < 24 ||
    end - start >= gap ||
    holes[end] !== holes[start] ||
    holes[end + gap] !== holes[start + gap]
  )
    return winner
  const take = checkReturns({ start, end, gap }, evidence)
  if (
    take.end - take.start >= 24 &&
    take.end - take.start < take.gap &&
    take.end + take.gap <= n &&
    [0, take.gap].every((d) => !blocked(take.start + d) && holes[take.end + d] === holes[take.start + d])
  ) {
    const ranges = [0, take.gap].map((d) => ({ start: (take.start + d) / 2, end: (take.end + d) / 2 }))
    const third = laterRefrain(
      take,
      evidence,
      (k) => !blocked(k) && holes[k] === holes[k + take.end - take.start]
    )
    if (third && holes[third.start] === holes[third.end]) {
      const build = take.gap === gap && detachedBuild(take, third, evidence)
      if (build && holes[build.start * 2] === holes[build.end * 2]) return [build]
      ranges.push({ start: third.start / 2, end: third.end / 2 })
    }
    const earlier = earlierTake(
      take.start,
      take.end,
      take.gap,
      moving,
      entry,
      exit,
      (k) => !blocked(k) && holes[k] === holes[k + take.end - take.start]
    )
    if (earlier) ranges.unshift(earlier)
    return ranges
  }
  return [0, gap].map((g) => ({ start: (start + g) / 2, end: (end + g) / 2 }))
}
