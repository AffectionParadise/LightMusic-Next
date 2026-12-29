import { expect, it } from 'vitest'
import {
  externalTile, filterChoices, profileIdentity, restoreCatalogueSelection, type Result
} from '../../src/renderer/src/features/catalogue/catalogueResult'
import { playlistOrder, sortedRows } from '../../src/renderer/src/features/library/playlistOrder'
import { visibleTrackIndices } from '../../src/renderer/src/features/tracks/trackSelection'

const page = (source: string, kind: string, term = ''): Result => ({
  page: 1, items: [], songs: [], y: 0, name: kind, kind, source, term
})

it('可见行按位置全选和反选，忽略已移走的位置与重复选择', () => {
  expect(visibleTrackIndices(0)).toEqual([])
  expect(visibleTrackIndices(3)).toEqual([0, 1, 2])
  expect(visibleTrackIndices(4, [0, 0, 2, 4, -1])).toEqual([1, 3])
  expect(visibleTrackIndices(3, [0, 1, 2])).toEqual([])
})

it('目录保留重复歌曲的原位选择，再给移位的歌曲分配剩余位置', () => {
  const picked = [{ index: 0, id: 'a' }, { index: 2, id: 'a' }]
  expect(restoreCatalogueSelection(['b', 'a', 'a'], picked, 0)).toEqual({ selected: [1, 2], anchor: 1 })
  expect(restoreCatalogueSelection(['b', 'a'], picked, 2)).toEqual({ selected: [1], anchor: 1 })
  expect(restoreCatalogueSelection([], picked, 0)).toEqual({ selected: [], anchor: 0 })
  expect(restoreCatalogueSelection(['a'], undefined)).toEqual({ selected: [], anchor: 0 })
})

it('目录恢复选区时失效的锚点退回首个有效位置', () => {
  const picked = [{ index: 1, id: 'b' }, { index: 2, id: 'gone' }, { index: 4, id: 'a' }]
  expect(restoreCatalogueSelection(['a', 'b'], picked, 2)).toEqual({ selected: [1, 0], anchor: 1 })
  expect(restoreCatalogueSelection(['a', 'b'], picked, 4)).toEqual({ selected: [1, 0], anchor: 0 })
})

it('曲库和侧栏按同一规则读取排序，重复歌曲保持次序与原始索引', () => {
  const rows = ['2', '10', '2'].map((id, i) => ({
    i, t: { id, title: id, artist: '', album: '', duration: 1, format: 'wav' }
  }))
  expect(sortedRows(rows, playlistOrder('name/desc')).map(r => r.i)).toEqual([1, 0, 2])
  expect(sortedRows(rows, playlistOrder('name/asc')).map(r => r.i)).toEqual([0, 2, 1])
  expect(sortedRows(rows, playlistOrder(''))).toBe(rows)
  expect(sortedRows(rows, playlistOrder('invalid/desc'))).toBe(rows)
  expect(sortedRows([], playlistOrder('name/asc'))).toEqual([])
  expect(rows.map(r => r.i)).toEqual([0, 1, 2])
})

it('同级筛选只去除平台筛选后缀，避免截断普通详情编号或串用其他歌手分类', () => {
  expect(profileIdentity('kgVideosId', '123_2')).toEqual({ profile: 'artistVideosId', id: '123' })
  expect(profileIdentity('artistId', '123_2')).toEqual({ profile: 'artistId', id: '123_2' })
  const previous = { ...page('QQ', 'qqVideosId', 'abc_1'), categories: ['全部'] }
  expect(filterChoices(previous, 'qqVideosId', 'abc_2')).toEqual({ categories: previous.categories })
  expect(filterChoices(previous, 'qqVideosId', 'other_2')).toEqual({})
  expect(filterChoices(undefined, 'kgVideosId', 'abc_2')).toEqual({})
})

it('喜马拉雅父项变更时剪除子级，酷狗只复用当前榜单内已存在的期号', () => {
  const group = { label: '父', en: 'Parent', selected: 'a', options: [{ term: 'b', label: '乙' }] }
  const previous = { ...page('XM', 'xmCategory'), xm: { groups: [group, { ...group, label: '子' }] } }
  expect(filterChoices(previous, 'xmCategory', 'b')).toEqual({ xm: { groups: [{ ...group, selected: 'b' }] } })
  expect(previous.xm.groups[0].selected).toBe('a')
  const kg = { ...page('KG', 'kgPeriodId'), kg: { periods: [{ name: '第一期', id: '1_1' }] } }
  expect(filterChoices(kg, 'kgPeriodId', '1_1')).toEqual({ kg: kg.kg })
  expect(filterChoices(kg, 'kgPeriodId', '2_1')).toEqual({})
})

it('卡片和菜单依据相同的详情能力决定是否外跳', () => {
  const item = { id: 'book_1', source: 'DB', kind: 'radio' as const, name: '', by: '' }
  expect(externalTile(item)).toBe(false)
  expect(externalTile({ ...item, id: 'game_1' })).toBe(false)
  expect(externalTile({ ...item, id: '1', kind: 'album' })).toBe(true)
  expect(externalTile({ ...item, id: '1', kind: 'playlist', source: 'NC' })).toBe(false)
})
