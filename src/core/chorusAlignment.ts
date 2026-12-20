import type { LyricPlan, Range } from './chorusLyrics'
import type { SongSection } from '../shared/songSections'

// A long instrumental gap in line-timed lyrics gets assigned to the
// preceding line. Use the duration sung on the other take if available,
// otherwise use the release heard on the recording.
function alignTails({ rows, duration }: LyricPlan, heard: SongSection[], chosen: Range[]) {
  const [a, b] = heard
  const other = chosen.findIndex((r, i) => i > 0 && Math.abs(r.start - b.start) <= 1.5)
  if (other < 1 || Math.abs(chosen[0].start - a.start) > 1.5) return
  const first = rows.find((l) => l.start === chosen[0].start)
  if (!first) return
  const near = (t: number, v: number) => Math.abs(t - v) <= 1.5
  const cut = rows.findIndex(
    (l, i) =>
      i > 0 &&
      near(l.start, a.end!) &&
      near(rows[i - 1].sungUntil, a.end!) &&
      rows[i - 1].timed &&
      l.start - first.start >= 16 &&
      rows.some((r) => r.start < first.start - 8 && r.text === l.text)
  )
  const echo =
    cut > 0
      ? rows.findIndex(
          (l, i) =>
            i > 0 &&
            near(l.start, b.end!) &&
            l.text === rows[cut].text &&
            rows[i - 1].text === rows[cut - 1].text &&
            near(rows[i - 1].sungUntil, b.end!)
        )
      : -1
  if (echo > 0 && chosen[0].end > a.end! + 5 && chosen[other].end > b.end! + 5) {
    // The intro returns as a tag after both sung releases.
    return chosen.map((r, i) =>
      i === 0 || i === other ? { ...r, end: rows[(i === 0 ? cut : echo) - 1].sungUntil } : r
    )
  }
  const last = rows.find(
    (l) =>
      !l.timed &&
      l.sungUntil - l.start > 14 &&
      l.start >= first.start + 12 &&
      l.start < a.end! - 1 &&
      a.end! < l.start + 10 &&
      Math.abs(l.end - chosen[0].end) < 0.1
  )
  if (!last) return
  const paired = rows.find((l) => l.text === last.text && near(l.start - last.start, b.start - a.start))
  if (!paired) return
  const length = paired.sungUntil - paired.start
  // Two open-ended rows can both be a long held note. Look for a
  // shorter rendition before trimming both at the audio boundary.
  const bounded = (l: LyricPlan['rows'][number], i: number) =>
    l.text === last.text &&
    (l.timed || i + 1 < rows.length) &&
    l.sungUntil - l.start >= 2 &&
    l.sungUntil - l.start <= 8
  if (!rows.some(bounded)) return
  const end = bounded(paired, rows.indexOf(paired)) ? last.start + length : a.end!
  if (end >= chosen[0].end || end > duration) return
  return chosen.map((r, i) =>
    i === 0 ? { ...r, end } : i === other && length > 14 && b.end! < r.end ? { ...r, end: b.end! } : r
  )
}

