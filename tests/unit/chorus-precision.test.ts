import { expect, it } from 'vitest'
import { envelope, addDynamics } from '../../src/core/chorusEnvelope'
import { confirmWords, sungRelease } from '../../src/core/chorusWords'
import { detachedBuild } from '../../src/core/chorusReturns'
import { refineTimes } from '../../src/core/chorusTiming'
import type { Evidence } from '../../src/core/chorusEdges'
import type { Frame } from '../../src/core/chorus'

function part(start: number, end: number) {
  return { kind: 'chorus' as const, start, end }
}
function line(text: string, start: number, end: number, timed = true) {
  return { text, start, end, sungUntil: end, timed }
}
it('retains a short breath within a frame without spreading it to the next frame', () => {
  const pcm = new Int16Array(8000).fill(1024)
  pcm.fill(0, 1500, 2000)
  const bands = envelope(pcm, 0)
  expect(bands).toHaveLength(24)
  expect(bands[9]).toBe(0)
  expect(bands[6]).toBeGreaterThan(60)
  expect(bands[12]).toBeGreaterThan(60)
  expect(envelope(pcm, 4000)[9]).toBeGreaterThan(60)
  expect(bands.every(Number.isFinite)).toBe(true)
})
it('reverses both frames and their interior measurements at the release', () => {
  const frames = Array.from({ length: 8 }, (_, i) => ({
    energy: 64,
    shape: Float32Array.of(1, 2, 3),
    fine: Float32Array.from({ length: 24 }, (_, j) => i * 8 + j / 3)
  }))
  const mirror = frames
    .slice()
    .reverse()
    .map((f) => ({ ...f, fine: f.fine.map((_, j) => f.fine[3 * (7 - Math.floor(j / 3)) + (j % 3)]) }))
  const a: number[] = [],
    b: number[] = []
  addDynamics(a, frames, [3, 4], false)
  addDynamics(b, mirror, [4, 3], true)
  expect(a).toEqual(b)
  expect(a).toHaveLength(48)
  expect(a.every(Number.isFinite)).toBe(true)
})
it('distinguishes the isolated sung build from a long instrumental shared by two verses', () => {
  const s: Evidence = {
    frames: 480,
    gap: 130,
    entry: new Float64Array(480),
    exit: new Float64Array(480),
    moving: [],
    level: () => 65,
    weightedLevel: () => 0,
    motion: () => 0.5,
    timbre: () => 0.5
  }
  const peaks = [80, 210, 410]
  for (const p of peaks) for (let j = -55; j < 59; j++) s.moving[p + j] = Float32Array.of(1)
  s.level = (i, n) => (peaks.some((p) => i === p + 6 && n === 4) ? 61 : 66)
  const pair = { start: 80, end: 136, gap: 130 },
    third = { start: 410, end: 466 }
  expect(detachedBuild(pair, third, s)).toBeUndefined()
  for (let k = 355; k < 378; k++) s.moving[k] = Float32Array.of(0)
  expect(detachedBuild(pair, third, s)).toEqual({ start: 189, end: 208 })
  s.level = () => 65
  expect(detachedBuild(pair, third, s)).toBeUndefined()
})
it('requires a matching breath and sustained loss of brightness to keep a detached answer', () => {
  const frames: Frame[] = Array.from({ length: 480 }, () => ({
    energy: 70,
    shape: Float32Array.of(1, 1, 0.7)
  }))
  const pair = [part(74, 110), part(166, 202)]
  frames[153].energy = 64
  frames[337].energy = 66
  frames[219].energy = frames[220].energy = 61
  for (let i = 406; i <= 413; i++) frames[i].energy = 55
  for (let i = 228; i < 240; i++) frames[i].energy = 63
  for (let i = 230; i < 239; i++) frames[i].shape[2] = 0.18
  expect(refineTimes(frames, pair)[0]).toMatchObject({ start: 77, end: 115 })
  frames[337].energy = 70
  expect(refineTimes(frames, pair)[0].start).not.toBe(77)
})
it('respects a long timed note only when the other recording and both words agree', () => {
  const takes = [part(45, 75), part(130, 160)]
  const rows = [line('尾音', 67, 75), line('尾音', 152, 160)]
  const proposal = { start: 45, end: 71 }
  expect(confirmWords([], rows, takes, takes, proposal).end).toBe(75)
  rows[1].text = '另一句'
  expect(confirmWords([], rows, takes, takes, proposal)).toEqual(proposal)
})
it('requires two agreeing word-timed releases and a real break before protecting a final answer', () => {
  const rows = [
    line('a', 60, 64),
    line('b', 66, 69),
    line('c', 80, 84),
    line('d', 112, 116),
    line('e', 118, 121)
  ]
  const pair = [part(45, 69), part(97, 121)]
  expect(sungRelease(rows, pair)).toBe(true)
  rows[2].start = 70
  expect(sungRelease(rows, pair)).toBe(false)
  rows[2].start = 80
  rows[4].timed = false
  expect(sungRelease(rows, pair)).toBe(false)
  rows[4].timed = true
  rows[3].sungUntil = 117.8
  expect(sungRelease(rows, pair)).toBe(false)
})
it('uses a confirmed musical drop inside a long untimed answer, never a missing frame', () => {
  const frames: (Frame | undefined)[] = Array.from({ length: 360 }, (_, k) => ({
    energy: k < 152 ? 70 : 60,
    shape: Float32Array.of(1, 1, 1)
  }))
  const takes = [part(55, 72), part(111, 128)]
  const rows = [line('末句', 68, 72, false), line('长尾', 72, 95, false)]
  const anchors = [part(53, 76), part(118, 141)],
    guess = { start: 55, end: 69 }
  expect(confirmWords(frames, rows, takes, anchors, guess).end).toBe(76)
  frames[152] = undefined
  expect(confirmWords(frames, rows, takes, anchors, guess)).toEqual(guess)
})
