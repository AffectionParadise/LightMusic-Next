import type { Line } from './lyrics'

export type Range = { start: number; end: number }
type LyricRow = Range & { text: string; sungUntil: number; timed: boolean }
export type LyricPlan = { candidates: Candidate[]; rows: LyricRow[]; duration: number }
export type Candidate = { ranges: Range[]; score: number; strong: boolean }
// Allow a short ad-lib, dropped syllable or small variation within a repeated
// line. The opening line of a passage must still be an exact match.
function similar(a: string, b: string) {
  if (a === b) return true
  const length = Math.min(a.length, b.length)
  if (length < 6 || Math.abs(a.length - b.length) > 2) return false
  let prefix = 0,
    suffix = 0
  while (prefix < length && a[prefix] === b[prefix]) prefix++
  while (suffix < length - prefix && a.at(-suffix - 1) === b.at(-suffix - 1)) suffix++
  return prefix + suffix >= Math.max(a.length, b.length) - 2
}

// Compare original timed lines, not translations, instrumental placeholders
// or backing vocals. Keep the real line boundaries of each performance.
function timedRows(lines: Line[], duration: number, offset: number) {
  const rows: LyricRow[] = []
  if (lines.length > 1600 || !Number.isFinite(duration) || duration < 25 || duration > 900) return rows
  for (const [i, line] of lines.entries()) {
    if (
      line.kind === 'instrumental' ||
      line.time < 0 ||
      !Number.isFinite(line.time) ||
      !line.text ||
      line.text.length > 280
    )
      continue
    const text = line.text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '')
    if (!text || /^(?:作[词曲]|编曲|制作人|演唱|lyric[ist]*by|composer)/u.test(text)) continue
    const start = Math.max(0, line.time - offset)
    const next = lines[i + 1]?.time
    const end = Math.min(
      duration,
      (line.endTime ?? line.words.at(-1)?.endTime ?? next ?? line.time + 4) - offset,
      next > line.time ? next - offset : duration,
      start + 8
    )
    if (end > start && start > (rows.at(-1)?.start ?? -1))
      rows.push({
        text,
        start,
        end,
        timed: line.endTime != null || line.words.at(-1)?.endTime != null,
        sungUntil: Math.max(
          end,
          (line.endTime ?? line.words.at(-1)?.endTime ?? next ?? line.time + 4) - offset
        )
      })
  }
  return rows
}
export function lyricRepeats(lines: Line[], duration: number, offset = 0): LyricPlan {
  const rows = timedRows(lines, duration, offset)
  // Use the actual silent gap for phrase boundaries. The 8 s display
  // cap on a long lyric line is not evidence of a pause.
  const pause = (i: number) => (i > 0 && rows[i] ? Math.max(0, rows[i].start - rows[i - 1].sungUntil) : 0)
  const pace = (from: number, to: number) => (rows[to].start - rows[from].start) / (to - from)
  // Endpoint for a performed lyric can be longer than the comparison
  // window. Keep an actual word end, never the entire trailing silence.
  function release(last: number) {
    const row = rows[last]
    const next = rows[last + 1]
    return Math.min(
      duration,
      next?.start ?? duration,
      row.sungUntil,
      row.start + (row.timed && (!next || next.start - row.sungUntil > 0.05) ? 14 : 8)
    )
  }
  const byText = new Map<string, number[]>()
  const found = new Map<string, Candidate>()
  for (const [j, b] of rows.entries()) {
    const same = byText.get(b.text) ?? []
    byText.set(b.text, same)
    for (const i of same) {
      const a = rows[i]
      const gap = b.start - a.start
      if (gap < 12 || j - i < 2) continue
      // A recurring hook with changing answers can still frame a
      // refrain. Require two parallel phrases in two performances.
      if (b.text.length >= 5 && gap >= 40 && same.length >= 2 && pause(i) > 1.5 && pause(j) > 1.5) {
        for (let width = 2; width <= 5; width++) {
          const length = 2 * width
          if (j - i < length || j + length > rows.length) break
          if (rows[i + width].text !== a.text || rows[j + width].text !== a.text) continue
          const interval = rows[i + width].start - a.start
          if (interval < 10 || interval > 22) continue
          const aligned = rows
            .slice(i + 1, i + length)
            .every(
              (row, k) =>
                Math.abs(rows[j + 1 + k].start - b.start - (row.start - a.start)) < 2 &&
                row.text.length >= 4 &&
                row.text !== rows[i + k].text
            )
          if (
            aligned &&
            (pause(i + length) > 3 || rows[i + length].text === a.text) &&
            release(i + length - 1) < b.start - 2
          ) {
            found.set(':' + a.text, {
              ranges: [i, j].map((k) => ({ start: rows[k].start, end: release(k + length - 1) })),
              strong: true,
              score: 21
            })
            break
          }
        }
      }
      const beat = rows[j + 2] && similar(rows[i + 2].text, rows[j + 2].text) ? 2 : 1
      if (!rows[j + beat]) continue
      const step = (rows[j + beat].start - b.start) / (rows[i + beat].start - a.start)
      const tempo = step > 0.43 && step < 0.66 ? 0.5 : step > 1.65 && step < 2.3 ? 2 : 1
      const distinct = new Set<string>()
      let n = 0,
        letters = 0,
        mismatch = 0
      for (; n < Math.min(28, j - i, rows.length - j); n++) {
        const x = rows[i + n],
          y = rows[j + n]
        if (
          x.end > b.start ||
          x.end - a.start > 64 ||
          y.end - b.start > 64 ||
          Math.abs(y.start - b.start - (x.start - a.start) * tempo) > 2.4 ||
          (n && (Math.max(pause(i + n), pause(j + n)) > 6 || Math.abs(pause(i + n) - pause(j + n)) > 4))
        )
          break
        if (!similar(x.text, y.text)) {
          if (
            mismatch ||
            (n === 1 && (j + 3 >= rows.length || rows[i + 3].text !== rows[j + 3].text)) ||
            !rows[j + n + 1] ||
            rows[i + n + 1].text !== rows[j + n + 1].text
          )
            break
          mismatch++
        } else if (!distinct.has(x.text)) {
          distinct.add(x.text)
          letters += x.text.length
        }
      }
      if (mismatch && !similar(rows[i + n - 1].text, rows[j + n - 1].text)) n--
      if (distinct.size < 2 || letters < 9) continue
      const first = { start: a.start, end: release(i + n - 1) }
      const second = { start: b.start, end: release(j + n - 1) }
      const span = Math.min(first.end - first.start, second.end - second.start)
      if (span < 6 || b.start - first.end < 2) continue
      // A short pair of lines heard only near the end often belongs
      // to a coda. Do not present it as the first occurrence.
      if (a.start > duration * 0.5 && gap < duration * 0.2 && span < 16) continue
      const key = a.text + '|' + rows[i + 1].text
      // A sung entrance after a repeated fast lead-in can be more
      // distinctive than the start of the entire repeated verse.
      const head =
        !i ||
        !similar(rows[i - 1].text, rows[j - 1].text) ||
        Math.abs(rows[j - 1].start - rows[i - 1].start - gap) > 2.4
      const rest = Math.min(pause(i), pause(j))
      const slower = i >= 5 && n >= 5 && pace(i, i + 4) > pace(Math.max(0, i - 8), i) * 1.5
      const boundary =
        i >= 4 && n >= 5 && a.start >= duration * 0.16 && a.start < duration * 0.45 && span >= 21
      const entrance = head ? 3 : boundary && ((slower && rest > 1) || rest > 2.5) ? 8 : 0
      // Reaching the safety cap in the middle of a sung phrase is not
      // a natural ending. Downweight that window relative to an intact one.
      const cut =
        n < j - i &&
        rows[j + n] &&
        rows[i + n].end - a.start > 64 &&
        pause(i + n) > 0 &&
        pause(i + n) < 2 &&
        similar(rows[i + n].text, rows[j + n].text)
      const intro = a.start < duration * 0.11
      const late = a.start > duration * 0.42
      const shortGap = gap < duration * 0.17
      const position = (intro ? -7 : late ? -8 : 0) + (shortGap ? -6 : 0)
      const score =
        entrance +
        position -
        (cut && pause(i) < 2.5 ? 6 : 0) +
        Math.min(7, distinct.size) * 3 +
        Math.min(40, span) / 3 +
        Math.min(120, letters) / 20 -
        mismatch
      const strong = span >= 8 && distinct.size >= 3 && letters >= 14
      const prev = found.get(key)
      const matched = prev?.ranges.find((r) => r.start === a.start)
      if (prev && matched) {
        if (
          !prev.ranges.some((r) => r.end > second.start && r.start < second.end) &&
          prev.ranges.length < 5
        ) {
          // If another take continues the same words past a variation,
          // restore the extent of the opening performance too.
          if (
            first.end > matched.end &&
            !prev.ranges.some((r) => r.start > matched.start && r.start < first.end)
          )
            matched.end = first.end
          prev.ranges.push(second)
          // A few lines echoed in the outro are weaker evidence than a
          // full third performance. Measure coverage on the first timeline
          // so a faster reprise can still match. Cap the bonus for short loops.
          const full = prev.ranges[0].end - prev.ranges[0].start
          // A later full-speed reprise can expose the boundary between
          // the refrain and a repeated post-chorus. Check for a real
          // change of text, not a fade-out or a faster performance.
          if (
            matched === prev.ranges[0] &&
            prev.ranges.length === 3 &&
            n >= 6 &&
            span >= 20 &&
            first.end - first.start < full * 0.7 &&
            tempo === 1 &&
            rows[j + n + 2] &&
            rows[i + n + 2] &&
            [0, 1, 2].every((k) => !similar(rows[i + n + k].text, rows[j + n + k].text))
          ) {
            const limit = first.end - first.start
            for (const r of prev.ranges.slice(0, 2)) {
              const edge = rows.find((l) => Math.abs(l.end - r.start - limit) < 1.5)
              if (edge && r.end - edge.end >= 12) r.end = edge.end
            }
          }
          prev.score +=
            first.end - first.start >= full * 0.65 || n >= 5 || rest > 1.5 ? Math.min(18, full) : 2
        }
      } else if (!prev || score > prev.score) found.set(key, { ranges: [first, second], score, strong })
    }
    // A hook may keep only its first and one internal line, with
    // different words in the answers. Three entrances with aligned
    // cadences are required, including a complete return after a verse.
    if (same.length === 2 && b.text.length >= 6 && j + 3 < rows.length) {
      const [i, k] = same
      const width = j - k
      const period = b.start - rows[k].start
      const take = rows.slice(i, i + width)
      if (
        width >= 4 &&
        width <= 10 &&
        k - i >= width &&
        period >= 18 &&
        period <= 48 &&
        rows[k].start - rows[i].start >= period * 1.6 &&
        j + width <= rows.length &&
        take.slice(1).some((l, m) => l.text.length >= 4 && l.text === rows[k + m + 1].text) &&
        take.every((l, m) =>
          [k, j].every(
            (start) =>
              Math.abs(rows[start + m].start - rows[start].start - (l.start - rows[i].start)) <= 1.5
          )
        ) &&
        release(i + width - 1) <= rows[k].start &&
        release(k + width - 1) <= b.start
      ) {
        found.set('cadence:' + b.text, {
          strong: true,
          score: 22,
          ranges: [i, k, j].map((x) => ({ start: rows[x].start, end: release(x + width - 1) }))
        })
      }
    }
    same.push(j)
    if (same.length > 6) same.shift()
  }
  const ranked = [...found.values()].sort((a, b) => b.score - a.score)
  preferFullPhrases(ranked, rows, duration, pause, byText)
  finishPhrases(ranked, rows, duration, pause, release)
  for (const c of ranked.slice(0, 24)) trimHeldEnd(c.ranges, rows)
  return { candidates: ranked.sort((a, b) => b.score - a.score).slice(0, 12), rows, duration }
}