// Compare original words on the two audio timelines without assuming the
// lyric provider used the same line breaks in both performances.
export function alignVoices(plan: LyricPlan, heard: SongSection[], chosen?: Range[]): Range[] | undefined {
  const { rows, duration, candidates } = plan
  const [a, b] = heard
  if (!a?.end || !b?.end || !rows.length) return
  const span = a.end - a.start
  const gap = b.start - a.start
  const take = chosen?.[0]
  // A duplicated verse and hook may be indexed as four alternating
  // ranges. Confirm a new, equally delayed line after both verse
  // releases and a shared cadence, rather than assuming four hooks.
  if (
    chosen?.length === 4 &&
    heard.length === 2 &&
    span >= 25 &&
    [0, 2].every(
      (i, j) =>
        chosen[i].end - chosen[i].start > 50 &&
        Math.abs(chosen[i].end - chosen[i + 1].start) < 2 &&
        Math.abs(chosen[i + 1].start - heard[j].start) < 3 &&
        chosen[i + 1].end >= heard[j].end! - 2
    )
  ) {
    const heads = [a, b].map((h) =>
      rows.find((l) => l.timed && l.start >= h.start + 3 && l.start < h.start + 7)
    )
    const tails = [a, b].map((h) => rows.find((l) => l.timed && Math.abs(l.sungUntil - h.end!) < 2))
    if (
      heads[0] &&
      heads[1] &&
      heads[0].text === heads[1].text &&
      tails[0] &&
      tails[1] &&
      tails[0].text === tails[1].text &&
      Math.abs(heads[1].start - heads[0].start - gap) < 1 &&
      candidates.some(
        (c) =>
          c.strong &&
          c.ranges.length === 4 &&
          c.ranges[1].start === heads[0]!.start &&
          c.ranges[3].start === heads[1]!.start
      )
    )
      return [
        { start: heads[0].start, end: tails[0].sungUntil },
        { start: heads[1].start, end: tails[1].sungUntil }
      ]
  }
  // In translated or reworded verses only a short tag may repeat
  // verbatim. Confirm the longer lead and release on all three takes.
  if (
    !take &&
    heard.length === 3 &&
    span >= 24 &&
    candidates.some(
      (c) =>
        c.ranges.length === 3 &&
        c.ranges.every(
          (r, i) =>
            r.end - r.start < 10 &&
            r.start > heard[i].start + 10 &&
            r.end < heard[i].end! - 4 &&
            Math.abs(r.start - c.ranges[0].start - heard[i].start + a.start) < 1
        )
    )
  ) {
    const heads = heard.map((h) =>
      rows.find(
        (l) => l.timed && l.start >= h.start + 3 && l.start < h.start + 7 && l.sungUntil - l.start >= 5
      )
    )
    const tails = heard.map((h) => rows.find((l) => l.timed && Math.abs(l.sungUntil - h.end!) < 1.5))
    if (
      heads[0] &&
      heads[1]?.text === heads[0].text &&
      heads.every(
        (l, i) => l && tails[i] && Math.abs(l.start - heads[0]!.start - heard[i].start + a.start) < 1
      )
    )
      return heads.map((l, i) => ({ start: l!.start, end: tails[i]!.sungUntil }))
  }
  // A pickup shared by two verses must not displace a hook already
  // confirmed by four or more performances.
  if (chosen && chosen.length >= 4 && chosen[0].start >= duration * 0.12) return
  const common = (lag: number) =>
    rows.filter(
      (l) =>
        l.start >= a.start - 5 &&
        l.start < a.end! &&
        l.text.length >= 3 &&
        rows.some((r) => r.text === l.text && Math.abs(r.start - l.start - lag) < 1.5)
    )
  // With three takes the strongest sound can be a return with different
  // words. Check the other lyric take before accepting a full verse
  // that runs all the way up to (or includes) this refrain.
  if (
    take &&
    chosen?.length === 2 &&
    take.end - take.start >= 54 &&
    span >= 22 &&
    Math.abs(gap - (chosen[1].start - take.start)) > 2 &&
    a.start > take.start + 18 &&
    a.start <= take.end + 2
  ) {
    const lag = chosen[1].start - take.start
    const shared = common(lag)
    const start = shared.find((l) => Math.abs(l.start - a.start) < 2)
    const end = shared.find((l) => Math.abs(l.sungUntil - a.end!) < 2.5)
    if (start && end && shared.length >= 3 && end.start > start.start + 10) {
      const other = rows.find((r) => r.text === start.text && Math.abs(r.start - start.start - lag) < 1.5)
      const release = rows.find((r) => r.text === end.text && Math.abs(r.start - end.start - lag) < 1.5)
      if (
        other &&
        release &&
        release.sungUntil <= duration &&
        other.start >= end.sungUntil &&
        release.sungUntil - other.start >= 10
      )
        return [
          { start: start.start, end: end.sungUntil },
          { start: other.start, end: release.sungUntil }
        ]
    }
  }
  if (!take) {
    // A pair of long word-timed lines can be too short in line count
    // to stand on its own. Confirm it with both audio boundaries and
    // the rest before the next sung section.
    const complete = candidates.find((c) => {
      const p = c.ranges[0]
      if (c.ranges.length < 3 || Math.abs(p.start - a.start) > 1 || Math.abs(p.end - a.end!) > 2)
        return false
      return rows.some(
        (l, i) =>
          l.timed && l.sungUntil - l.start > 8 && l.sungUntil === p.end && rows[i + 1]?.start - p.end > 5
      )
    })
    if (complete) return complete.ranges
  }
  const matching = common(gap)
  if (matching.length < 3) return
  const clipped =
    take && take.end - take.start >= 54 && take.end - a.end > 12 && Math.abs(take.start - a.start) < 3
  const head = matching.find((l) => l.start >= a.start - (clipped ? 0.5 : 1.5))
  if (!head) return
  // Favor a coincident pair over an earlier or later line if the
  // same words continue all the way through both performances.
  if (take && chosen) {
    let ranges = chosen
    const ahead = take.start - head.start
    // Two identical lead-ins do not outweigh another complete take
    // starting at the hook. Check the preceding line on that take too.
    const supportedPickup =
      ahead <= 0 ||
      chosen.length < 3 ||
      chosen.slice(2).some((r) => {
        const i = rows.findIndex((l) => l.start === r.start)
        return i > 0 && rows[i - 1].text === head.text && r.start - rows[i - 1].sungUntil < 1.5
      })
    if (
      supportedPickup &&
      Math.abs(head.start - a.start) < 1 &&
      // Keep a fully repeated lead unless the aligned entrance restores
      // a missing long line, or the lyric timing includes a trailing gap.
      ((ahead > 6 && ahead < 14 && head.sungUntil - head.start > 6) ||
        (Math.abs(take.start - a.start) > 2 &&
          (chosen.length === 2 || chosen[2].start - chosen[1].end > 1) &&
          ahead < 6 &&
          ahead > -10 &&
          rows.some((l) => !l.timed && l.end === take.end && l.sungUntil - l.start > 14))) &&
      matching.length >= 4 &&
      Math.abs(take.end - a.end) < 5
    ) {
      const exact = candidates.find(
        (c) =>
          c.strong &&
          c.ranges[0].start === head.start &&
          Math.abs(c.ranges[1].start - b.start) < 1 &&
          Math.abs(c.ranges[0].end - take.end) < 1 &&
          Math.abs(c.ranges[1].end - b.end!) < 3 &&
          (c.ranges.length >= chosen.length || head.start < take.start)
      )
      if (exact) ranges = exact.ranges
    }
    const tails = alignTails(plan, heard, ranges)
    if (tails) return tails
    if (ranges !== chosen)
      return [...ranges, ...chosen.filter((r) => r.start >= ranges.at(-1)!.end)].slice(0, 5)
  }
  // Line-only lyrics sometimes repeat a single tag throughout a break.
  // Use the shared audio release inside its first occurrence, not the
  // display timeout of the last copy.
  if (
    chosen?.length === 2 &&
    matching.length >= 4 &&
    Math.abs(head.start - a.start) <= 1 &&
    chosen.every((r, i) => r.end - heard[i].end! > 6 && Math.abs(heard[i].start - r.start) < 5)
  ) {
    const tags = heard.map((part) =>
      rows.find(
        (l, k) =>
          !l.timed &&
          l.start < part.end! &&
          l.sungUntil > part.end! &&
          l.sungUntil - l.start > 8 &&
          rows[k + 1]?.text === l.text
      )
    )
    if (tags[0] && tags[0].text === tags[1]?.text) {
      const second = rows.find((l) => l.text === head.text && Math.abs(l.start - b.start) < 1)
      if (second && second.start >= a.end && a.end - head.start >= 12 && b.end - second.start >= 12)
        return [
          { start: head.start, end: a.end },
          { start: second.start, end: b.end }
        ]
    }
  }
  const near = head.start - a.start <= 5
  // The audio and two separated pairs of short lines can agree even
  // when the intervening answers were split differently.
  if (!take) {
    if (!near || matching.at(-1)!.start - head.start < 10) return
  } else {
    const pickup = take.start - head.start
    const earlier =
      near &&
      pickup > 6 &&
      pickup < 14 &&
      matching.filter((l) => l.start >= head.start && l.start < take.start - 0.5).length >= 2 &&
      Math.abs(a.end - take.end) < 6
    const short =
      take.start < duration * 0.13 &&
      head.start - take.end > 8 &&
      a.end - head.start >= 13 &&
      matching.at(-1)!.start - head.start > 9
    // A long repeated verse can straddle the true hook. Check that
    // the matching words persist into the second half of the estimate.
    const extended = take.end - take.start >= 54 && take.end - a.end < 4
    const later =
      near &&
      head.start - take.start > 7 &&
      head.start < take.end &&
      (extended || take.end < a.start + span * 0.45) &&
      span >= 22 &&
      matching.at(-1)!.start > a.start + span * 0.5
    // A chorus with varied answers can score only short word matches
    // until its final back-to-back repeats. Restore the earlier take if
    // the audio delay agrees and repeated words span both halves.
    const reprise =
      near &&
      Math.abs(b.start - take.start) < 5 &&
      take.start > duration * 0.48 &&
      matching.length >= 4 &&
      matching.at(-1)!.start - head.start > span * 0.55
    if (!earlier && !short && !later && !reprise && !(clipped && near && matching.length >= 5)) return
  }
  const paired = rows.find((l) => l.text === head.text && Math.abs(l.start - head.start - gap) < 1.5)!
  const aligned = [head, paired].map((l, i) => {
    const end = heard[i].end!
    const finish = rows.find(
      (r) => r.start > l.start && Math.abs(r.sungUntil - end) < 2.5 && r.sungUntil <= duration
    )
    return { start: l.start, end: finish?.sungUntil ?? end }
  })
  if (aligned[0].end > paired.start || aligned.some((r) => r.end - r.start < 12)) return
  // Retain separate, confirmed returns after the aligned takes. An
  // overlapping fragment of the same performance is not another return.
  for (const r of chosen ?? []) {
    if (r.start >= aligned.at(-1)!.end && r.end - r.start >= span * 0.55 && aligned.length < 5)
      aligned.push(r)
  }
  return aligned
}

