import { expect, it } from 'vitest'
import { buttonContour } from '../../src/renderer/src/features/player/barButtons'
import { advanceLift } from '../../src/renderer/src/features/player/barLens'

it('gives the same lift at 30, 60 and 120 Hz and settles without another frame', () => {
  const samples = [30, 60, 120].map((fps) => {
    let state = { value: 0, velocity: 25 }
    const values = []
    for (let step = 1; step <= fps; step++) {
      state = advanceLift(state.value, state.velocity, step <= fps * 0.4, 1 / fps)
      if (step % (fps / 10) === 0) values.push(state.value)
    }
    expect(values[0]).toBeGreaterThan(0.9)
    expect(values[3]).toBe(1)
    expect(Math.min(...values)).toBeLessThan(0)
    expect(state).toEqual({ value: 0, velocity: 0 })
    return values
  })
  for (const values of samples.slice(1)) {
    values.forEach((lift, i) => expect(lift).toBeCloseTo(samples[0][i], 2))
  }
})

it('shows a sub-frame tap and can reverse mid-spring without jumping', () => {
  const tap = advanceLift(0, 25, false, 1 / 60)
  expect(tap.value).toBeGreaterThan(0.25)
  const next = advanceLift(tap.value, tap.velocity, true, 0)
  expect(next.value).toBeCloseTo(tap.value)
  expect(next.velocity).toBeCloseTo(tap.velocity)
  expect(advanceLift(next.value, next.velocity, true, 1 / 60).value).toBeGreaterThan(tap.value)
})

it('joins neighboring keys in either direction and pinches off into two closed drops', () => {
  const play = { x: 110, y: 30, rx: 26, ry: 23 }
  const skip = { x: 56, y: 29, rx: 16, ry: 16 }
  const joined = buttonContour(skip, play)
  expect(buttonContour(play, skip)).toBe(joined)
  expect(joined.match(/Z/g)).toHaveLength(1)
  expect(joined.match(/C/g)).toHaveLength(2)
  for (const other of [
    { ...skip, rx: 5, ry: 5 },
    { ...skip, x: 10 },
    { ...skip, y: 70 }
  ]) {
    expect(buttonContour(other, play)).toBe(buttonContour(other) + buttonContour(play))
  }
})