// Some providers extend the last timed line through the instrumental
// break. Look for the same cadence in another take before shortening it.
function trimHeldEnd(ranges: Range[], rows: LyricRow[]) {
  for (const r of ranges) {
    const i = rows.findIndex((l) => l.start < r.end && l.sungUntil >= r.end - 0.01 && r.end - l.start > 9)
    if (
      i < 3 ||
      rows[i - 3].start < r.start ||
      !rows[i].timed ||
      (rows[i + 1] && rows[i + 1].start - r.end < 4)
    )
      continue
    const last = rows[i]
    for (const other of ranges) {
      if (other === r) continue
      const j = rows.findIndex((l) => l.start < other.end && Math.abs(l.sungUntil - other.end) < 0.05)
      if (j < 3 || rows[j - 3].start < other.start || !rows[j].timed) continue
      const elapsed = last.start - r.start
      if (
        Math.abs(rows[j].start - other.start - elapsed) > 1 ||
        ![1, 2].every((k) => similar(rows[i - k].text, rows[j - k].text))
      )
        continue
      const tail = other.end - rows[j].start
      if (tail >= 2 && tail <= 7 && r.end - last.start > tail + 5) {
        r.end = last.start + tail
        break
      }
      // Two equally spaced stanzas can both have padded releases.
      const beat = (last.start - rows[i - 3].start) / 3
      if (
        beat >= 4 &&
        r.end - last.start > beat * 1.45 &&
        tail >= beat &&
        tail < beat * 1.4 &&
        similar(last.text, rows[j].text) &&
        [1, 2, 3].every(
          (k) =>
            Math.abs(last.start - rows[i - k].start - k * beat) < 0.6 &&
            Math.abs(rows[j].start - rows[j - k].start - k * beat) < 0.6
        )
      ) {
        r.end = last.start + beat
        break
      }
    }
  }
}

