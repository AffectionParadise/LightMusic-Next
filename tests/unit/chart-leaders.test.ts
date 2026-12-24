import { afterEach, expect, it, vi } from 'vitest'
import { chartPreviewRows, chartRanks, leaderRank } from '../../src/shared/chartLeaders'
import { tracks, qqSong } from '../../src/services/catalogue/catalogue'
import { discover } from '../../src/services/catalogue/discover'
import { playbackRestricted } from '../../src/shared/access'

afterEach(() => vi.unstubAllGlobals())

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

it('keeps occurrence ranks through missing rows, repeated IDs, sorting and later pages', () => {
  const data = [{ id: 8, title: 'third', sort: '3' }, {}, { id: 8, title: 'first', sort: 1 }, { id: 9, title: 'fourth' }]
  const result = tracks(data, qqSong, { page: 1, position: (t) => t.sort })
  expect(result.songs.map((t) => t.title)).toEqual(['first', 'third', 'fourth'])
  expect(result.chartOrder).toEqual([1, 3, 4])
  expect(tracks(data, qqSong, { page: 2 }).chartOrder).toEqual([31, 33, 34])
  expect(tracks(data, qqSong).chartOrder).toBeUndefined()
})

it('only labels a final gap when the source confirms that the slot exists', () => {
  const rows = [1, 2].map((rank) => ({ rank, title: '曲目', by: '' }))
  expect(chartPreviewRows(rows, 2).missing).toEqual([])
  expect(chartPreviewRows(rows, 2, [3]).missing).toEqual([3])
  expect(chartPreviewRows(rows, 4).missing).toEqual([3])
  expect(chartPreviewRows([rows[0], rows[0], { ...rows[1], rank: 3 }], 3).missing).toEqual([])
  expect(chartPreviewRows([rows[1], rows[1]], 3).missing).toEqual([1])
})

it('matches Qishui tracks to the ranked ID and keeps trial-only entries out of playback', async () => {
  const entries = [
    { rank: { track_id: '101' }, track: { id: '103', name: 'third', is_trial: 1 } },
    { rank: { track_id: '102' }, track: { id: '888', name: 'other' } },
    { rank: { track_id: '103' }, entity: { track_wrapper: { track: { id: '101', name: 'first' } } } }
  ]
  vi.stubGlobal('fetch', async () => Response.json({ chart: { id: '9', track_ranks: entries } }))
  const result = await discover('rankId', '9', 1, new AbortController().signal, 'QS')
  expect(result.songs.map((t) => t.title)).toEqual(['first', 'third'])
  expect(result.songs.map(playbackRestricted)).toEqual([false, true])
  expect(result.chartOrder).toEqual([1, 3])
  expect(result.more).toBe(false)
  await expect(discover('rankId', '10', 1, new AbortController().signal, 'QS')).rejects.toThrow('schema id')
})
