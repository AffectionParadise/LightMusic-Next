import { expect, it } from 'vitest'
import { denseCreditEnd } from '../../src/core/lyricReading'
import { lyricRun, runWaypoint } from '../../src/renderer/src/features/lyrics/lyricRun'
import { glide, glideSpeed } from '../../src/renderer/src/features/lyrics/lyricScrollMotion'

function sequence(texts: string[], step = 0.16) {
  return texts.map((text, i) => ({ text, time: i * step, endTime: (i + 1) * step, words: [] }))
}

it('limits compact credit layout to densely timed introductory roles', () => {
  const labels = ['测试录音', '作词：甲', '作曲：乙', '编曲/混音：丙', '视觉统筹：丁']
  const lines = sequence([...labels, '第一句', '第二句'])
  expect(denseCreditEnd(lines)).toBe(labels.length)
  expect(denseCreditEnd(sequence(labels, 1))).toBe(0)
  expect(denseCreditEnd(sequence(['合：', ...labels]))).toBe(0)
  expect(denseCreditEnd(sequence(['甲：起', '乙：落', '丙：停', '丁：再来']))).toBe(0)
  expect(denseCreditEnd(sequence(['标题', '作词：甲', '作曲：乙', '演唱开始']))).toBe(0)
  expect(denseCreditEnd(lines.map(l => ({ ...l, agent: 'lead' })))).toBe(0)
})

it('continues the velocity of an interrupted glide and never reverses or overshoots', () => {
  for (const distance of [89, -72]) {
    const speed = glideSpeed(distance, 0, 320, 150)
    const next = glide(distance, speed, 240)
    expect(glideSpeed(distance, next.slope, 240, 0)).toBeCloseTo(speed)
    for (const v of [0, -speed, speed, speed * 50]) {
      const { slope } = glide(distance, v, 240)
      for (let t = 0; t <= 240; t++) expect(glideSpeed(distance, slope, 240, t) * distance).toBeGreaterThanOrEqual(0)
      expect(glideSpeed(distance, slope, 240, 240)).toBe(0)
    }
  }
})

it('prepares a run only for at least three short consecutive solo lines at playback speed', () => {
  const lines = sequence(['甲', '乙', '丙', '丁'], 0.4)
  expect(lyricRun(lines, 0, 820, 2)).toEqual({ gap: 200, following: 200 })
  expect(lyricRun(lines, 2, 820, 1)).toMatchObject({ following: 0 })
  expect(lyricRun(lines, 3, 820, 1)).toBeUndefined()
  expect(lyricRun(lines.slice(0, 2), 0, 820, 1)).toBeUndefined()
  expect(lyricRun(lines, 0, 365, 1)).toBeUndefined()
  expect(lyricRun(lines, 0, 820, 0.5)).toBeUndefined()
  expect(lyricRun(lines, 0, 0, 2)).toBeUndefined()
  const rest = { ...lines[0], kind: 'instrumental' as const }
  expect(lyricRun([rest, ...lines.slice(1)], 0, 820, 1)).toBe('intro')
  for (const change of [{ time: 0 }, { endTime: 1.1 }, { agent: 'b' }, { backing: [lines[0]] },
    { side: 'end' as const }, { singer: 'female' as const }]) {
    expect(lyricRun([lines[0], { ...lines[1], ...change }, lines[2]], 0, 820, 1)).toBeUndefined()
  }
})

it('bridges just one longer gap between fast neighbors without joining a normal verse', () => {
  const lines = sequence(['甲', '乙', '丙', '丁'])
  for (const row of lines.slice(2)) {
    row.time += 0.4
    row.endTime += 0.4
  }
  expect(lyricRun(lines, 1, 365, 1)).toMatchObject({ gap: 560 })
  expect(lyricRun(lines, 1, 300, 1)).toBeUndefined()
  expect(lyricRun(lines.slice(0, 3), 1, 365, 1)).toBeUndefined()
  expect(lyricRun(lines, 1, 820, 0.75)).toBeDefined()
})

it('prepares both text bands before a wrapped cue enters, including a low reading anchor', () => {
  const here = { top: 250, bottom: 299 }
  const next = { top: 327, bottom: 410 }
  const run = { gap: 205, following: 564 }
  const point = runWaypoint(run, 92, 275, 78, here, next)!
  expect(point.goal + 275).toBeGreaterThan(next.bottom)
  expect(point.goal).toBeLessThan(here.top)
  expect(point.passage?.duration).toBeGreaterThanOrEqual(run.gap)
  const intro = runWaypoint('intro', 92, 275, 78, here, next)!
  expect(intro.goal + 275).toBeGreaterThanOrEqual(next.bottom)
  expect(intro.passage).toBeUndefined()
  expect(runWaypoint(run, 92, 128, 78, here, next)).toBeUndefined()
  expect(runWaypoint(run, 0, 300, 78, here, next)).toBeUndefined()
})

it('reserves less time in a short viewport, and more distance in a longer beat', () => {
  const run = { gap: 160, following: 160 }
  const here = { top: 100, bottom: 149 }
  const next = { top: 177, bottom: 219 }
  const short = runWaypoint(run, 70, 128, 70, here, next)!
  const tall = runWaypoint(run, 70, 420, 55, here, next)!
  const slow = runWaypoint({ gap: 430, following: 160 }, 70, 420, 55, here, next)!
  expect(short.passage!.duration).toBeLessThan(tall.passage!.duration)
  expect(short.goal + 128).toBeGreaterThan(next.bottom)
  expect(short.goal).toBeLessThan(here.top)
  expect(slow.goal).toBeGreaterThan(tall.goal)
  expect(slow.passage!.speed).toBeLessThan(tall.passage!.speed)
})

it('crosses equal steps at constant velocity and bounds both slopes when retargeting', () => {
  for (const d of [70, -70]) {
    const speed = d / 160
    const line = glide(d, speed, 160, speed)
    expect(line.tail).toBeCloseTo(1)
    for (const t of [0, 1, 40, 90, 140, 159.99])
      expect(glideSpeed(d, line.slope, 160, t, line.tail)).toBeCloseTo(speed, 6)
    for (const initial of [-1, 0, 0.7, 1.5, 4]) {
      const { slope, tail } = glide(d, initial * speed, 160, 5 * speed)
      expect(slope + tail).toBeLessThanOrEqual(3)
      for (let t = 0; t < 160; t += 4) expect(glideSpeed(d, slope, 160, t, tail) * d).toBeGreaterThanOrEqual(0)
    }
  }
})
