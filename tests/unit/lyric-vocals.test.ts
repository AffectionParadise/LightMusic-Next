import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { decodeLyrics } from '../../src/services/lyrics/localLyrics'
import { paintWords, paintedProgress } from '../../src/core/lyricLayout'
import { lineEnd, parseLyric, withInterludes, wordProgress, type Line } from '../../src/core/lyrics'
import { vocalTimeline } from '../../src/core/vocals'
import {
  wordMotion,
  wordFocus,
  rowSpring,
  handoffSpring,
  rowDelay,
  rowDuration,
  sustainedGlyph,
  sustainedSweep,
  sungLift
} from '../../src/core/motion'

async function decode(raw?: string) {
  const data = await decodeLyrics(
    raw ? Buffer.from(raw) : await readFile('tests/fixtures/vocal-parts.ttml'),
    'ttml'
  )
  return withInterludes(parseLyric(data.lyric, data.translation, data.roman, data.voices))
}
const at = (lines: Line[]) => {
  const track = vocalTimeline(lines)
  return (time: number) => track.frame(track.position(time))
}
it('retains timed background lyrics, annotations and stable singer alignment', async () => {
  const lines = await decode()
  const lead = lines.find((l) => l.id === 'ridge')!
  expect(lead).toMatchObject({
    text: '风掠过山海',
    side: 'start',
    agent: 'A',
    sub: 'Wind over peaks and sea',
    time: 9,
    endTime: 12.1
  })
  expect(lead.backing).toMatchObject([
    { text: '回声', id: 'echo', time: 10.6, endTime: 11.8, agent: 'B', side: 'end', sub: 'Echo' }
  ])
  expect(lines.find((l) => l.id === 'night')?.side).toBe('end')
  expect(lines.filter((l) => l.kind).map((l) => [l.time, l.endTime])).toEqual([
    [0, 4],
    [14.9, 19.5]
  ])
})
it('resolves held notes and exact open interval ends in either seek direction', async () => {
  const lines = await decode(),
    frame = at(lines)
  for (const [t, ids] of [
    [10.7, ['ridge', 'echo']],
    [11.8, ['ridge']],
    [12, ['ridge', 'night']],
    [12.1, ['night']],
    [10.7, ['ridge', 'echo']]
  ] as const) {
    const f = frame(t)
    expect([...f.active].map((l) => l.id)).toEqual(ids)
    expect(lines[f.anchor].id).toBe(ids[0])
  }
  expect([...frame(16).active][0].kind).toBe('instrumental')
  expect(frame(50).active.size).toBe(0)
})
it('retains an early background pickup and a late tail without a false instrumental', async () => {
  const lines = await decode(
    '<tt><body><div><p begin="1s" end="11s"><span ttm:role="x-bg"><span begin="1s" end="11s">echo</span></span><span begin="4s" end="5s">lead</span></p><p begin="12s" end="13s">stop</p></div></body></tt>'
  )
  const frame = at(lines)
  expect(lines).toHaveLength(2)
  expect([...frame(2).active].map((l) => l.text)).toEqual(['echo'])
  expect([...frame(4).active].map((l) => l.text)).toEqual(['echo', 'lead'])
  expect([...frame(10).active].map((l) => l.text)).toEqual(['echo'])
  expect(frame(11).active.size).toBe(0)
})
it('preserves separate x-bg paragraphs, including pickups and agents without a solo', async () => {
  const raw =
    '<tt><body><p ttm:agent="B" ttm:role="x-bg" begin="0s" end="1s">echo</p><p ttm:agent="A" begin="1s" end="4s">lead</p><p begin="2s" end="3s"><span ttm:role="x-bg" ttm:agent="B">hum</span></p></body></tt>'
  const data = await decodeLyrics(Buffer.from(raw), 'ttml')
  expect(data.rawTtml).toBe(raw)
  const lines = await decode(raw)
  expect(lines[0].backing).toMatchObject([
    { text: 'echo', side: 'end' },
    { text: 'hum', side: 'end' }
  ])
  expect([...at(lines)(2).active].map((x) => x.text)).toEqual(['lead', 'hum'])
})
it('keeps simultaneous starts, keyed translations and literal ellipses separate', async () => {
  const lines = await decode(
    '<tt><head><translations><text for="b">second</text></translations></head><body><div><p xml:id="a" ttm:agent="one" begin="0s" end="5s">···</p><p xml:id="b" ttm:agent="two" begin="0s" end="2s">other</p></div></body></tt>'
  )
  expect(lines[0].kind).toBeUndefined()
  expect(lines[0].sub).toBeUndefined()
  expect(lines[1].sub).toBe('second')
  expect(at(lines)(1).leads).toEqual([0, 1])
  expect(at(lines)(3).leads).toEqual([0])
})
it('uses annotation clocks without appending translated syllables to the lead', async () => {
  const lines = await decode(
    '<tt><head><transliterations><text for="v"><span begin="1.1s" end="1.7s">hi</span><span begin="1.7s" end="2s">ka</span></text></transliterations></head><body><p xml:id="v" begin="1s" end="2s">光<span ttm:role="x-translation"><span begin="1s" dur="0.4s">Light</span></span></p></body></tt>'
  )
  expect(lines[0]).toMatchObject({
    text: '光',
    words: [],
    roman: 'hika',
    romanWords: [
      { text: 'hi', startTime: 1.1, endTime: 1.7 },
      { text: 'ka', startTime: 1.7, endTime: 2 }
    ],
    sub: 'Light',
    subWords: [{ text: 'Light', startTime: 1, endTime: 1.4 }]
  })
})
it('agrees with brute force for many overlapping tracks including arbitrary seeks', () => {
  const lines = Array.from({ length: 1000 }, (_, i) => ({
    time: i / 7,
    endTime: (i + (i % 13) + 1) / 7,
    words: [],
    text: String(i)
  }))
  const frame = at(lines)
  for (let i = 0; i < 125; i++) {
    const t = ((i * 427) % 1103) / 7
    expect([...frame(t).active]).toEqual(lines.filter((l) => l.time <= t && t < l.endTime))
  }
})
it('reproduces the guide frame at 10.700s on both independent clocks', async () => {
  const lines = await decode(),
    [lead, bg] = [...at(lines)(10.7).active]
  const percentages = (l: Line) => l.words.map((_, i) => Math.round(wordProgress(l.words, i, 10.7) * 100))
  expect(percentages(lead)).toEqual([100, 100, 100, 50, 0])
  expect(percentages(bg)).toEqual([25, 0])
  const mm = lead.words.map((w) =>
    wordMotion((10.7 - w.startTime) * 1000, (w.endTime - w.startTime) * 1000, true)
  )
  expect(mm[3].glow).toBe(1)
  const focus = mm.map((m, i) => wordFocus(m, mm[i - 1], mm[i + 1]))
  expect(focus.map((v) => +v.offset.toFixed(5))).toEqual([0, 0, -0.01768, -0.11051, -0.02652])
  expect(focus.map((v) => +(v.blur * 33.6).toFixed(4))).toEqual([0, 0, 0.6048, 0, 1.0416])
})
it('joins cursive syllables while keeping timing, gaps and whitespace boundaries', () => {
  const words = paintWords(
    [
      { text: 'مرح', startTime: 1, endTime: 2 },
      { text: 'با', startTime: 3, endTime: 5 },
      { text: ' أهلاً', startTime: 6, endTime: 7 }
    ],
    100,
    (t) => t.length
  )
  expect(words.map((w) => w.text)).toEqual(['مرحبا', ' أهلاً'])
  expect(paintedProgress(words, 0, 1.5)).toBeCloseTo(0.3)
  expect(paintedProgress(words, 0, 2.5)).toBeCloseTo(0.6)
  expect(paintedProgress(words, 0, 4)).toBeCloseTo(0.8)
})
it('paints a single continuous frontier across wrapped fragments, including on a seek', () => {
  const words = paintWords(
    [{ text: '云星海', startTime: 0, endTime: 1 }],
    2,
    (t) => t.length + Number(t.includes('星'))
  )
  expect(words.map((w) => w.text)).toEqual(['云', '星', '海'])
  for (const t of [1, 0.5, 0, 0.2, 0.6, 0.9]) {
    const progress = words.map((_, i) => paintedProgress(words, i, t))
    expect(progress.filter((x) => x > 0 && x < 1).length).toBeLessThanOrEqual(1)
    expect((progress[0] + progress[1] * 2 + progress[2]) / 4).toBeCloseTo(t)
  }
})
it('keeps untimed endings with the next distinct timestamp for simultaneous singers', () => {
  const lines = [
    { text: 'A', time: 1, words: [] },
    { text: 'B', time: 1, words: [] },
    { text: 'C', time: 3, words: [] }
  ]
  expect(at(lines)(1).leads).toEqual([0, 1])
  expect(lineEnd(lines, 0, 4, 0)).toBe(3)
  expect(at(lines)(3).leads).toEqual([2])
})
it('follows the observed normal and handoff trajectories independent of the display rate', () => {
  const normal = [
    [13, 1, 0.9984],
    [79, 0.9539, 0.9934],
    [146, 0.7007, 0.8995],
    [213, 0.4112, 0.6096],
    [279, 0.2056, 0.3427],
    [346, 0.0905, 0.1697],
    [413, 0.0345, 0.0708],
    [479, 0.0099, 0.0247],
    [546, 0.0016, 0.0049],
    [613, 0, 0],
    [679, 0.0016, -0.0016]
  ]
  const overlap = [
    [8, 0.9946],
    [75, 0.8123],
    [141, 0.5523],
    [208, 0.3405],
    [275, 0.1903],
    [341, 0.0965],
    [416, 0.0429],
    [483, 0.0188],
    [550, 0.0054],
    [616, 0.0027],
    [683, 0]
  ]
  function sample(values: number[], at: number) {
    const index = Math.max(0, (at / rowDuration) * (values.length - 1))
    const left = Math.floor(index)
    return values[left] + (values[left + 1] - values[left]) * (index - left)
  }
  for (const rank of [1, 2]) {
    const delta = normal.map((point) =>
      Math.abs(sample(rowSpring, point[0] - rowDelay(rank)) - point[rank])
    )
    expect(Math.max(...delta)).toBeLessThan(0.035)
    expect(delta.reduce((a, b) => a + b) / delta.length).toBeLessThan(0.012)
  }
  for (const [ms, v] of overlap) expect(Math.abs(sample(handoffSpring, ms) - v)).toBeLessThan(0.01)
})
it('keeps one advancing frontier and lets the letters crest in sequence then settle', () => {
  const steps = Array.from({ length: 101 }, (_, n) => n / 100)
  const sweep = steps.map(sustainedSweep)
  expect(sweep[0]).toBe(0)
  expect(sweep[100]).toBe(1)
  expect(sweep.slice(1).every((n, i) => n > sweep[i])).toBe(true)
  const peaks = Array.from({ length: 5 }, (_, i) => {
    const heights = steps.map((t) => sustainedGlyph(t, i, 5).offset)
    return heights.indexOf(Math.min(...heights))
  })
  expect(peaks).toEqual([60, 67, 74, 81, 88])
  expect(sustainedGlyph(1, 4, 5, 400)).toEqual({ offset: -0.066, scale: 1, glow: 0 })
  expect(sungLift(1, 0.5, true)).toBeCloseTo(-0.068)
  expect(sungLift(1, 0.5, false)).toBe(0)
})
it('matches the spring samples and short, medium and sustained peak lifts', () => {
  expect(rowSpring).toHaveLength(109)
  expect(rowSpring[0]).toBe(1)
  expect(rowSpring[108]).toBe(0)
  expect(Math.min(...rowSpring)).toBeCloseTo(-0.00296533, 6)
  expect(rowSpring.indexOf(Math.min(...rowSpring))).toBe(76)
  for (const [duration, px] of [
    [100, 1.68],
    [250, 1.74],
    [500, 2.63],
    [1200, 4.47]
  ]) {
    const offsets = Array.from(
      { length: duration + 350 },
      (_, ms) => -wordMotion(ms, duration, true).offset * 33.6
    )
    expect(Math.max(...offsets)).toBeCloseTo(px, 2)
  }
})
