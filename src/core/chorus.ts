import { alignVoices, vocalEdges } from './chorusAlignment'
import { refineTimes } from './chorusTiming'
import { recurringAudio } from './chorusAudio'
import type { SongSection } from '../shared/songSections'
import type { Range, Candidate, LyricPlan } from './chorusLyrics'
export { lyricRepeats } from './chorusLyrics'

function marked(ranges: Range[], estimate: SongSection['estimate']): SongSection[] {
  return ranges.map(({ start, end }) => ({ kind: 'chorus', start, end, estimate }))
}

// Average the spectrum already emitted by the playback clock into two frames
// per media second. No PCM, lyrics or recording fingerprints are persisted.
const edges = [1, 3, 5, 7, 9, 12, 16, 21, 27, 35, 46, 60, 80, 105, 138, 181, 238]
export type Frame = { shape: Float32Array; energy: number; fine?: Float32Array }
function distance(a: Frame, b: Frame) {
  let diff = 0
  for (let i = 0; i < a.shape.length; i++) diff += (a.shape[i] - b.shape[i]) ** 2
  return diff
}
export type ChorusScan = { frames: (Frame | undefined)[]; sections: SongSection[]; anchors?: SongSection[] }
export class ChorusAudio {
  private scanned?: SongSection[]
  private timed?: SongSection[]
  constructor(scan?: ChorusScan) {
    if (scan) {
      this.frames = scan.frames
      this.scanned = scan.anchors ?? scan.sections
      if (scan.anchors) this.timed = scan.sections
    }
  }
  static scan(frames: (Frame | undefined)[]): ChorusScan {
    const audio = new ChorusAudio()
    audio.frames = frames
    const ranges = recurringAudio(
      frames,
      (i) => audio.loop(i),
      (a, b, len) => audio.similarity(a, b, len)
    )
    const anchors = marked(ranges, 'audio')
    return { frames, anchors, sections: refineTimes(frames, anchors) }
  }
  private frames: (Frame | undefined)[] = []
  private slot = -1
  private at = -1
  private sums = new Float32Array(edges.length - 1)
  private count = 0
  private repeat?: { a: number; b: number; length: number }
  sample(time: number, bins: number[]) {
    if (!Number.isFinite(time) || time < 0 || time > 900 || bins.length < 238) return false
    if (time >= this.at && time - this.at < 0.11) return false
    this.at = time
    const slot = Math.floor(time * 2)
    const change = slot !== this.slot
    if (change) {
      if (this.count > 0) {
        const shape = this.sums.slice()
        let energy = 0
        for (let i = 0; i < shape.length; i++) {
          shape[i] /= this.count
          energy += shape[i]
        }
        energy /= shape.length
        if (energy > 4) {
          for (let i = 0; i < shape.length; i++) shape[i] /= energy
          this.frames[this.slot] = { shape, energy }
        }
      }
      this.slot = slot
      this.sums.fill(0)
      this.count = 0
    }
    for (let i = 0; i < this.sums.length; i++) {
      let level = 0
      for (let j = edges[i]; j < edges[i + 1]; j++) {
        const v = bins[j]
        if (!Number.isFinite(v) || v < 0 || v > 255) {
          this.count = 0
          this.sums.fill(0)
          return false
        }
        level = Math.max(level, v)
      }
      this.sums[i] += level
    }
    this.count++
    return change && slot % 2 === 0
  }
  // An accompaniment that repeats every bar will also match itself
  // at short delays. Do not accept it as a pair of independent refrains.
  private loop(start: number) {
    for (let lag = 1; lag <= 12; lag++) {
      if (this.similarity(start, start + lag, 24 - lag) > 0.85) return true
    }
    return false
  }
  // Compare the changing spectral contour to a time-shifted version of
  // itself. Stationary tones, silence and gaps from seeking provide no evidence.
  private similarity(a: number, b: number, length: number) {
    let error = 0,
      variation = 0
    for (let i = 0; i < length; i++) {
      const x = this.frames[a + i],
        y = this.frames[b + i]
      if (!x || !y) return 0
      error += distance(x, y)
      if (i >= 2) variation += distance(x, this.frames[a + i - 2]!) + distance(y, this.frames[b + i - 2]!)
    }
    return variation < length * 0.12 ? 0 : Math.max(0, 1 - (2 * error) / variation)
  }
  // A long repeated verse can outscore a shorter hook. Prefer an
  // independent lyric match when *both* entrances and the intervening
  // delay agree with the strongest recurring audio passage.
  entrance(candidates: Candidate[]) {
    if (!this.scanned?.length) return
    const [a, b] = this.scanned
    if (!b) return
    const leader = candidates.find((c) => c.strong)
    // The loudest recurrence may be only a suffix. A third take
    // of that suffix does not invalidate the first two full takes.
    if (
      leader &&
      leader.ranges.length === 2 &&
      leader.ranges[0].start + 6 < a.start &&
      a.start < leader.ranges[0].end &&
      Math.abs(leader.ranges[0].end - a.end!) < 3 &&
      Math.abs(leader.ranges[1].start - leader.ranges[0].start - (b.start - a.start)) < 1.5 &&
      candidates.some(
        (c) =>
          c.ranges.length >= 3 && c.ranges[0].start > a.start && c.ranges[0].end === leader.ranges[0].end
      ) &&
      !this.support(leader.ranges)
    )
      return leader
    if (
      leader &&
      leader.ranges.length >= 3 &&
      this.support(leader.ranges) &&
      a.start > leader.ranges[0].start + 4 &&
      a.start < leader.ranges[0].end &&
      b.start > leader.ranges[1].start + 4 &&
      b.start < leader.ranges[1].end &&
      Math.abs(b.start - a.start - (leader.ranges[1].start - leader.ranges[0].start)) <= 2
    )
      return leader
    return candidates.find(
      (c) =>
        (c.strong ||
          (c.ranges.length === 2 &&
            Math.abs(c.ranges[0].end - a.end!) < 2 &&
            Math.abs(c.ranges[1].end - b.end!) < 2)) &&
        !(
          candidates[0].ranges.length >= 3 &&
          c.ranges.length < 3 &&
          c.ranges[0].start < candidates[0].ranges[0].start
        ) &&
        Math.abs(c.ranges[0].start - a.start) <= 4.5 &&
        Math.abs(c.ranges[1].start - b.start) <= 4.5 &&
        Math.abs(b.start - a.start - (c.ranges[1].start - c.ranges[0].start)) <= 2 &&
        this.support(c.ranges)
    )
  }
  // Only refine boundaries once the whole track is available. For
  // playback-clock data absence of a match may just mean a seek.
  refine({ rows, candidates, duration }: LyricPlan, leader: Candidate) {
    if (!this.scanned) return
    const [a, b] = leader.ranges
    const [x, y] = this.scanned
    // With a rewritten opener the last two takes can be the only
    // literal text match. Verify equal spacing, line rhythm and an
    // independent timed release before accepting the first take.
    const z = this.scanned[2]
    if (
      x?.end &&
      y?.end &&
      z?.end &&
      this.scanned.length === 3 &&
      leader.ranges.length === 2 &&
      Math.abs(y.start - a.start) < 2 &&
      Math.abs(z.start - b.start) < 2 &&
      Math.abs(y.start - x.start - z.start + y.start) < 1 &&
      x.end - x.start >= 20
    ) {
      const head = (t: number) => rows.filter((l) => l.timed && l.start >= t - 2 && l.start < t + 10)
      const first = head(x.start),
        second = head(y.start)
      const tail = rows.find((l) => l.timed && Math.abs(l.sungUntil - x.end!) < 1)
      if (
        tail &&
        first.length >= 4 &&
        first.length === second.length &&
        first.every((l, i) => Math.abs(l.start - second[i].start + y.start - x.start) < 0.65) &&
        Math.abs(first[0].start - x.start) < 2 &&
        tail.sungUntil < a.start - 5
      )
        return [{ start: first[0].start, end: tail.sungUntil }, ...leader.ranges]
    }
    // A short repeated tag can sit at the end of a longer build.
    // Confirm that the isolated take actually contains a sung lead
    // and ends at a timed phrase, before the instrumental break.
    if (x?.end && !y && leader.ranges.length === 3 && x.start > duration * 0.55) {
      const last = leader.ranges[2]
      const lead = rows.filter((l) => l.timed && l.start >= x.start - 1 && l.start < last.start)
      const tail = rows.find((l) => l.timed && Math.abs(l.sungUntil - x.end!) < 1)
      if (
        lead.length >= 4 &&
        Math.abs(lead[0].start - x.start) < 1 &&
        tail &&
        tail.start >= last.start &&
        Math.abs(last.end - x.end) < 4
      )
        return [{ start: lead[0].start, end: tail.sungUntil }]
    }
    // Trust an entire pair with matching entrances and releases before
    // searching inside it for weaker local transitions.
    if (x && y && leader.ranges.length === 2 && a.end - a.start > 44 && x.start > a.start + 12) {
      const exact = candidates.find(
        (c) =>
          c.strong &&
          Math.abs(c.ranges[0].start - x.start) <= 1 &&
          Math.abs(c.ranges[1].start - y.start) <= 1 &&
          Math.abs(c.ranges[0].end - x.end!) <= 2 &&
          // The last line can be held longer in the reprise.
          Math.abs(c.ranges[1].end - y.end!) <= 6
      )
      if (exact && exact !== leader && this.support(exact.ranges)) return exact.ranges
    }
    if (a.start > duration * 0.42 && x && y) {
      // A short cluster late in the song can outscore an earlier refrain.
      // Trust the earlier words when the long-range audio delay agrees.
      const prior = candidates.find(
        ({ strong, ranges: [p, q] }) =>
          strong &&
          p.start >= x.start &&
          p.start < x.end! &&
          p.start < a.start &&
          q.start >= y.start &&
          q.start < y.end! &&
          Math.abs(q.start - p.start - (y.start - x.start)) < 1.5 &&
          this.support([p, q])
      )
      if (prior)
        return prior.ranges.map((r, i) => {
          const end = this.scanned?.[i]?.end
          if (!end || end <= r.end || end - r.end > 18) return r
          const voice = rows.find(
            (l, k) =>
              l.end >= end - 2 && (l.end <= end + 2 || (l.end <= end + 4 && rows[k + 1]?.start - l.end > 3))
          )
          return voice &&
            voice.end > r.end &&
            (!prior.ranges[i + 1] || voice.end <= prior.ranges[i + 1].start)
            ? { ...r, end: voice.end }
            : r
        })
    }
    if (leader.ranges.length > 2) return
    const lag = b.start - a.start
    const confidence = (t: number) => {
      const k = Math.round(t * 2)
      let score = 0
      for (let shift = -3; shift <= 3; shift++)
        score = Math.max(score, this.similarity(k, k + Math.round(lag * 2) + shift, 24))
      return score
    }
    // A loud match in the *middle* of a repeated verse does not
    // establish its entrance. Look for a common breath and sustained
    // increase in level at a lyric boundary in both performances.
    if (a.end - a.start > 44 && x && x.start > a.start + 12) {
      for (const c of candidates) {
        const [p, q] = c.ranges
        if (
          !c.strong ||
          p.start < a.start + 6 ||
          p.start > x.start ||
          p.end < x.start ||
          Math.abs(q.start - p.start - lag) > 1.5 ||
          p.end - p.start < 20
        )
          continue
        const i = rows.findIndex((r) => r.start === p.start),
          j = rows.findIndex((r) => r.start === q.start)
        if (
          i > 0 &&
          j > 0 &&
          p.start - rows[i - 1].sungUntil > 1.8 &&
          q.start - rows[j - 1].sungUntil > 1.8 &&
          this.lift(Math.round(p.start * 2)) > 1.5 &&
          this.lift(Math.round(q.start * 2)) > 1.5 &&
          confidence(p.start) > 0.35
        )
          return c.ranges
      }
    }
    const startScore = confidence(a.start)
    if (startScore > 0.12) return
    // A new melody may start before the first verbatim repeated words.
    // Move back only across consistently timed phrases with a shared rest.
    const first = rows.findIndex((l) => l.start === a.start),
      second = rows.findIndex((l) => l.start === b.start)
    for (let i = first - 1; i > 0 && i >= first - 5; i--) {
      const p = rows[i]
      if (a.start - p.start > 16) break
      if (p.start <= duration * 0.15 || p.start - rows[i - 1].sungUntil <= 1.25) continue
      // Different line breaks are common. Pair the pauses by elapsed
      // time, independently of the number of lines in each take.
      for (let j = second - 1; j > first && j >= second - 6; j--) {
        const q = rows[j]
        if (
          Math.abs(q.start - p.start - lag) < 1.2 &&
          q.start >= a.end &&
          q.start - rows[j - 1].sungUntil > 1.25 &&
          confidence(p.start) > 0.3
        )
          return [
            { ...a, start: p.start },
            { ...b, start: q.start }
          ]
      }
    }
    // For a long repeated verse followed by a hook, require a transition
    // from dissimilar to sustained similar sound in both performances.
    if (a.end - a.start < 40) return
    for (const c of candidates) {
      const [p, q] = c.ranges
      if (
        !c.strong ||
        p.start < a.start + 8 ||
        p.start > a.end - 20 ||
        Math.abs(q.start - p.start - lag) > 1.5 ||
        Math.abs(p.end - a.end) > 3
      )
        continue
      if (
        confidence(p.start - 6) < 0.1 &&
        confidence(p.start) > 0.18 &&
        confidence(p.start + 8) > 0.18 &&
        confidence(p.start + 12) > 0.18
      )
        return c.ranges
    }
  }
  boundaries(plan: LyricPlan, chosen: Range[]) {
    if (!this.scanned?.length) return
    const fall = (t: number) => {
      const k = Math.round(t * 2)
      let delta = 0
      for (let i = 0; i < 8; i++) {
        const before = this.frames[k + i - 8],
          after = this.frames[k + i]
        if (!before || !after) return 0
        delta += before.energy - after.energy
      }
      return delta / 8
    }
    return vocalEdges(plan, chosen, this.scanned, fall, (a, b) =>
      this.similarity(Math.round(a * 2), Math.round(b * 2), 12)
    )
  }
  align(plan: LyricPlan, chosen?: Range[]) {
    if (!this.scanned?.length) return
    return alignVoices(plan, this.scanned, chosen)
  }
  support([a, b]: Range[]) {
    const length = Math.floor(Math.min(a.end - a.start, b.end - b.start, 20) * 2) - 2
    const start = Math.round(a.start * 2) + 1
    for (const shift of [0, -1, 1, -2, 2]) {
      if (this.similarity(start, Math.round(b.start * 2) + 1 + shift, length) > 0.4) return true
    }
    return false
  }
  private lift(start: number) {
    let before = 0,
      after = 0
    for (let i = -6; i < 12; i++) {
      const f = this.frames[start + i]
      if (!f) return 0
      if (i < 0) before += f.energy
      else after += f.energy
    }
    // A sustained rise six seconds ahead must not pull the entrance into
    // the preceding verse. Require an onset in this very half-second too.
    return Math.min(after / 12, this.frames[start]!.energy) - before / 6
  }
  private continuing(start: number, length: number) {
    // Compare the trailing second against the pre-chorus baseline. Confirm
    // extension over several notes so a single changed note is not an ending.
    let base = 0
    for (let i = 1; i <= 6; i++) base += this.frames[start - i]!.energy
    const last = this.frames[start + length + 1]
    return last && last.energy > base / 6 + 3
  }
  timeVocals(parts: SongSection[], rows: LyricPlan['rows']) {
    return this.timed && rows.length
      ? refineTimes(this.frames, parts, rows, this.scanned, this.timed)
      : parts
  }
  structuralParts() {
    return this.scanned
  }
  detect() {
    if (this.scanned) return this.timed ?? this.scanned
    // Require two separated twelve-second phrases with a clear entrance,
    // not just the loudest stretch or a beat that loops throughout the song.
    const b = this.slot - 24
    if (!this.repeat && b >= 38 && this.lift(b) > 5) {
      for (let a = 6; a <= b - 32; a++) {
        if (this.lift(a) > 5 && this.similarity(a, b, 24) > 0.75 && !this.loop(a) && !this.loop(b)) {
          this.repeat = { a, b, length: 24 }
          break
        }
      }
    }
    const r = this.repeat
    if (!r) return []
    while (
      r.b + r.length + 2 <= this.slot &&
      r.length < 88 &&
      r.a + r.length + 6 < r.b &&
      this.continuing(r.a, r.length) &&
      this.continuing(r.b, r.length) &&
      this.similarity(r.a + r.length - 10, r.b + r.length - 10, 12) > 0.56
    )
      r.length += 2
    return marked(
      [r.a, r.b].map((n) => ({ start: n / 2, end: (n + r.length) / 2 })),
      'audio'
    )
  }
}
export function estimatedChorus(plan: LyricPlan | Candidate[] = [], audio?: ChorusAudio): SongSection[] {
  const candidates = Array.isArray(plan) ? plan : plan.candidates
  const leader = candidates.find((c) => c.strong)
  const refined = audio && leader && !Array.isArray(plan) && audio.refine(plan, leader)
  const finish = (ranges: Range[], estimate: SongSection['estimate']) => {
    const checked = audio && !Array.isArray(plan) && audio.boundaries(plan, ranges)
    const parts = checked ? marked(checked, 'combined') : marked(ranges, estimate)
    return audio && !Array.isArray(plan) ? audio.timeVocals(parts, plan.rows) : parts
  }
  if (refined) return finish(refined, 'combined')

  const matches =
    audio?.entrance(candidates) ||
    (audio &&
      candidates.find(
        (c) =>
          (!leader || c.score >= leader.score - 4) &&
          (c.strong ||
            ((!leader || c.ranges[0].end > leader.ranges[0].start || !audio.support(leader.ranges)) &&
              c.ranges[1].start - c.ranges[0].start >= 16)) &&
          audio.support(c.ranges)
      ))
  const aligned = audio && !Array.isArray(plan) && audio.align(plan, matches?.ranges ?? leader?.ranges)
  if (aligned) return finish(aligned, 'combined')
  if (matches) return finish(matches.ranges, 'combined')
  if (leader) return finish(leader.ranges, 'lyrics')
  const heard = audio?.detect() ?? []
  if (!Array.isArray(plan) && heard.length && plan.rows.length >= 10) {
    // In a sufficiently populated lyric timeline, a repeated riff alone
    // in an instrumental gap is not evidence of a sung refrain.
    const rows = plan.rows
    const complete = rows.at(-1)!.start - rows[0].start > plan.duration * 0.45
    if (complete) {
      const sung = (part: SongSection) =>
        rows.some((l) => l.text.length >= 3 && l.start < part.end! - 1 && l.end > part.start + 1)
      const anchors = audio?.structuralParts() ?? heard
      if (
        (plan.duration > 180 && anchors[0].end! - anchors[0].start < 16) ||
        !anchors.slice(0, 2).every(sung)
      )
        return []
      // An instrumental reprise cannot invalidate the two sung takes.
      return heard.filter((_, i) => sung(anchors[i]))
    }
  }
  return heard
}
