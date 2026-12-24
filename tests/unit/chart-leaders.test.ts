import { expect, it } from 'vitest'
import { chartRanks, leaderRank } from '../../src/shared/chartLeaders'

it('uses the original chart order for short pages and keeps gaps before filtering', () => {
  expect(chartRanks([])).toEqual([])
  expect(chartRanks([undefined, undefined])).toEqual([1, 2])
  const ranks = chartRanks([undefined, undefined, undefined, undefined], [2, 2, 5])
  expect(ranks).toEqual([1, 3, 4, 6])
  expect([1, 2].map((i) => leaderRank(ranks[i]))).toEqual([3, undefined])
})

it('respects reported positions, including ties, instead of promoting the next available track', () => {
  expect(chartRanks([2, 2, 4, undefined])).toEqual([2, 2, 4, 5])
  expect(chartRanks([undefined, 1, 3], [2])).toEqual([4, 1, 3])
  expect(chartRanks([3, 1, 2, 4])).toEqual([3, 1, 2, 4])
  expect([0, -1, 1.5, NaN, Infinity, 4, undefined].map(leaderRank).filter(Boolean)).toEqual([])
})
