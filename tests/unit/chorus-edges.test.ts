import { expect, it } from 'vitest'
import { refineAudioEdges } from '../../src/core/chorusEdges'
import { checkReturns, laterRefrain } from '../../src/core/chorusReturns'
import { alignVoices, vocalEdges } from '../../src/core/chorusAlignment'
import { lyricRepeats } from '../../src/core/chorus'

function evidence(): Parameters<typeof refineAudioEdges>[2] {
  return {
    frames: 480,
    weightedLevel: () => 0,
    gap: 160,
    moving: [],
    entry: new Float64Array(480),
    exit: new Float64Array(480),
    motion: () => 0.6,
    timbre: () => 0.6,
    level: () => 60
  }
}
it('moves past a recurring lead only at a joint downbeat', () => {
  const s = evidence()
  s.entry[96] = s.entry[256] = 1.2
  s.level = (i) => (i === 96 ? 67 : 60)
  expect(refineAudioEdges(48, 144, s).start).toBe(48)
  s.level = (i) => (i === 96 || i === 256 ? 67 : 60)
  expect(refineAudioEdges(48, 144, s)).toEqual({ start: 96, end: 144 })
})
it('does not trim the first half at a breath followed by weaker repetition', () => {
  const s = evidence()
  s.entry[96] = 1
  s.timbre = () => 0
  s.level = (i) => (i === 96 || i === 256 ? 65 : 60)
  s.motion = (i) => (i >= 96 ? 0.5 : 0.8)
  expect(refineAudioEdges(66, 138, s).start).toBe(66)
  s.motion = () => 0.6
  expect(refineAudioEdges(66, 138, s).start).toBe(96)
})
it('uses a third entrance that omits the lead, but prefers a complete third performance over a shifted echo', () => {
  const s = evidence()
  const phrase = Array.from({ length: 72 }, (_, i) =>
    Float32Array.from({ length: 72 }, (_, band) => +(band === i))
  )
  s.entry[60] = s.entry[220] = 0.4
  s.entry[84] = s.entry[244] = 0.3
  for (const slot of [60, 220]) for (const [k, v] of phrase.entries()) s.moving[slot + k] = v
  expect(refineAudioEdges(60, 132, s).start).toBe(60)
  for (let k = 24; k < 72; k++) s.moving[300 + k] = phrase[k]
  expect(refineAudioEdges(60, 132, s).start).toBe(84)
  for (const [k, v] of phrase.entries()) s.moving[400 + k] = v
  expect(refineAudioEdges(60, 132, s).start).toBe(60)
})
it('keeps an internal pause unless a second onset and different spectra confirm the interlude', () => {
  const s = evidence()
  s.exit[116] = s.exit[276] = 0.55
  s.entry[124] = 0.8
  s.timbre = (i) => (i < 116 ? 0.65 : 0.1)
  expect(refineAudioEdges(70, 158, s).end).toBe(158)
  s.entry[284] = 0.8
  expect(refineAudioEdges(70, 158, s).end).toBe(124)
  s.timbre = () => 0.7
  s.level = (i) => (i === 116 ? 54 : 60)
  expect(refineAudioEdges(70, 158, s).end).toBe(158)
  s.level = (i) => (i === 116 || i === 276 ? 54 : 60)
  expect(refineAudioEdges(70, 158, s).end).toBe(124)
})
it('uses a full third melody despite a softer middle, and excludes a lead missing from that melody', () => {
  const e = evidence()
  const phrase = Array.from({ length: 72 }, (_, i) =>
    Float32Array.from({ length: 72 }, (_, j) => Number(i === j))
  )
  for (const start of [60, 220]) {
    e.entry[start] = 0.6
    for (const [i, frame] of phrase.entries()) e.moving[start + i] = frame
  }
  e.entry[84] = 0.2
  e.entry[244] = -0.3
  for (let i = 24; i < 72; i++) e.moving[310 + i] = phrase[i]
  expect(refineAudioEdges(60, 132, e).start).toBe(84)
  for (const [i, frame] of phrase.entries()) e.moving[400 + i] = frame.map((x) => x * 0.47)
  expect(refineAudioEdges(60, 132, e).start).toBe(60)
})

