import type { Evidence } from './chorusEdges'

type Pair = { start: number; end: number; gap: number }

// Two verses can repeat on exactly the same grid as two later, shorter
// refrains. Require the isolated pair to have its own entrances, releases
// and a sustained increase in level on both timelines.
function separatedRefrain({ start, end, gap }: Pair, s: Evidence): Pair | undefined {
  const { frames, entry, exit, motion, level } = s
  if (start > frames * 0.24 || gap > frames * 0.32 || end - start < 42) return
  const paired = (i: number, values: Float64Array) => Math.min(values[i], values[i + gap])
  let best = 0,
    choice: Pair | undefined
  const prior = level(start, end - start) + level(start + gap, end - start)
  for (let k = end + gap - 6; k < frames - gap - 24; k++) {
    const rise = paired(k, entry)
    if (rise < 0.65 || motion(k, 20) < 0.34 || motion(k, 10) < 0.25) continue
    for (let t = k + 24; t < Math.min(k + gap - 2, frames - gap - 4, k + 84); t++) {
      const dip = paired(t, exit)
      if (dip < 0.22 || motion(t - 12, 12) < 0.25 || motion(k, t - k) < 0.36) continue
      if (level(k, t - k) + level(k + gap, t - k) < prior + 1.5) continue
      const score = rise + dip + motion(k, t - k) + 0.4 * (motion(k, t - k) - motion(t, 8))
      if (score > best) {
        best = score
        choice = { start: k, end: t, gap }
      }
    }
  }
  return choice
}

// A back-to-back reprise can match only the last bars or only the
// opening. Cross-check the same phrase at another delay. Keep a prefix
// sum for the small candidate window, not a track-wide matrix.
function completeTake(pair: Pair, s: Evidence): Pair {
  const { start, end, gap } = pair
  const { entry, exit, frames, moving, motion } = s
  const length = end - start
  const head = start >= 12 && length <= 68 && entry[start] <= 0.8
  const tail = length <= 64 && end + gap + 12 <= frames && motion(end, 12) <= 0.25 && start <= 0.4 * frames
  if (!head && !tail) return pair
  const left = Math.max(0, start - 52)
  const sums = new Float64Array(end - left + 69)
  const mean = (k: number, n: number) => (sums[k - left + n] - sums[k - left]) / n
  let bestHead = 0.5,
    bestTail = 0.3,
    choice = pair
  for (let lag = Math.max(42, length + 14); lag <= frames - end - 3; lag++) {
    const earlier = lag <= gap - 20 && tail && end + lag + 20 <= frames
    const later = lag >= gap + 20 && head
    if (!earlier && !later) continue
    const right = earlier ? Math.min(frames - lag, end + 68) : end
    for (let k = left; k < right; k++) {
      const x = moving[k],
        y = moving[k + lag]
      let dot = 0
      if (x && y) for (let band = 0; band < x.length; band++) dot += x[band] * y[band]
      sums[k + 1 - left] = sums[k - left] + dot
    }
    const body = mean(start, length)
    if (
      later &&
      body >= 0.39 &&
      mean(start - 12, 12) >= 0.28 &&
      mean(start, 12) >= 0.29 &&
      mean(end - 14, 14) >= 0.24
    ) {
      // Restore an opening only when both other performances confirm it.
      for (let k = start - 12; k >= Math.max(14, start - 42, end - gap + 3, end - 126); k--) {
        const extra = mean(k, start - k)
        // A third rendition can share the backing of the preceding verse.
        // Restoring a long pickup requires a change in the original pair too.
        if (
          start - k > 24 &&
          motion(k - 12, 12) > 0.4 &&
          motion(k, start - k) > 0.55 &&
          Math.min(entry[k], entry[k + gap]) < 0.45
        )
          continue
        if (extra < 0.35 || mean(k, 12) < 0.3 || motion(k, start - k) < 0.32) continue
        const score =
          extra -
          mean(k - 10, 10) +
          0.28 * entry[k] +
          0.14 * (entry[k + lag] + entry[k + gap]) +
          0.3 * (body - 0.4) +
          0.2 * (extra - 0.4) -
          0.004 * (start - k) -
          0.25 * entry[start]
        if (score > bestHead) {
          bestHead = score
          choice = { ...pair, start: k }
        }
      }
    }
    if (
      !earlier ||
      body < 0.34 ||
      mean(end, 14) < 0.37 ||
      mean(start, 16) < 0.25 ||
      mean(end - 12, 12) < 0.23
    )
      continue
    // An earlier performance contains a longer shared ending. Use its
    // actual lag, since the final rendition omitted that ending.
    for (
      let k = end + 12;
      k <= Math.min(end + 60, end + Math.max(length, 34), right - 8, start + lag - 3, start + 132);
      k++
    ) {
      const extra = mean(end, k - end)
      if (extra < 0.5 || mean(k - 10, 10) < 0.24 || exit[k] < 0.15) continue
      const score =
        extra -
        mean(k, 8) +
        0.4 * exit[k] +
        0.28 * exit[k + lag] +
        0.3 * (body - 0.4) +
        0.2 * (extra - 0.4) -
        0.004 * (k - end) -
        0.42 * exit[end] -
        0.05 * Math.max(0, length - 55)
      if (score > bestTail && choice.start === start) {
        bestTail = score
        choice = { start, end: k, gap: lag }
      }
    }
  }
  return choice
}

