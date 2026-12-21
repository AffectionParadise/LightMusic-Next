import { expect, it } from 'vitest'
import { canPredict } from '../../src/folia/playbackClock'

const at = (time: number, sent: number) => ({
  session: 5,
  time,
  sent,
  speed: 1,
  paused: false,
  buffering: false
})

it('holds a frozen Folia line before a boundary until the media clock moves again', () => {
  let previous = at(9.937, 0)
  let current = at(9.977, 40)
  expect(canPredict(previous, current)).toBe(true)
  for (let sent = 80; sent <= 2000; sent += 40) {
    previous = current
    current = at(9.977, sent)
    expect(canPredict(previous, current)).toBe(false)
  }
  expect(canPredict(current, at(10.017, 2040))).toBe(true)
})

it('requires a continuous clock after a seek, pause, buffer or session change', () => {
  const before = at(1, 0)
  const next = at(1.04, 40)
  expect(canPredict(undefined, next)).toBe(false)
  expect(canPredict(before, { ...next, session: 6 })).toBe(false)
  expect(canPredict(before, { ...next, paused: true })).toBe(false)
  expect(canPredict({ ...before, paused: true }, next)).toBe(false)
  expect(canPredict(before, { ...next, buffering: true })).toBe(false)
  expect(canPredict(before, at(0.99, 40))).toBe(false)
  expect(canPredict(before, at(1.2, 40))).toBe(false)
  expect(canPredict(before, at(3, 2000))).toBe(false)
  expect(canPredict(before, { ...at(1.12, 60), speed: 2 })).toBe(true)
  expect(canPredict(before, { ...at(1.02, 40), speed: 0.5 })).toBe(true)
})