// Resolve a disagreement between two *complete* pairs. Prefer the long
// sung section over a short lyrical suffix or a verse ending immediately
// before it. Never move to a louder instrumental break on energy alone.
function reconcileTakes(
  plan: LyricPlan,
  chosen: Range[],
  heard: SongSection[],
  drop: (at: number) => number
) {
  const { duration, rows } = plan
  const [a, b] = heard,
    [first, second] = chosen
  if (!a?.end || !b?.end || !second || rows.length < 8) return
  const length = a.end - a.start
  // Dense verse answers can keep the same backing and cadence after
  // the words change. Trust the full pair only when both drops agree,
  // the pickups line up, and no other occurrence gets swallowed.
  if (
    length >= 35 &&
    a.start < duration * 0.18 &&
    first.start > a.start &&
    first.start - a.start <= 3.5 &&
    a.end > first.end + 8 &&
    a.end <= second.start &&
    Math.min(drop(a.end), drop(b.end)) > 2
  ) {
    const j = chosen.findIndex((r, i) => i > 1 && Math.abs(r.start - b.start) <= 3.5)
    if (
      j > 1 &&
      b.end > chosen[j].end + 8 &&
      b.start >= chosen[j - 1].end &&
      (!chosen[j + 1] || b.end <= chosen[j + 1].start) &&
      Math.abs(first.start - a.start - chosen[j].start + b.start) < 1 &&
      rows.filter((l) => !l.timed && l.start >= first.start && l.start < first.end).length >= 10
    )
      return chosen.map((r, i) =>
        i === 0 ? { start: a.start, end: a.end! } : i === j ? { start: b.start, end: b.end! } : r
      )
  }
  // A final repeat followed by the verse can absorb that entire verse.
  // Match its first and last sung lines to the two confirmed takes.
  const last = heard[2]
  if (
    chosen.length === 3 &&
    heard.length === 3 &&
    last?.end &&
    chosen[2].end > last.end + 10 &&
    [first, second].every(
      (r, i) => Math.abs(r.start - heard[i].start) <= 1 && Math.abs(r.end - heard[i].end!) <= 2
    )
  ) {
    const head = rows.find((l) => l.start === first.start)
    const tail = rows.find((l) => l.end === first.end)
    const start = rows.find(
      (l) =>
        l.timed && l.text === head?.text && l.start >= second.end && Math.abs(l.start - last.start) < 1.5
    )
    const end = rows.find((l) => l.timed && l.text === tail?.text && Math.abs(l.end - last.end!) < 1.5)
    if (start && end && end.start > start.start + 10)
      return [first, second, { start: start.start, end: end.end }]
  }
  // A shared opening followed by different words can resolve with
  // two short answers. The last one may be delayed in the reprise.
  // Keep the breath and the last note in the acoustic decision.
  if (
    length >= 30 &&
    Math.abs(first.start - a.start) < 1 &&
    Math.abs(second.start - b.start) < 1 &&
    a.end - first.end > 10 &&
    Math.abs(a.end - first.end - b.end + second.end) < 2 &&
    drop(b.end) > 5 &&
    drop(a.end) < 1 &&
    chosen.length === 2
  ) {
    const ending = (r: Range, stop: number) => {
      const lines = rows.filter((l) => l.timed && l.start >= r.end - 0.1 && l.start < stop + 4)
      const [last, prior] = lines.slice(-2).reverse()
      if (
        lines.length >= 3 &&
        prior.text.length >= 3 &&
        prior.text.length === last.text.length &&
        Math.abs(prior.end - stop) < 3 &&
        last.start - prior.end > 1 &&
        last.sungUntil > stop + 2 &&
        last.sungUntil <= duration &&
        !rows.some((l) => l.start >= last.sungUntil && l.start < last.sungUntil + 4)
      )
        return last
    }
    const tail = ending(first, a.end),
      echo = ending(second, b.end)
    if (tail && echo && tail.text.length === echo.text.length && tail.sungUntil < second.start)
      return [
        { ...first, end: a.end },
        { ...second, end: echo.sungUntil }
      ]
  }
  // A second half with different words can disappear from a lyric
  // match. Require the same offsets in both takes, continuous singing,
  // and a long final line or a rest at the shared acoustic release.
  if (
    length >= 26 &&
    length <= 54 &&
    a.start >= duration * 0.18 &&
    a.start <= duration * 0.45 &&
    Math.abs(first.start - a.start) < 4.5 &&
    Math.abs(first.start - a.start - second.start + b.start) < 1.5 &&
    a.end - first.end > 10 &&
    Math.abs(a.end - first.end - b.end + second.end) < 2.5 &&
    Math.max(drop(first.end), drop(second.end)) < 2 &&
    a.end + 3 <= second.start &&
    (!chosen[2] || b.end + 3 <= chosen[2].start)
  ) {
    const tails = [first, second].map((r, i) => {
      const stop = heard[i].end!
      const fragment = rows.filter((l) => l.start >= r.end - 1 && l.start < stop)
      if (
        fragment.length < 2 ||
        fragment[0].start - r.end > 2 ||
        fragment.some((l, j) => j > 0 && l.start - fragment[j - 1].sungUntil > 3)
      )
        return
      return fragment.find((l) => Math.abs(l.end - stop) < 2.5 && l.end - l.start >= 2.5)
    })
    const [x, y] = tails
    if (
      x &&
      y &&
      (drop(a.end) > 2 || Math.min(x.end - x.start, y.end - y.start) > 6) &&
      !rows.some((l) => l.start >= x.end && l.start < x.end + 2)
    )
      return [
        { ...first, end: Math.max(a.end, x.end) },
        { ...second, end: Math.max(b.end, y.end) },
        ...chosen.slice(2)
      ]
  }
  // Overlapping lyric candidates can consist of two consecutive halves
  // and one full performance. Require both audio entrances and both
  // releases before substituting a longer, paired lyric candidate.
  const earlierLift =
    first.start - a.start > 10 &&
    Math.abs(first.end - a.end) < 3 &&
    Math.max(drop(a.start), drop(b.start)) < -4 &&
    Math.abs(drop(b.end)) < 2
  if (
    length >= 35 &&
    chosen.length >= 3 &&
    a.start < first.start - 2 &&
    (a.end > first.end + 4 || earlierLift)
  ) {
    const paired = plan.candidates.find(
      (c) =>
        c.strong &&
        c.ranges
          .slice(0, 2)
          .every((r, i) => Math.abs(r.start - heard[i].start) < 1 && Math.abs(r.end - heard[i].end!) < 3)
    )
    if (paired)
      return [...paired.ranges, ...chosen.filter((r) => r.start >= paired.ranges.at(-1)!.end)].slice(0, 5)
  }
  if (length < 18 || length > 52 || a.start < duration * 0.21 || a.start > duration * 0.42) return
  // An opening quotation can have the same words and timing as the hook.
  // Require three complete, later performances in the recording and
  // confirmation of each entrance in the lyric timeline.
  if (
    heard.length === 3 &&
    chosen.length >= 4 &&
    first.start < duration * 0.16 &&
    first.end < a.start - 8 &&
    Math.abs(second.start - a.start) < 3 &&
    Math.abs(chosen[2].start - b.start) < 3
  ) {
    const lead = rows.find((l) => l.start === second.start)
    const aligned = heard.map((part) => {
      const head = rows.find((l) => l.text === lead?.text && Math.abs(l.start - part.start) < 3)
      const tail = rows.find((l) => l.timed && Math.abs(l.end - part.end!) < 2 && l.start > part.start + 8)
      if (head && tail && tail.end - head.start >= 12) return { start: head.start, end: tail.end }
    })
    const complete = aligned.filter((r): r is Range => !!r)
    if (complete.length === 3 && complete.every((r, i) => !i || r.start >= complete[i - 1].end))
      return complete
  }
  const delta = first.start - a.start,
    offset = second.start - b.start
  const suffix = delta > 5 && first.end - first.start < 24 && Math.abs(first.end - a.end) < 5
  const nearVerse = Math.abs(first.end - a.start) < 4
  const intro = first.end <= a.start && first.start < duration * 0.16
  const late =
    first.start > a.end + 8 && first.start > duration * 0.4 && first.start < b.end && first.end > b.start
  if (!suffix && !nearVerse && !intro && !late) return
  const lifts = [-drop(a.start), -drop(b.start), drop(a.end), drop(b.end)]
  const power = lifts.reduce((sum, l) => sum + Math.min(6, l), 0)
  const inPart = (start: number, end: number) =>
    rows.filter((l) => l.start >= start - 2 && l.start < end - 1)
  const before = inPart(a.start, a.end)
  if (before.length < 3) return
  if (suffix) {
    let altered: LyricPlan['rows'][number] | undefined
    // A pickup confirmed by the first two verses need not belong
    // to the hook. Check the words directly ahead of the next take.
    if (chosen.length >= 3 && before.filter((l) => l.start < first.start).length === 1) {
      const prior = rows.find((l) => Math.abs(l.start - a.start) <= 1.5)
      // A different lyric sung in the same slot can still be the first
      // line. Require a complete, comparable phrase and two strong
      // entrances, not a word from the preceding refrain.
      if (prior && Math.min(lifts[0], lifts[1]) > 2)
        altered = rows.find(
          (l) =>
            l.timed &&
            l.start >= second.end &&
            Math.abs(l.start + delta - chosen[2].start) < 1.5 &&
            Math.abs(l.sungUntil - chosen[2].start) < 1 &&
            Math.abs(l.sungUntil - l.start - (prior.sungUntil - prior.start)) < 2
        )
      if (
        prior &&
        !altered &&
        !rows.some((l) => l.text === prior.text && Math.abs(l.start + delta - chosen[2].start) < 2)
      )
        return
    }
    if (lifts.reduce((v, x) => v + x, 0) < 5 || Math.abs(offset - delta) > 2) return
    const paired = before.filter((l) =>
      rows.some((r) => r.text === l.text && Math.abs(r.start - l.start - (b.start - a.start)) < 1.5)
    )
    const head = paired.find((l) => Math.abs(l.start - a.start) < 1.5)
    if (!head || paired.length < 3 || paired.length < before.length * 0.7) return
    const other = rows.find((r) => r.text === head.text && Math.abs(r.start - b.start) < 1.5)
    if (!other || first.end > other.start) return
    return [
      { ...first, start: head.start },
      { ...second, start: other.start },
      ...chosen.slice(2).map((r, i) => (!i && altered ? { ...r, start: altered.start } : r))
    ]
  }
  // When the opening lyrics are repeated at the very entrance of the
  // audio winner, that winner can itself be the second occurrence.
  if (
    intro &&
    chosen.length >= 3 &&
    Math.abs(second.start - a.start) < 2 &&
    first.end - first.start >= 16 &&
    rows.filter((l) => l.start >= first.start && l.start < first.end).length >= 10
  )
    return
  if (power < 8 || Math.abs(first.start - a.start) < 10) return
  const secondVoice = inPart(b.start, b.end)
  if (
    !secondVoice.length &&
    !(rows.some((l) => l.start < b.start && l.sungUntil > b.end!) && drop(b.end) > 5)
  )
    return
  if (first.start < duration * 0.05 && chosen.length > 2 && power < 9) return
  if (nearVerse && !intro && first.end - first.start < 30 && first.end > a.start + 2) return
  if (chosen.length > 2 && first.start >= duration * 0.15 && first.end - first.start < 30) return
  return heard
    .filter((part, i) => i < 2 || inPart(part.start, part.end!).length > 1)
    .map(({ start, end }) => ({ start, end: end! }))
}

