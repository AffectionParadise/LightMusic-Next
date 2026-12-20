import type { Frame } from './chorus'
import type { LyricPlan, Range } from './chorusLyrics'
import type { SongSection } from '../shared/songSections'
type Frames = (Frame | undefined)[]
// A line timestamp can include a long instrumental break. Find the
// first real drop near the sung duration on another take. A missing
// frame is never evidence of a rest.
export function breakAfterLine(frames: Frames, onset: number, length: number) {
  const at = Math.round(onset * 2)
  const db = (k: number) => frames[k]?.energy ?? NaN
  for (let k = at + 4; k <= at + 12; k++) {
    if (Math.abs(k / 2 - onset - length) > 2) continue
    let before = 0
    for (let j = k - 4; j < k; j++) before += db(j) / 4
    if (before - db(k) > 5 && before - (db(k) + db(k + 1)) / 2 > 8 && db(k - 1) > before - 5) return k / 2
  }
}
// A number of word timings can describe the same passage. Resolve
// conflicts between the common text, repeated notes and a short tag.
export function cadence(
  frames: Frames,
  rows: LyricPlan['rows'],
  parts: SongSection[],
  anchors: SongSection[],
  timed: SongSection[],
  guess: Range
) {
  let { start, end } = guess
  const [a, b] = parts,
    [x, y] = anchors,
    [music] = timed
  if (!a.end || !b.end || !x?.end || !y?.end || !music?.end) return guess
  const near = (x: number, y: number) => Math.abs(x - y) < 0.035
  const line = (t: number) => rows.findIndex((l) => near(l.start, t))
  const left = line(a.start),
    right = line(b.start)
  const aligned = Math.abs(a.start - b.start - x.start + y.start) < 1
  if (
    left > 0 &&
    right > 0 &&
    aligned &&
    rows[left].timed &&
    rows[right].timed &&
    rows[left].text === rows[right].text
  ) {
    const p = rows[left - 1],
      q = rows[right - 1]
    // The words before the hook may vary. Both performances have
    // to sing the pickup with the same lag at the acoustic entrance.
    if (p.timed && q.timed && Math.abs(p.start - q.start - x.start + y.start) < 1) {
      if (
        a.start - start > 3 &&
        Math.abs(x.start - a.start) < 1 &&
        Math.abs(music.start - a.start) < 1 &&
        p.text === q.text &&
        p.sungUntil - p.start > 4
      )
        start = a.start
      if (
        a.start - music.start > 2 &&
        a.start - music.start < 5.5 &&
        Math.abs(p.start - music.start) < 1.25 &&
        parts.length >= 3 &&
        x.start < a.start - 1.5 &&
        y.start < b.start - 1.5 &&
        p.sungUntil - p.start > 2
      )
        start = music.start
    }
  }
  // A long word can be clipped to the duration of the shortest
  // reprise. Use the performed length when another take confirms it.
  const held = rows.find(
    (l) =>
      l.timed &&
      l.start < a.end! &&
      l.sungUntil > a.end! + 5 &&
      l.sungUntil - l.start > 9 &&
      Math.abs(l.sungUntil - music.end!) < 1
  )
  if (
    held &&
    parts.length >= 3 &&
    Math.abs(a.start - music.start) < 3 &&
    (rows[rows.indexOf(held) + 1]?.start ?? 0) > held.sungUntil + 10 &&
    rows.some((l) => l !== held && l.timed && l.text === held.text && l.sungUntil - l.start > 9)
  )
    end = music.end
  const tail = rows.findIndex((l) => near(l.end, a.end!) || near(l.sungUntil, a.end!))
  if (tail < 0) return { start, end }
  const t = rows[tail],
    next = rows[tail + 1]
  const matches = parts
    .slice(1)
    .map((p) =>
      rows.find((l) => l.text === t.text && p.end && (near(l.sungUntil, p.end) || near(l.end, p.end)))
    )
  if (!t.timed && t.sungUntil - t.start > 14 && Math.abs(t.start - x.end) < 3 && aligned) {
    const shorter = matches.find((l) => l && l.sungUntil - l.start >= 2 && l.sungUntil - l.start <= 6)
    if (shorter) end = breakAfterLine(frames, t.start, shorter.sungUntil - shorter.start) ?? end
  }
  if (!t.timed) return { start, end }
  // A held final syllable is quieter than the note before it. Check
  // independent word durations, including a reprise after the break.
  if (
    end < a.end - 1.5 &&
    t.sungUntil - t.start > 5 &&
    next &&
    next.start - a.end > 10 &&
    matches.length >= 2 &&
    matches.every((l) => l?.timed && l.sungUntil - l.start > 5)
  )
    end = a.end
  // A shared response following a short breath can be dropped when
  // the next verse changes immediately after it.
  if (
    next?.timed &&
    aligned &&
    matches[0]?.timed &&
    next.start - a.end > 0.45 &&
    next.start - a.end < 2 &&
    next.sungUntil - a.end < 5 &&
    t.sungUntil - t.start < 3 &&
    Math.abs(x.end - a.end) < 1.5 &&
    Math.abs(y.end - b.end) < 1.5 &&
    rows[tail + 2]?.start - next.sungUntil > 8
  ) {
    const later = rows[rows.indexOf(matches[0]) + 1]
    if (
      later?.timed &&
      later.text === next.text &&
      Math.abs(next.start - later.start - x.start + y.start) < 1
    )
      end = next.sungUntil
  }
  // Two takes repeat an extra short tag after the common cadence.
  // Keep the cutoff of the third only if it agrees with the release.
  const prior = rows[tail - 1]
  if (
    prior?.timed &&
    parts.length === 3 &&
    matches[0] &&
    !matches[1] &&
    t.sungUntil - t.start < 2 &&
    Math.abs(music.end - prior.sungUntil) < 1.5 &&
    rows.some((l) => l.timed && l.text === prior.text && near(l.sungUntil, parts[2].end!)) &&
    prior.sungUntil - prior.start > 2 &&
    end >= music.end
  ) {
    end = music.end
    if (Math.abs(music.start - start) <= 0.5 && Math.abs(music.start - a.start) < 1) start = music.start
  }
  return { start, end }
}