// A repeating instrumental drop can outweigh the sung build that
// precedes it. Look for the one detached reprise where the voice
// converges with BOTH earlier arrangements after a longer interlude.
// Require the same dip followed by a loud instrumental in all three.
export function detachedBuild(pair: Pair, third: { start: number; end: number }, s: Evidence) {
  const { frames, level, moving } = s
  const { start, end, gap } = pair
  const c = third.start
  if (
    end - start < 48 ||
    start < 64 ||
    start > frames * 0.25 ||
    third.end < frames * 0.95 ||
    c - start - gap < gap + 24 ||
    third.end - c < 44 ||
    c + 42 >= frames
  )
    return
  const takes = [start, start + gap, c]
  const agree = (k: number, len: number) => {
    let left = 0,
      right = 0
    for (let i = k; i < k + len; i++) {
      const a = moving[start + i],
        b = moving[start + gap + i],
        z = moving[c + i]
      if (!a || !b || !z) return -1
      for (let j = 0; j < z.length; j++) {
        left += a[j] * z[j]
        right += b[j] * z[j]
      }
    }
    return Math.min(left, right) / len
  }
  if (agree(0, 12) < 0.46 || agree(-20, 20) < 0.34 || agree(12, 24) < 0.26) return
  let dip = 0,
    strength = 2
  for (let j = 4; j <= 12; j++) {
    const decay = Math.min(...takes.map((k) => level(k + j - 4, 4) - level(k + j, 4)))
    if (decay > strength && takes.every((k) => level(k + j + 6, 24) - level(k + j, 4) > 2)) {
      dip = j
      strength = decay
    }
  }
  if (!dip) return
  let best = 0.2,
    head = 0
  for (let j = -Math.min(start - 10, 50); j <= -22; j++) {
    const before = agree(j - 8, 8),
      after = agree(j, 8)
    if (
      before < 0 ||
      before > 0.25 ||
      after < 0.38 ||
      agree(j, -j) < 0.39 ||
      s.motion(start + j - 8, 8) < 0.34
    )
      continue
    const score = after - before
    if (score > best) {
      best = score
      head = j
    }
  }
  if (!head || agree(head, dip - head) < 0.38) return
  return { start: (c + head) / 2, end: (c + dip) / 2 }
}

