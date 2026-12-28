import { expect, it } from 'vitest'
import { appendCatalogue } from '../../src/renderer/src/features/catalogue/appendCatalogue'
import type { Result } from '../../src/renderer/src/features/catalogue/catalogueResult'

const track = { id: 'x', title: '甲', artist: '', album: '', duration: 2, format: 'wav' }
const current: Result = {
  source: 'KG', kind: 'playlistId', term: '1', page: 1, songs: [track], items: [], name: '一', y: 5
}

it('有序歌单保留重复位置，合并缺失项并保持原结果不可变', () => {
  const result = appendCatalogue(
    { ...current, kg: { unavailable: 1, unavailablePositions: [1] } },
    { songs: [track], items: [], total: 4, kg: { unavailable: 1, unavailablePositions: [3] } },
    undefined, 2, 78
  )
  expect(result?.songs).toEqual([track, track])
  expect(result?.kg).toEqual({ unavailable: 2, unavailablePositions: [1, 3] })
  expect(result).toMatchObject({ y: 78, batches: 2, page: 2 })
  expect(current.songs).toHaveLength(1)
})

it('榜期改变须重新加载，重复搜索页终止，空失败页保留错误', () => {
  const song = (period: string) => ({ ...track, chart: { period, rank: 1 } })
  expect(appendCatalogue({ ...current, kind: 'rankId', songs: [song('001')] },
    { items: [], songs: [song('002')] }, undefined, 1, 0)).toBeUndefined()
  const result = appendCatalogue({ ...current, kind: 'music' },
    { items: [], songs: [track], more: true }, undefined, 1, 0)
  expect(result?.songs).toHaveLength(1)
  expect(result?.more).toBe(false)
  expect(() => appendCatalogue(current, { items: [], songs: [], failed: ['KG'] }, undefined, 1, 0))
    .toThrow('unavailable')
})