it('uses a common earlier downbeat for a short final reprise only with support from both takes', () => {
  const e = evidence()
  for (let i = 0; i < 90; i++) {
    e.moving[40 + i] = e.moving[200 + i] = Float32Array.of(1)
    if (i >= 45) e.moving[360 + i] = Float32Array.of(1)
  }
  e.entry[58] = e.entry[218] = 1.4
  const pair = { start: 40, end: 130, gap: 160 }
  e.level = (i) => (i === 58 || i === 218 ? 70 : 60)
  expect(checkReturns(pair, e).start).toBe(58)
  e.level = (i) => (i === 58 ? 70 : 60)
  expect(checkReturns(pair, e).start).toBe(85)
})

const starts = [40, 120]
const heard = starts.map((start) => ({ kind: 'chorus' as const, start, end: start + 27 }))
function lines(start: number) {
  return Array.from({ length: 6 }, (_, i) => ({ text: '远处的山谷' + i, time: start + i * 4, words: [] }))
}
it('uses the other take to release a final line before the instrumental, not the last-row fallback', () => {
  const selected = starts.map((start) => ({ start, end: start + 28 }))
  const words = starts.flatMap(lines)
  expect(alignVoices(lyricRepeats(words, 210), heard, selected)).toBeUndefined()
  const plan = lyricRepeats([...words, { text: '另一段歌声', time: 144.5, words: [] }], 210)
  expect(alignVoices(plan, heard, selected)?.[0]).toEqual({ start: 40, end: 64.5 })
})
it('excludes the repeated intro after both word-timed releases', () => {
  const intro = (time: number) => ({ time, text: '星光落在山坡', endTime: time + 2, words: [] })
  const plan = lyricRepeats(
    [
      intro(2),
      ...starts.flatMap((start) => [
        ...lines(start).map((line, i) => ({ ...line, endTime: line.time + (i === 5 ? 6.75 : 3.5) })),
        intro(start + 27),
        intro(start + 31)
      ])
    ],
    200
  )
  const selected = starts.map((start) => ({ start, end: start + 33 }))
  expect(alignVoices(plan, heard, selected)?.map((r) => r.end)).toEqual([66.75, 146.75])
})
it('does not extend an untimed tag repeated across a break beyond the audio release', () => {
  const plan = lyricRepeats(
    starts.flatMap((start) => [
      ...lines(start).slice(0, 5),
      ...[20, 31, 42].map((t) => ({ text: '唱啊唱啊唱', time: start + t, words: [] }))
    ]),
    210
  )
  const selected = starts.map((start) => ({ start, end: start + 39 }))
  expect(alignVoices(plan, heard, selected)?.map((r) => r.end)).toEqual([67, 147])
})

it('requires the pickup line before the third refrain as well as the two matching verses', () => {
  const full = starts.map((start) => ({ start, end: start + 27 }))
  const chosen = [...full.map((r) => ({ ...r, start: r.start + 8 })), { start: 200, end: 219 }]
  const verse = (time: number) => [
    { text: '离开之前最后一次回望', time, endTime: time + 7.8, words: [] },
    ...lines(time + 8).slice(0, 5)
  ]
  const plan = lyricRepeats([...verse(40), ...verse(120), ...lines(200).slice(0, 5)], 240)
  plan.candidates = [{ strong: true, score: 30, ranges: full }]
  expect(alignVoices(plan, heard, chosen)).toBeUndefined()
  const repeated = lyricRepeats([...verse(40), ...verse(120), ...verse(192)], 240)
  repeated.candidates = plan.candidates
  expect(alignVoices(repeated, heard, chosen)?.map((r) => r.start)).toEqual([40, 120, 200])
})

