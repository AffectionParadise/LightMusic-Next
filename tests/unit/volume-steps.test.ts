import { expect, it } from 'vitest'
import { stepVolume } from '../../src/core/volume'

it('keeps keyboard and wheel steps at exact slider percentages, including zero', () => {
  expect(stepVolume(0.6, -5)).toBe(0.55)
  expect(stepVolume(0.5499999999999999, 5)).toBe(0.6)
  let level = 0.55
  for (let i = 0; i < 11; i++) level = stepVolume(level, -5)
  expect(level).toBe(0)
  expect(stepVolume(0.01, -5)).toBe(0)
  expect(stepVolume(0.97, 5)).toBe(1)
})