// A final repeat can follow a short bridge with no silence. Match the
// *whole* third take against both earlier performances independently.
// A backing loop, partial echo or hole in either half must not qualify.
export function laterRefrain(
  { start, end, gap }: Pair,
  { moving, frames, exit }: Evidence,
  valid: (at: number) => boolean
) {
  const length = end - start
  if (length < 32 || end + gap + length > frames) return
  const dot = (a: number, b: number) => {
    const x = moving[a],
      y = moving[b]
    if (!x || !y) return 0
    let v = 0
    for (let i = 0; i < x.length; i++) v += x[i] * y[i]
    return v
  }
  let best = 0.44,
    at = -1
  for (let k = end + gap; k + length <= frames; k++) {
    if (!valid(k)) continue
    let first = 0,
      second = 0,
      head = 0,
      tail = 0
    for (let j = 0; j < length; j++) {
      const a = dot(start + j, k + j),
        b = dot(start + gap + j, k + j)
      first += a
      second += b
      if (j < 12) head += a + b
      if (j >= length - 12) tail += a + b
    }
    if (Math.min(first, second) < 0.34 * length || Math.min(head, tail) < 0.29 * 24) continue
    const score = (first + second) / (2 * length)
    if (score > best) {
      best = score
      at = k
    }
  }
  if (at < 0) return
  let finish = at + length
  // The final note may fade sooner than the one in the original pair.
  for (let j = finish - 5; j <= Math.min(frames - 2, at + length + 4); j++)
    if (exit[j] > 0.35 && exit[j] > (exit[finish] ?? 0) + 0.12) finish = j
  return { start: at, end: finish }
}

// A short, loud match can align one half of an early chorus with the
// other half in a later take. Holding the second release fixed, search
// for an earlier complete pair with an independent entrance and drop.
function openingPair({ start, end, gap }: Pair, s: Evidence): Pair | undefined {
  const { entry, exit, level, moving, frames } = s
  const last = end + gap
  if (start < frames * 0.22 || end - start > 64 || exit[last] < 0.35 || entry[start] < 0.6) return
  const rise = (i: number) => level(i, 6) - level(i - 6, 6)
  const strong = (k: number) => entry[k] > 0.65 && rise(k) > 3
  let best = 0,
    chosen: Pair | undefined
  for (let drop = 84; drop <= start - 10; drop++) {
    if (exit[drop] < 0.4 || rise(drop) > -4) continue
    for (let finish = last - 4; finish <= Math.min(last + 4, frames - 9); finish++) {
      const lag = finish - drop
      if (exit[finish] < 0.4 || rise(finish) > -4 || lag < gap + 20) continue
      for (let i = Math.max(14, drop - 120); i <= Math.min(drop - 68, 0.2 * frames); i++) {
        if (!strong(i) || !strong(i + lag) || rise(i) < 6 || drop + 8 >= i + lag) continue
        let body = 0,
          head = 0,
          tail = 0
        for (let k = i; k < drop; k++) {
          const x = moving[k],
            y = moving[k + lag]
          if (!x || !y) continue
          let v = 0
          for (let d = 0; d < x.length; d++) v += x[d] * y[d]
          body += v
          if (k < i + 24) head += v
          if (k >= drop - 24) tail += v
        }
        const match = body / (drop - i)
        if (match < 0.38 || Math.min(head, tail) < 0.3 * 24) continue
        const score = match + 0.06 * (rise(i + lag) - rise(finish) - rise(drop)) + 0.02 * rise(i)
        if (score <= best) continue
        // Keep the pickup ahead of a hard beat and any shared decay
        // through the first trough. Do not include the next pickup.
        const trough = (a: number, b: number, both = true) => {
          let low = Infinity,
            at = a
          for (let p = a; p <= b; p++) {
            const energy = level(p, 1) + (both ? level(p + lag, 1) : 0)
            if (energy < low) {
              low = energy
              at = p
            }
          }
          return at
        }
        const entrance = trough(i - 5, i - 1, false),
          release = trough(drop, drop + 5) + 1
        if (entrance < 10 || release - entrance > 132) continue
        best = score
        chosen = { start: entrance, end: release, gap: lag }
      }
    }
  }
  return chosen
}