it('prefers a later standalone pair to a repeated verse only with two distinct releases', () => {
  const s = evidence()
  s.gap = 90
  const verse = { start: 32, end: 96, gap: s.gap }
  for (const d of [0, s.gap]) {
    s.entry[218 + d] = 1.2
    s.exit[252 + d] = 0.5
  }
  s.level = (k) => (k >= 218 ? 68 : 60)
  expect(checkReturns(verse, s)).toEqual({ start: 218, end: 252, gap: 90 })
  s.exit[342] = 0
  expect(checkReturns(verse, s)).toEqual(verse)
  s.exit[342] = 0.5
  s.level = () => 60
  expect(checkReturns(verse, s)).toEqual(verse)
})
it('can complete a short take at a different delay, but not from the ending alone', () => {
  const s = evidence()
  const pair = { start: 60, end: 92, gap: 160 }
  s.motion = (i) => (i >= 92 ? 0 : 0.7)
  s.exit[118] = 0.6
  for (let k = 60; k < 118; k++) {
    const note = Float32Array.from({ length: 58 }, (_, j) => +(j === k - 60))
    s.moving[k] = note
    if (k >= 92) s.moving[k + 108] = note
  }
  expect(checkReturns(pair, s)).toEqual(pair)
  for (let k = 60; k < 92; k++) s.moving[k + 108] = s.moving[k]
  expect(checkReturns(pair, s)).toEqual({ start: 60, end: 118, gap: 108 })
})
it('keeps a changed last answer until the two performances fall together', () => {
  const s = evidence()
  s.motion = (i) => (i < 134 ? 0.62 : 0)
  s.level = (i) => (i === 146 ? 57 : 60)
  s.exit[306] = 0.62
  expect(refineAudioEdges(70, 134, s).end).toBe(134)
  s.level = (i) => (i === 146 || i === 306 ? 57 : 60)
  expect(refineAudioEdges(70, 134, s).end).toBe(146)
})
it('stops at a joint new entrance only if the earlier match breaks', () => {
  const s = evidence()
  s.entry[125] = s.entry[285] = 0.95
  s.level = (i) => (i === 125 || i === 285 ? 66 : 60)
  expect(refineAudioEdges(65, 138, s).end).toBe(138)
  s.motion = (i) => (i >= 125 ? 0.12 : 0.7)
  expect(refineAudioEdges(65, 138, s).end).toBe(125)
})
it('restores the timed first line of both detached refrains, even when one word changes', () => {
  const parts = [90, 127].map((start) => ({ start, end: start + 17, kind: 'chorus' as const }))
  const plan = lyricRepeats(
    [90, 127].flatMap((start, i) => [
      { time: start, text: '今晚的歌声' + i, words: [], endTime: start + 2.5 },
      ...lines(start + 2.5).slice(0, 4)
    ]),
    165
  )
  plan.candidates = [
    {
      ranges: [36, 73, 92.5, 129.5].map((start) => ({ start, end: start + 14.5 })),
      strong: true,
      score: 60
    }
  ]
  const choices = plan.candidates[0].ranges.slice(2)
  const check = () =>
    vocalEdges(
      plan,
      choices,
      parts,
      () => 0,
      () => 0
    )
  expect(check()?.map((r) => r.start)).toEqual([90, 127])
  plan.rows[5].timed = false
  expect(check()).toBeUndefined()
})
it('uses the recorded release inside an untimed row only if there is an audible drop', () => {
  const plan = lyricRepeats(starts.flatMap(lines), 190)
  const selected = starts.map((start) => ({ start, end: start + 24 }))
  const check = (db: number) =>
    vocalEdges(
      plan,
      selected,
      heard,
      () => db,
      () => 0
    )
  expect(check(0)).toBeUndefined()
  const longer = starts.map((start) => ({ start, end: start + 25 }))
  expect(
    vocalEdges(
      plan,
      longer,
      heard,
      () => 6,
      () => 0
    )?.[0].end
  ).toBe(67)
  expect(
    vocalEdges(
      plan,
      longer,
      heard,
      () => 0,
      () => 0
    )
  ).toBeUndefined()
})

