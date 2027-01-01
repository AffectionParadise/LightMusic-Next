import { expect, it, vi } from 'vitest'
import { lyricLocator } from '../../src/renderer/src/features/lyrics/lyricLocator'
import { denseCreditCount, denseCreditEnd } from '../../src/core/lyricReading'
import { blendBeats, lyricRun, passageDuration, runWaypoint } from '../../src/renderer/src/features/lyrics/lyricRun'
import { glide, glideSpeed } from '../../src/renderer/src/features/lyrics/lyricScrollMotion'

it('retargets a seek from the visible position and cancels stale frames', () => {
  let now = 0
  let seq = 0
  const pending = new Map<number, FrameRequestCallback>()
  const next = (step: number) => {
    now += step
    for (const [id, callback] of [...pending]) {
      pending.delete(id)
      callback(now)
    }
  }
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    pending.set(++seq, cb)
    return seq
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id))
  try {
    const list = { scrollHeight: 6500, clientHeight: 500, scrollTop: 100, isConnected: true }
    const locate = lyricLocator()
    // 对唱刚进入视口时先移到能同时容纳两位主唱的边界，保留到锚点的剩余过渡。
    list.scrollTop = 430
    locate.move(list, 400, 820, { top: 415, bottom: 880 })
    expect(list.scrollTop).toBe(415)
    next(450)
    expect(list.scrollTop).toBe(400)
    list.scrollTop = 340
    locate.move(list, 400, 820, { top: 415, bottom: 880 })
    expect(list.scrollTop).toBe(380)
    next(450)
    expect(list.scrollTop).toBe(400)
    list.scrollTop = 100
    locate.move(list, 9000, 820, { top: 6000, bottom: 6460 })
    expect(list.scrollTop).toBe(100)
    next(220)
    expect(list.scrollTop).toBe(3050)
    locate.move(list, 6000, 820)
    next(220)
    expect(list.scrollTop).toBe(6000)
    expect(locate.active()).toBe(false)
    locate.move(list, 0, 820)
    next(140)
    const before = list.scrollTop
    locate.move(list, 5800, 820)
    expect(list.scrollTop).toBe(before)
    expect(pending.size).toBe(1)
    next(70)
    expect(list.scrollTop).toBeGreaterThan(before)
    locate.stop()
    const stopped = list.scrollTop
    next(500)
    expect(list.scrollTop).toBe(stopped)
    locate.move(list, -30, 0)
    expect(list.scrollTop).toBe(0)
    locate.move(list, 700, 200)
    list.isConnected = false
    next(160)
    expect(pending.size).toBe(0)
    expect(list.scrollTop).toBe(0)
  } finally {
    vi.unstubAllGlobals()
    clock.mockRestore()
  }
})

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

it('keeps both ends of a bridged beat and eases into a run from a normal solo line', () => {
  const lines = sequence(['甲', '乙', '丙', '丁', '戊'])
  for (const [i, line] of lines.entries()) {
    const delta = (i ? 1.84 : 0) + (i >= 3 ? 0.4 : 0)
    line.time += delta
    line.endTime += delta
  }
  const runs = lines.map((_, i) => lyricRun(lines, i, 365, 1))
  expect(runs).toEqual(['approach', { gap: 160, following: 560 }, { gap: 560, following: 160 },
    { gap: 160, following: 0 }, undefined])
  const here = { top: 300, bottom: 348 }
  const next = { top: 370, bottom: 418 }
  const before = runWaypoint('approach', 70, 520, 100, here, next)!
  expect(before.goal).toBeGreaterThan(100)
  expect(before.goal).toBeLessThan(135)
  expect(before.passage).toBeUndefined()
  expect(lyricRun([{ ...lines[0], endTime: 2.2 }, ...lines.slice(1)], 0, 365, 1)).toBeUndefined()
})

it('leaves room to brake before a tall final cue returns to the normal top anchor', () => {
  const last = { gap: 160, following: 0 }
  const here = { top: 467, bottom: 525 }
  const next = { top: 550, bottom: 650 }
  const landing = 422
  const step = runWaypoint(last, 100, 600, 380, here, next, landing)!
  expect(step.goal).toBeGreaterThan(380)
  expect(step.goal).toBeLessThan(landing)
  expect(step.passage!.speed * last.gap / 2).toBeLessThanOrEqual(landing - step.goal)
  const tight = runWaypoint(last, 100, 190, 430, here, next, 461)!
  expect(tight.goal).toBeLessThanOrEqual(461)
  expect(tight.goal + 190).toBeGreaterThanOrEqual(next.bottom)
})

it('shares two very fast beats with adjacent rows without changing their word times', () => {
  const here = { top: 300, bottom: 348 }
  const next = { top: 370, bottom: 418 }
  const goal = (run: { gap: number; following: number; before?: number; after?: number }) =>
    runWaypoint(run, 70, 520, 100, here, next)!
  const first = { gap: 133, following: 60 }
  expect(goal({ ...first, after: 40 }).goal).toBeGreaterThan(goal(first).goal)
  const pair = { gap: 60, following: 40 }
  expect(goal({ ...pair, before: 133, after: 200 }).passage!.speed).toBeLessThan(goal(pair).passage!.speed)
  const tail = { gap: 40, following: 200 }
  expect(goal({ ...tail, before: 60 }).goal).toBeLessThan(goal(tail).goal)
})