// A repeated half-phrase can match one bar out of phase. Before
// discarding its first half, test whether a longer delay explains both
// the missing entrance and a common release after the short match.
function wholePair({ start, end, gap }: Pair, s: Evidence): Pair | undefined {
  const { entry, exit, moving, frames } = s
  let best = 0,
    choice: Pair | undefined
  const lower = Math.max(12, start - 44, end - 124)
  for (let head = start - 12; head >= lower; head--) {
    if (entry[head] < 0.8) continue
    const lag = gap + start - head
    if (entry[head + lag] < 0.65 || end + lag + 8 >= frames) continue
    const limit = Math.min(frames - lag - 2, head + 132, head + lag - 4, end + 18)
    let sum = 0,
      lead = 0
    for (let i = head; i < limit; i++) {
      const a = moving[i],
        b = moving[i + lag]
      if (!a || !b) break
      let dot = 0
      for (let k = 0; k < a.length; k++) dot += a[k] * b[k]
      sum += dot
      if (i === start - 1) lead = sum / (start - head)
      const finish = i + 1
      if (finish < end + 6 || lead < 0.42) continue
      const body = sum / (finish - head)
      const fall = Math.min(exit[finish], exit[finish + lag])
      if (body < 0.48 || fall < 0.32) continue
      const score = body + 0.25 * lead + 0.15 * (entry[head] + entry[head + lag]) + 0.4 * fall
      if (score > best) {
        best = score
        choice = { start: head, end: finish, gap: lag }
      }
    }
  }
  return choice
}

// A shared verse may match just as strongly as the hook. A third
// performance that *only* repeats the suffix gives an independent onset.
function isolatedHook(pair: Pair, s: Evidence) {
  const { start, end, gap } = pair
  const { frames, moving, entry } = s
  const n = end - start
  if (n < 74 || start > frames * 0.36 || frames - end - gap < 36) return
  const sums = new Float64Array(n + 1)
  const mean = (i: number, len: number) => (sums[i + len] - sums[i]) / len
  let best = 0.57,
    pick = start
  for (let lag = gap + 36; lag <= frames - end; lag++) {
    for (let j = 0; j < n; j++) {
      const a = moving[start + j],
        b = moving[start + gap + j],
        c = moving[start + lag + j]
      let v = 0
      if (a && b && c) for (let d = 0; d < c.length; d++) v += (a[d] + b[d]) * c[d] * 0.5
      sums[j + 1] = sums[j] + v
    }
    if (mean(n - 14, 14) < 0.3) continue
    if (lag >= gap + n && mean(0, n) > 0.42 && mean(0, 12) > 0.35) return
    for (let k = Math.max(12, n + gap - lag); k <= n - 36; k++) {
      const t = start + k
      if (t > 0.42 * frames) break
      const body = mean(k, n - k),
        head = mean(k, 12),
        before = mean(k - 12, 12)
      if (body < 0.41 || head < 0.34 || before > 0.22 || s.motion(t, n - k) < 0.38) continue
      const score =
        0.65 * body +
        0.35 * head -
        0.44 * before +
        0.06 * (entry[t] + entry[t + gap] + entry[t + lag]) -
        0.001 * k
      if (score > best) {
        best = score
        pick = t
      }
    }
  }
  if (pick === start) return
  const whole = wholePair(pair, s)
  if (whole) return whole
  // A loud shared downbeat between a soft pickup and the repeated
  // answer belongs to both complete performances, even if the last
  // reprise only contains the answer.
  if (Math.min(entry[start], entry[start + gap]) < 0.1) {
    const rise = (i: number) => s.level(i, 8) - s.level(i - 8, 8)
    for (let i = start + 12; i <= pick - 16; i++) {
      if (
        Math.min(entry[i], entry[i + gap]) >= 1.2 &&
        Math.min(rise(i), rise(i + gap)) > 4 &&
        s.motion(i, pick - i) > 0.5
      ) {
        pick = i
        break
      }
    }
  }
  return { ...pair, start: pick }
}

export function checkReturns(pair: Pair, evidence: Evidence): Pair {
  return (
    openingPair(pair, evidence) ??
    separatedRefrain(pair, evidence) ??
    isolatedHook(pair, evidence) ??
    completeTake(pair, evidence)
  )
}
