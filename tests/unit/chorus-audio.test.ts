import { expect, it } from 'vitest'
import { ChorusAudio, estimatedChorus, lyricRepeats, type Frame } from '../../src/core/chorus'
import type { LyricPlan } from '../../src/core/chorusLyrics'

function performancePair(seed = 765) {
  let state = seed
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const frames: Frame[] = Array.from({ length: 480 }, () => ({
    shape: Float32Array.from({ length: 36 }, () => 0.5 + next()),
    energy: 62 + next()
  }))
  for (let k = 0; k < 60; k++) {
    const first = frames[130 + k]
    first.energy = 76
    frames[320 + k] = {
      shape: first.shape.map((x, i) => x + 0.42 * Math.sin(i)),
      energy: 73
    }
  }
  return frames
}
it('recovers both boundaries across a change of instrumentation and a short fill', () => {
  const frames = performancePair()
  frames.splice(350, 6, ...frames.slice(10, 16))
  const sections = ChorusAudio.scan(frames).sections
  expect(sections.map((r) => [r.start, r.end])).toEqual([
    [65, 95],
    [160, 190]
  ])
  expect(sections.every((r) => r.estimate === 'audio')).toBe(true)
})
it('does not create evidence from a silent file, missing frames or an unrelated loud verse', () => {
  const frames: (Frame | undefined)[] = performancePair()
  expect(ChorusAudio.scan(Array(120).fill(undefined)).sections).toEqual([])
  frames.splice(320, 60, ...performancePair(143).slice(320, 380))
  expect(ChorusAudio.scan(frames).sections).toEqual([])
  const broken: (Frame | undefined)[] = performancePair()
  for (let i = 320; i < 380; i += 10) broken[i] = undefined
  expect(ChorusAudio.scan(broken).sections).toEqual([])
})
it('ignores a short accompaniment cycle across a changed arrangement', () => {
  const frames = performancePair()
  for (const start of [130, 320]) for (let k = 8; k < 60; k++) frames[start + k] = frames[start + (k % 8)]
  expect(ChorusAudio.scan(frames).sections).toEqual([])
})
function timed(start: number, last: number, cadence = 5) {
  return Array.from({ length: 6 }, (_, i) => ({
    text: '穿过清晨的街道' + i,
    time: start + cadence * i,
    endTime: start + cadence * i + (i === 5 ? last : cadence - 0.25),
    words: []
  }))
}
it('shortens an overlong release only when another take supplies the same cadence', () => {
  const song = (a: number, b: number) => lyricRepeats([...timed(50, a), ...timed(145, b)], 220)
  expect(estimatedChorus(song(13, 4)).map((p) => p.end)).toEqual([79, 174])
  expect(estimatedChorus(song(11, 6)).map((p) => p.end)).toEqual([80, 176])
  expect(estimatedChorus(song(12, 12)).map((p) => p.end)).toEqual([87, 182])
})
it('uses the audio pair to align the first repeated words across different line breaks', () => {
  const lines = timed(65, 4).concat(timed(160, 4))
  lines[8].text = '不一样的回答'
  lines[10].text = '另一段不同的回答'
  const audio = new ChorusAudio(ChorusAudio.scan(performancePair()))
  const plan: LyricPlan = { ...lyricRepeats(lines, 240), candidates: [] }
  expect(estimatedChorus(plan, audio).map((s) => [s.start, s.end, s.estimate])).toEqual([
    [65, 94, 'combined'],
    [160, 189, 'combined']
  ])
  const late = {
    strong: true,
    score: 24,
    ranges: [
      { start: 160, end: 189 },
      { start: 195, end: 224 }
    ]
  }
  expect(estimatedChorus({ ...plan, candidates: [late] }, audio).map((s) => s.start)).toEqual([
    65, 160, 195
  ])
})
it('does not replace four complete takes with a pickup from two verses', () => {
  const lines = timed(65, 4).concat(timed(160, 4))
  const ranges = [75, 110, 170, 205].map((start) => ({ start, end: start + 19 }))
  const plan = { ...lyricRepeats(lines, 240), candidates: [{ strong: true, score: 57, ranges }] }
  const audio = new ChorusAudio(ChorusAudio.scan(performancePair()))
  expect(estimatedChorus(plan, audio).map((s) => s.start)).toEqual(ranges.map((s) => s.start))
})