it('recognizes simultaneous opening roles and trailing credits without swallowing the first sung line', () => {
  const lines = sequence(['标题', '作词：甲', '作曲：乙', '录音：丙', '（制作备注）', '短句'])
  lines[1].time = lines[2].time = 0
  expect(denseCreditEnd(lines)).toBe(5)
  const tail = sequence(['短句', '作词：甲', '作曲：乙', '监制：丙'])
  expect(denseCreditCount(tail, 'end')).toBe(3)
  tail[3].endTime = 90
  expect(denseCreditCount(tail, 'end')).toBe(3)
  expect(denseCreditCount([{ ...tail[0], text: '歌手 - 歌名' }, ...tail.slice(1)], 'end')).toBe(4)
  expect(denseCreditCount([...tail, { ...tail[3], time: 2, text: '普通尾句' }], 'end')).toBe(0)
  expect(denseCreditCount(tail.map(line => ({ ...line, agent: 'lead' })), 'end')).toBe(0)
})

it('spreads a multi-row arrival across beats only when the following line still fits', () => {
  const part = { duration: 65, speed: 1, pitch: 80, reserve: 260 }
  expect(passageDuration(part, 80, 820)).toBe(65)
  expect(passageDuration(part, 144, 820)).toBe(65)
  expect(passageDuration(part, 160, 820)).toBe(65)
  expect(passageDuration(part, 210, 820)).toBeGreaterThan(100)
  expect(passageDuration(part, 210, 90)).toBe(90)
  expect(passageDuration({ ...part, reserve: 0 }, 210, 820)).toBe(65)
})

it('allocates the approach and the wrapped beat by available movement time, excluding the hold', () => {
  const ticks = [1640, 1945, 2150, 2714, 3020, 3273]
  const lines = ticks.map((time, i) => ({
    text: String(i), time: time / 1000, endTime: (ticks[i + 1] ?? 3426) / 1000, words: []
  }))
  const pitch = 109
  const a = { top: 300, bottom: 348 }
  const b = { top: 387, bottom: 478 }
  const point = (index: number, duration: number) => {
    const run = lyricRun(lines, index, duration, 1)!
    return runWaypoint(run, pitch, 450, 200, a, b, 309, duration)!
  }
  for (const limit of [364, 365, 366, 564, 820]) {
    const movement = Math.min(564, limit)
    const incoming = point(1, limit)
    const wrapped = point(2, limit)
    expect(incoming.passage!.speed).toBeCloseTo(2 * pitch / (205 + movement))
    expect(incoming.goal).toBeCloseTo(200 + pitch * (205 / (205 + movement) + 0.1))
    expect(wrapped.goal).toBeCloseTo(200 + pitch * (movement / (movement + 306) + 0.1))
    expect(passageDuration(wrapped.passage!, pitch, limit)).toBeLessThanOrEqual(limit)
  }
  expect(lines[2].endTime).toBe(2.714)
})

it('carries only the final short beat into a rest and stops before a long instrumental', () => {
  const last = sequence(['甲', '乙', '丙'], 0.2)
  const rest = { time: 0.6, endTime: 8, words: [], text: '···', kind: 'instrumental' as const }
  const run = [...last, rest]
  expect(lyricRun(run, 1, 365, 1)).toEqual({ gap: 200, following: 200 })
  expect(lyricRun(run, 2, 365, 1)).toEqual({ gap: 200, following: 0 })
  expect(lyricRun(run, 3, 365, 1)).toBeUndefined()
  expect(lyricRun(run.slice(1), 1, 365, 1)).toBeUndefined()
  expect(lyricRun([...last, { ...rest, time: 1 }], 2, 365, 1)).toBeUndefined()
  expect(lyricRun(run, 2, 365, 0.5)).toBeUndefined()
  expect(lyricRun([...last.slice(0, 2), { ...last[2], endTime: 0.8 }, rest], 2, 365, 1)).toBeUndefined()
})

it('shares a dense two-beat move without lending time from a hold', () => {
  expect(blendBeats({ gap: 100, following: 155 }, 365)).toBe(1)
  expect(blendBeats({ gap: 150, following: 155 }, 365)).toBeCloseTo(0.5)
  for (const run of [{ gap: 180, following: 180 }, { gap: 80, following: 365 }, { gap: 410, following: 100 }])
    expect(blendBeats(run, 365)).toBe(0)

  const run = { gap: 100, following: 155 }
  const here = { top: 200, bottom: 250 }
  const next = { top: 270, bottom: 320 }
  const original = runWaypoint(run, 70, 300, 120, here, next, 190, 820)!
  const planned = runWaypoint(run, 70, 300, 120, here, next, 190, 820, { origin: 290, end: 420 })!
  expect(planned.goal).toBeGreaterThan(original.goal)
  expect(planned.passage!.speed).not.toBeCloseTo(original.passage!.speed, 5)
  expect(runWaypoint(run, 70, 300, 120, here, next, 190, 820, { origin: 420, end: 290 })).toEqual(original)
})
