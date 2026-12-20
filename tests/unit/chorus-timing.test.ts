import { expect, it } from 'vitest'
import { ChorusAudio, estimatedChorus, type Frame } from '../../src/core/chorus'
import { vocalEdges } from '../../src/core/chorusAlignment'
import { refineTimes, localGrid, weightsFor } from '../../src/core/chorusTiming'
import { checkReturns } from '../../src/core/chorusReturns'
import type { Evidence } from '../../src/core/chorusEdges'

function takes(starts = [20, 80]) {
  return starts.map((start) => ({
    kind: 'chorus' as const,
    estimate: 'audio' as const,
    start,
    end: start + 30
  }))
}
function recording(parts = takes(), delay = 2) {
  return Array.from({ length: 280 }, (_, i) => {
    const active = parts.some((p) => i >= p.start * 2 + delay && i < p.end * 2 + delay)
    return {
      shape: Float32Array.from(
        { length: 36 },
        (_, k) => (active && k > 22 ? 1.8 : 1) + 0.2 * Math.sin(k + i)
      ),
      energy: 60 + (active ? 6 : 0)
    }
  })
}

it('refines a delayed attack and release independently without moving the structural pair', () => {
  const frames = recording(),
    anchors = takes()
  const sections = refineTimes(frames, anchors)
  for (const [i, p] of sections.entries()) {
    expect(p.start).toBeGreaterThan(anchors[i].start)
    expect(p.start).toBeLessThanOrEqual(anchors[i].start + 1.5)
    expect(p.end).toBe(anchors[i].end + 1)
  }
  const audio = new ChorusAudio({ frames, sections, anchors })
  expect(estimatedChorus([], audio)).toEqual(sections)
  expect(estimatedChorus([], audio)).toEqual(sections)
  expect(anchors).toEqual(takes())
})

it('abstains on a missing observation, a single performance, flat frames and cuts into silence', () => {
  const parts = takes()
  const frames: (Frame | undefined)[] = recording()
  frames[165] = frames[216] = undefined
  expect(refineTimes(frames, parts)).toEqual(parts)
  expect(refineTimes(recording(), [parts[0]])).toEqual([parts[0]])
  expect(refineTimes(Array(280).fill(frames[0]), parts)).toEqual(parts)
  const abrupt = recording(parts, 0)
  for (const f of abrupt) if (f.energy > 60) f.energy = 75
  expect(refineTimes(abrupt, parts)).toEqual(parts)
})

it('keeps adjacent refrains separate and admits no late shift across a shared boundary', () => {
  const parts = takes([20, 50, 80])
  const result = refineTimes(recording(parts), parts)
  expect(result[0].end).toBe(50)
  expect(result[1]).toEqual(parts[1])
  expect(result[2].start).toBe(80)
})

it('normalizes large logits and reverses the direction at the release', () => {
  const frames = recording()
  for (const release of [false, true]) {
    const grid = localGrid(frames, takes(), release)!
    expect(grid).toHaveLength(31)
    expect(grid[1].time - grid[0].time).toBe(release ? -0.5 : 0.5)
    const weights = weightsFor(
      grid,
      grid[0].features.map(() => 1e4)
    )
    expect(weights.reduce((x, y) => x + y, 0)).toBeCloseTo(1)
  }
})

it('follows a slow first release through a sustained reprise but stops at a new verse', () => {
  const parts = takes(),
    frames = recording()
  for (const f of frames) f.energy = 70
  for (const [i, e] of [69, 70, 68, 66, 65, 63, 63, 61, 61, 59, 60, 61, 64].entries())
    frames[100 + i].energy = e
  expect(refineTimes(frames, parts)[0].end).toBe(54.5)
  const verse = { text: '下一句', start: 51, end: 55, timed: true, sungUntil: 55 }
  expect(refineTimes(frames, parts, [verse])[0].end).toBeLessThanOrEqual(51.5)
  frames[228].energy = 45
  expect(refineTimes(frames, parts)[0].end).toBeLessThanOrEqual(51.5)
})

it('cuts a repeated coda only when every take has its own timed release', () => {
  const heard = takes([20, 60, 100])
  const chosen = heard.map((r) => ({ ...r, end: r.end + 5 }))
  const rows = heard.flatMap(({ start, end }) =>
    [0, 10, 20, 31].map((t, i) => ({
      start: start + t,
      end: i === 3 ? end + 5 : start + t + 10,
      sungUntil: i === 3 ? end + 5 : start + t + 10,
      timed: true,
      text: '乐句' + i
    }))
  )
  const check = () =>
    vocalEdges(
      { rows, candidates: [], duration: 160 },
      chosen,
      heard,
      () => 3,
      () => 0
    )
  expect(check()?.map((r) => r.end)).toEqual([50, 90, 130])
  rows.at(-2)!.timed = false
  expect(check()?.[0].end).not.toBe(50)
})