it('finds a detached final performance after a bridge, rejecting a shared riff or missing audio', () => {
  const s = evidence()
  const pair = { start: 60, end: 112, gap: 170 }
  const note = (k: number) => Float32Array.from({ length: 52 }, (_, i) => +(i === k))
  for (let j = 0; j < 52; j++) {
    s.moving[60 + j] = s.moving[230 + j] = note(j)
    if (j < 36) s.moving[327 + j] = note(j)
  }
  expect(laterRefrain(pair, s, () => true)).toBeUndefined()
  for (let j = 36; j < 52; j++) s.moving[327 + j] = note(j)
  expect(laterRefrain(pair, s, () => true)).toEqual({ start: 327, end: 379 })
  expect(laterRefrain(pair, s, (k) => k < 310)).toBeUndefined()
})
it('trims a long common lead only when the third take supports the suffix independently', () => {
  const s = evidence()
  const pair = { start: 45, end: 137, gap: 150 }
  for (let j = 0; j < 92; j++) {
    const note = Float32Array.from({ length: 92 }, (_, i) => +(i === j))
    s.moving[45 + j] = s.moving[195 + j] = note
    if (j >= 40) s.moving[338 + j] = note
  }
  expect(checkReturns(pair, s)).toEqual({ ...pair, start: 85 })
  for (let j = 0; j < 40; j++) s.moving[338 + j] = s.moving[45 + j]
  expect(checkReturns(pair, s)).toEqual(pair)
})
it('continues through the last line while both voices match and stops before the break', () => {
  const s = evidence()
  s.motion = (k, len) => Math.max(0, Math.min(1, (164 - k) / len)) * 0.74
  s.exit[164] = s.exit[324] = 0.6
  expect(refineAudioEdges(70, 126, s).end).toBe(164)
  s.exit[126] = s.exit[286] = 0.55
  expect(refineAudioEdges(70, 126, s).end).toBe(126)
})
it('does not cut the final word-timed line at its own onset during a fade', () => {
  const starts = [40, 130]
  const plan = lyricRepeats(
    starts.flatMap((start) =>
      Array.from({ length: 6 }, (_, i) => ({
        text: '副歌尾句' + i,
        time: start + i * 5,
        endTime: start + (i + 1) * 5,
        words: []
      }))
    ),
    200
  )
  const heard = starts.map((start) => ({ kind: 'chorus' as const, start, end: start + 25.5 }))
  const selected = starts.map((start) => ({ start, end: start + 31 }))
  expect(
    vocalEdges(
      plan,
      selected,
      heard,
      () => 6,
      () => 0.65
    )
  ).toBeUndefined()
})
it('resolves verse versus refrain using both acoustic transitions and sung rows', () => {
  const intro = [
    { start: 16, end: 45 },
    { start: 104, end: 133 }
  ]
  const heard = [60, 150].map((start) => ({ kind: 'chorus' as const, start, end: start + 24 }))
  const plan = lyricRepeats(
    [16, 60, 104, 150].flatMap((start) =>
      Array.from({ length: 5 }, (_, i) => ({
        text: '唱段第' + i + '句',
        time: start + 4 * i,
        words: [],
        endTime: start + 4 * i + 3
      }))
    ),
    220
  )
  const run = (strength: number) =>
    vocalEdges(
      plan,
      intro,
      heard,
      (t) => ([60, 150].includes(t) ? -strength : strength),
      () => 0.55
    )
  expect(run(0)).toBeUndefined()
  expect(run(4)).toEqual([
    { start: 60, end: 84 },
    { start: 150, end: 174 }
  ])
  plan.rows = plan.rows.filter((l) => l.start < 150)
  expect(run(4)).toBeUndefined()
})
it('keeps the verified opening of a long chorus when only the last two lines repeat later', () => {
  const plan = lyricRepeats(
    [60, 145].flatMap((start) =>
      Array.from({ length: 8 }, (_, i) => ({
        text: '对应唱句' + i,
        time: start + i * 4,
        words: [],
        endTime: start + i * 4 + 4
      }))
    ),
    230
  )
  const heard = [60, 145].map((start) => ({ kind: 'chorus' as const, start, end: start + 32 }))
  const chosen = [
    { start: 80, end: 92 },
    { start: 165, end: 177 },
    { start: 198, end: 210 }
  ]
  const result = vocalEdges(
    plan,
    chosen,
    heard,
    (t) => ([60, 145].includes(t) ? -3 : 3),
    () => 0.62
  )
  expect(result?.map((r) => r.start)).toEqual([60, 145, 198])
})

