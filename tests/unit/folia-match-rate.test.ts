import { expect, it } from 'vitest'
import { MatchRate } from '../../src/main/library/matchRate'

it('requires three completions and ten seconds of observation in this run', () => {
  const fast = new MatchRate(20)
  for (const time of [30, 300, 300, 10019]) expect(fast.finish(time)).toBeUndefined()
  expect(fast.read(10020)).toBe(24)
  const slow = new MatchRate(20_000)
  expect(slow.finish(21_000)).toBeUndefined()
  expect(slow.finish(35_000)).toBeUndefined()
  expect(slow.finish(38_000)).toBe(10)
  expect(slow.read(39_000)).toBe(9.5)
})

it('shows a slowdown without counting stale items or the instant at the left edge', () => {
  const meter = new MatchRate(0)
  for (let i = 1; i <= 60; i++) meter.finish(i * 1000)
  expect(meter.read(60_000)).toBe(60)
  for (let i = 1; i <= 6; i++) meter.finish(60_000 + i * 10_000)
  expect(meter.read(120_000)).toBe(6)
  expect(meter.read(179_999)).toBe(1)
  expect(meter.read(180_000)).toBe(0)
  expect(meter.finish(181_000)).toBe(1)
})