it('realigns two halves only if the longer lag matches both the lead and the release', () => {
  const s: Evidence = {
    frames: 460,
    gap: 130,
    entry: new Float64Array(460),
    exit: new Float64Array(460),
    moving: [],
    motion: () => 0.7,
    timbre: () => 0.6,
    level: () => 64,
    weightedLevel: () => 0
  }
  const pair = { start: 68, end: 154, gap: 130 }
  for (let i = 40; i < 162; i++) s.moving[i] = s.moving[i + 158] = Float32Array.of(1)
  for (let i = 100; i < 154; i++) s.moving[i + 300] = Float32Array.of(1)
  s.entry[40] = s.entry[198] = 1
  s.exit[162] = s.exit[320] = 1
  expect(checkReturns(pair, s)).toEqual({ start: 40, end: 162, gap: 158 })
  s.exit[320] = 0
  expect(checkReturns(pair, s).start).not.toBe(40)
})

it('preserves a reworded pickup only with a sung line in the same slot and paired lifts', () => {
  const heard = takes([40, 100])
  const chosen = [40, 100, 160].map((t) => ({ start: t + 8, end: t + 30 }))
  const rows = [40, 100, 160].flatMap((t) =>
    [0, 8, 14, 20, 25].map((offset, i) => ({
      start: t + offset,
      end: t + offset + (i ? 5 : 8),
      sungUntil: t + offset + (i ? 5 : 8),
      timed: true,
      text: t === 160 && i === 0 ? '换词的首句' : '重复' + i
    }))
  )
  const pick = (rise: number) =>
    vocalEdges(
      { duration: 190, rows, candidates: [] },
      chosen,
      heard,
      (t) => (t === 40 || t === 100 ? -rise : 2),
      () => 0
    )
  expect(pick(4)?.map((r) => r.start)).toEqual([40, 100, 160])
  expect(pick(1)?.[0].start).not.toBe(40)
  rows[10].timed = false
  expect(pick(4)?.[0].start).not.toBe(40)
})
it('keeps the last sung release separate from the following verse', () => {
  const heard = takes([50, 110, 150])
  const chosen = heard.map((r, i) =>
    i === 2 ? { start: r.start + 4, end: r.end + 22 } : { start: r.start, end: r.end }
  )
  const rows = heard.flatMap(({ start }) =>
    [0, 6, 12, 18, 24].map((v, i) => ({
      start: start + v,
      end: start + v + 6,
      sungUntil: start + v + 6,
      timed: true,
      text: '副歌' + i
    }))
  )
  const pick = () =>
    vocalEdges(
      { duration: 210, rows, candidates: [] },
      chosen,
      heard,
      () => 0,
      () => 0
    )
  expect(pick()?.[2]).toEqual({ start: 150, end: 180 })
  rows[14].text = '另一个尾句'
  expect(pick()?.[2]?.end).not.toBe(180)
})
it('recovers a dense opening performance without absorbing a shorter intermediate refrain', () => {
  const heard = takes([12, 132]).map((p) => ({ ...p, end: p.start + 48 }))
  const chosen = [
    { start: 14, end: 43 },
    { start: 73, end: 94 },
    { start: 134, end: 163 }
  ]
  const rows = Array.from({ length: 16 }, (_, i) => ({
    start: 14 + i * 2,
    end: 16 + i * 2,
    sungUntil: 16 + i * 2,
    timed: false,
    text: '回答' + i
  }))
  const pick = () =>
    vocalEdges(
      { duration: 232, rows, candidates: [] },
      chosen,
      heard,
      () => 4,
      () => 0
    )
  expect(pick()).toEqual([{ start: 12, end: 60 }, chosen[1], { start: 132, end: 180 }])
  chosen[1].start = 54
  expect(pick()?.[0].end).not.toBe(60)
})
it('does not trade a pickup and its tail for the louder beats inside both troughs', () => {
  const parts = takes([14, 76]).map((p) => ({ ...p, end: p.start + 42 }))
  const frames = recording(parts)
  for (let i = 0; i < frames.length; i++) frames[i].energy = 72
  frames[28].energy = 60
  frames[111].energy = 62
  expect(refineTimes(frames, parts)[0]).toEqual(parts[0])
  frames[31].shape = Float32Array.of(1)
  expect(localGrid(frames, parts, false)).toBeUndefined()
})