it('uses complete takes after a short intro quotation only when all three entrances agree', () => {
  const repeated = [22, 75, 151, 205]
  const plan = lyricRepeats(
    repeated.flatMap((start) =>
      Array.from({ length: 4 }, (_, i) => ({
        time: start + 4 * i,
        endTime: start + 4 * i + 4,
        text: '整段副歌第' + i + '行',
        words: []
      }))
    ),
    250
  )
  const quotes = repeated.map((start) => ({ start, end: start + 20 }))
  const heard = repeated
    .slice(1)
    .map((start) => ({ start: start - 2, end: start + 17, kind: 'chorus' as const }))
  const resolve = () =>
    vocalEdges(
      plan,
      quotes,
      heard,
      () => 0,
      () => 0
    )
  expect(resolve()?.map((r) => [r.start, r.end])).toEqual([
    [75, 91],
    [151, 167],
    [205, 221]
  ])
  plan.rows.at(-4)!.text = '另一段'
  expect(resolve()).toBeUndefined()
})

it('checks an opening quotation at the paired interval even when the entire verse repeats later', () => {
  const s = evidence()
  const phrase = Array.from({ length: 72 }, (_, i) =>
    Float32Array.from({ length: 72 }, (_, k) => +(k === i))
  )
  for (const t of [140, 300, 400]) for (const [k, v] of phrase.entries()) s.moving[t + k] = v
  s.entry[140] = s.entry[300] = 0.4
  s.entry[164] = s.entry[324] = 0.4
  expect(refineAudioEdges(140, 212, s).start).toBe(140)
  for (let j = 24; j < 72; j++) s.moving[j - 20] = phrase[j]
  expect(refineAudioEdges(140, 212, s).start).toBe(164)
  s.entry[324] = 0
  expect(refineAudioEdges(140, 212, s).start).toBe(140)
})
it('rejects an early replacement pair when only its first half matches', () => {
  const s = evidence()
  const pair = { start: 150, end: 190, gap: 160 }
  s.entry[150] = s.entry[30] = s.entry[260] = 1
  s.exit[120] = s.exit[350] = 1
  s.level = (k, n) =>
    n === 1
      ? [26, 122, 352].includes(k)
        ? 51
        : 60
      : (k >= 30 && k < 120) || (k >= 260 && k < 350)
        ? 71
        : 60
  for (let i = 30; i < 120; i++) s.moving[i] = s.moving[i + 230] = Float32Array.of(1)
  expect(checkReturns(pair, s)).toEqual({ start: 26, end: 123, gap: 230 })
  for (let i = 96; i < 120; i++) s.moving[i + 230] = Float32Array.of(0)
  expect(checkReturns(pair, s).start).not.toBe(26)
})
it('extends a repeated opening through different sung answers only if both remain continuous', () => {
  const heard = [60, 150].map((start) => ({ kind: 'chorus' as const, start, end: start + 35 }))
  const chosen = heard.map((r) => ({ ...r, end: r.end - 18 }))
  const rows = heard.flatMap(({ start }) =>
    [0, 6, 12, 17, 23, 29].map((k, i) => ({
      start: start + k,
      end: start + k + 6,
      sungUntil: start + k + 6,
      timed: true,
      text: '唱段' + (i < 3 ? i : start + k)
    }))
  )
  const pick = () =>
    vocalEdges(
      { rows, candidates: [], duration: 235 },
      chosen,
      heard,
      (t) => (t === 95 ? 4 : 0),
      () => 0
    )
  expect(pick()?.map((p) => p.end)).toEqual([95, 185])
  rows[9].sungUntil = 168
  expect(pick()?.[0].end).not.toBe(95)
})