function preferFullPhrases(
  ranked: Candidate[],
  rows: LyricRow[],
  duration: number,
  pause: (i: number) => number,
  byText: Map<string, number[]>
) {
  // Reprises often sing only the second half. Promote the complete
  // block if both endings and the intervening delay agree. A repeated
  // verse that changes pace or has a break before the hook stays separate.
  const positions = new Map(rows.map((r, i) => [r.start, i]))
  for (const chorus of ranked.slice(0, 12)) {
    const [first] = chorus.ranges
    if (!chorus.strong || chorus.ranges.length < 3) continue
    for (const longer of ranked.slice(0, 24)) {
      const [a, b] = longer.ranges
      if (
        !longer.strong ||
        a.start >= first.start ||
        a.start < duration * 0.14 ||
        first.start - a.start > 34 ||
        Math.abs(first.end - a.end) > 5 ||
        !chorus.ranges
          .slice(1)
          .some(
            (other) =>
              Math.abs(other.start - first.start - (b.start - a.start)) < 1.6 &&
              Math.abs(other.end - b.end) < 5
          )
      )
        continue
      const start = positions.get(a.start)!,
        sub = positions.get(first.start)!,
        next = positions.get(b.start)!
      const pickup =
        sub - start === 1 &&
        pause(start) > 1 &&
        pause(sub) < 1 &&
        ((byText.get(rows[start].text)?.length ?? 0) >= chorus.ranges.length || longer.ranges.length >= 3)
      const sameOpener = rows[start].text === rows[sub].text
      const phraseHead =
        start === 0 ||
        rows[start - 1].text !== rows[next - 1].text ||
        Math.abs(rows[next - 1].start - rows[start - 1].start - (b.start - a.start)) > 2.4
      const equalHalves =
        Math.abs(first.start - a.start - (a.end - first.start)) < 2 &&
        sub - start >= 5 &&
        [1, 2, 3, 4].every(
          (n) =>
            rows[sub + n] &&
            rows[sub + n].start < first.end &&
            Math.abs(rows[sub + n].start - first.start - (rows[start + n].start - a.start)) < 1.5
        )
      const fullBlock =
        phraseHead &&
        pause(sub) < 1 &&
        (longer.score + 3 >= chorus.score || equalHalves) &&
        sub - start >= 4
      if (pickup || sameOpener || fullBlock) {
        longer.score = Math.max(longer.score, chorus.score + 0.5)
        break
      }
    }
  }
}
function finishPhrases(
  ranked: Candidate[],
  rows: LyricRow[],
  duration: number,
  pause: (i: number) => number,
  release: (i: number) => number
) {
  // A changed final line or a different line break often precedes
  // a clear instrumental gap. Extend only within that same phrase.
  for (const c of ranked.slice(0, 24)) {
    if (!c.strong) continue
    for (const range of c.ranges) {
      const following = rows.findIndex((r) => r.start >= range.end)
      if (following < 1) continue
      const limit = Math.min(
        range.start + 66,
        range.end + 16,
        ...c.ranges.filter((r) => r.start > range.start).map((r) => r.start)
      )
      for (let k = following; k < Math.min(following + 3, rows.length); k++) {
        if (pause(k) > 2.4 || release(k) > limit) break
        if (
          (k + 1 < rows.length && pause(k + 1) >= 4) ||
          (rows[k].timed && k === rows.length - 1 && duration - release(k) > 4)
        ) {
          range.end = release(k)
          break
        }
      }
    }
  }
}