// Check the final lyric candidate against the full recording. Only move
// a release when the entrances line up and there is evidence beyond
// the last shared word (or a real break inside a long untimed line).
export function vocalEdges(
  plan: LyricPlan,
  chosen: Range[],
  heard: SongSection[],
  drop: (at: number) => number,
  match: (a: number, b: number) => number
) {
  const { rows, candidates, duration } = plan
  const [a, b] = heard
  const [first, second] = chosen
  if (!a?.end || !b?.end || !second || !rows.length) return
  const agreed = reconcileTakes(plan, chosen, heard, drop)
  if (agreed) return agreed
  const near = (x: number, y: number) => Math.abs(x - y) < 1
  // A hook with alternating answers can start one full line pair
  // earlier. Require the same lead and answer on every performance.
  if (chosen.length >= 3 && a.start - first.start > 8 && near(a.end, first.end)) {
    const indices = chosen.map((r) => rows.findIndex((l) => l.start === r.start))
    const i = indices[0]
    if (
      i >= 2 &&
      indices.every(
        (k, j) =>
          k >= 2 &&
          rows[k - 2].text === rows[k].text &&
          rows[k - 1].text === rows[i - 1].text &&
          rows[k - 2].text !== rows[k - 1].text &&
          rows[k].start - rows[k - 2].start >= 8 &&
          rows[k].start - rows[k - 2].start <= 16 &&
          (!j || rows[k - 2].start >= chosen[j - 1].end)
      )
    ) {
      return chosen.map((r, j) => ({ ...r, start: rows[indices[j] - 2].start }))
    }
  }
  // A repeated short answer may be indexed more often than the complete
  // line. Use the preceding pickup if both detached takes start there.
  if (
    a.start > duration * 0.48 &&
    chosen.length === 2 &&
    candidates[0]?.ranges.length >= 4 &&
    chosen.every(
      (r, i) => r.start - heard[i].start > 1 && r.start - heard[i].start < 4 && near(r.end, heard[i].end!)
    )
  ) {
    const heads = [a, b].map((t) => rows.find((l) => near(l.start, t.start)))
    if (heads.every((l, i) => l && l.timed && near(l.sungUntil, chosen[i].start))) {
      return chosen.map((r, i) => ({ ...r, start: heads[i]!.start }))
    }
  }
  // A short repeated lead-in is weaker than three matched openings
  // covering the same releases and the full audio pair.
  if (
    chosen.length >= 3 &&
    a.start - first.start > 4 &&
    a.start - first.start < 10 &&
    near(first.end, a.end) &&
    near(second.end, b.end) &&
    a.end - a.start >= 18
  ) {
    const aligned = candidates.find(
      (c) =>
        c.strong &&
        c.ranges.length === chosen.length &&
        near(c.ranges[0].start, a.start) &&
        near(c.ranges[1].start, b.start) &&
        c.ranges.every(
          (r, i) =>
            near(r.end, chosen[i].end) &&
            Math.abs(r.start - chosen[i].start - (a.start - first.start)) < 1.5
        )
    )
    if (
      aligned &&
      rows.filter((l) => l.timed && l.start >= first.start && l.start < aligned.ranges[0].start).length >= 2
    )
      return aligned.ranges
  }
  if (Math.abs(first.start - a.start) > 3 || first.end >= second.start) return
  const diff = a.end - first.end
  const fall = drop(a.end)

  // A short coda may quote the same words after all three releases.
  // Require an actual word ending at each cut and a break before the
  // repeated coda on the first take. Never infer this from line lengths.
  if (
    chosen.length >= 3 &&
    heard.length >= 3 &&
    diff < -3 &&
    fall > 2 &&
    chosen
      .slice(0, 3)
      .every((r, i) => Math.abs(heard[i].start - r.start) < 1.5 && r.end - heard[i].end! > 3)
  ) {
    const last = chosen
      .slice(0, 3)
      .map((r, i) =>
        rows.findIndex((l) => l.timed && Math.abs(l.sungUntil - heard[i].end!) < 1.5 && l.start > r.start)
      )
    const head = rows[last[0]],
      coda = rows[last[0] + 1]
    if (
      head &&
      coda &&
      coda.start - head.sungUntil > 0.5 &&
      last.every(
        (j, i) =>
          j >= 0 &&
          rows[j].text === head.text &&
          rows[j + 1]?.text === coda.text &&
          near(rows[j + 1].end, chosen[i].end)
      )
    )
      return chosen.map((r, i) => (i < last.length ? { ...r, end: rows[last[i]].sungUntil } : r))
  }
  const contrast = match(a.end - 6, b.end - 6)
  const open = rows.find(
    (l) =>
      !l.timed &&
      l.start < first.end &&
      l.start < a.end! &&
      l.sungUntil > a.end! &&
      l.sungUntil - l.start > 14 &&
      first.end - l.start <= 8.01
  )
  let end = first.end
  // Two different answers can converge on the same timed final line.
  // Keep both real word endings if the long audio continuation agrees.
  if (diff > 10 && diff < 25 && near(first.start, a.start) && near(second.start, b.start)) {
    const tail = rows.find((l) => l.timed && l.start > first.end && Math.abs(l.sungUntil - a.end!) < 2.5)
    const echo =
      tail &&
      rows.find(
        (l) =>
          l.timed && l.text === tail.text && l.start > second.end && Math.abs(l.sungUntil - b.end!) < 2.5
      )
    if (tail && echo && tail.sungUntil <= second.start && echo.sungUntil <= (chosen[2]?.start ?? duration))
      return [{ ...first, end: tail.sungUntil }, { ...second, end: echo.sungUntil }, ...chosen.slice(2)]
  }
  // An explicitly sung copy of the same last line beats a loudness dip.
  // For line-only lyrics use a bounded rendition as a duration estimate.
  if (open && Math.abs(diff) < 3 && fall > 4) {
    const replies = rows.filter(
      (l) =>
        l.text === open.text &&
        l.start > first.end &&
        l.sungUntil - l.start >= 2 &&
        l.sungUntil - l.start <= 8
    )
    if (diff < 0 && replies.some((l) => near(l.sungUntil - l.start, first.end - open.start))) return
    if (diff > 0 && drop(first.end) > fall) return

    end = a.end
  } else if (
    diff >= 4 &&
    diff <= 16 &&
    (fall > 5 || (fall > 1 && contrast > 0.35) || (fall > 3 && drop(b.end) > 3))
  ) {
    // The last answer can change even though the music continues.
    const tail = rows.find(
      (l) => l.timed && l.start >= first.end - 0.1 && Math.abs(l.sungUntil - a.end!) < 1.2
    )
    end = tail?.sungUntil ?? a.end
  } else if (diff < -5 && diff >= -16 && fall > 1.5) {
    // Do not let an instrumental or long post-chorus count as a sung
    // extension unless the same words still continue after the release.
    const last = rows.find((l) => near(l.end, a.end!) && l.start >= a.start)
    const repeated = rows.some(
      (l) =>
        l.start >= a.end! - 1 &&
        l.start < first.end &&
        rows.some((r) => l.text === r.text && Math.abs(r.start - l.start - (b.start - a.start)) < 3)
    )
    const sustained = rows.some((l) => l.timed && near(l.start, a.end!) && l.sungUntil - l.start > 14)
    if (last && !sustained && !repeated && (contrast > 0.4 || drop(b.end) > 4) && (last.timed || fall > 5))
      end = last.end
  }
  if (end !== first.end && end <= second.start && end <= duration && end - first.start >= 12)
    return [{ ...first, end }, ...chosen.slice(1)]
}
