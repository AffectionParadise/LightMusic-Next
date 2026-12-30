import { expect, it } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { musicCareItemLimit, musicCareFields } from '../../src/shared/localLibrary'
import {
  carePage, readComparison, readExclusions, selectCareFiles, visibleGroups
} from '../../src/renderer/src/features/library/musicCareModel'

it('重扫后移除失效的比较项与孤立分组，当前页回到有效范围', () => {
  const groups = visibleGroups([['a', 'x'], ['a', 'a'], ['b', 'c', 'x']], new Set(['a', 'b', 'c']))
  expect(groups).toEqual([['b', 'c']])
  expect(carePage(2, groups.length)).toBe(0)
  expect(carePage(-1, 9)).toBe(0)
  expect(carePage(1, 0)).toBe(0)
  expect(carePage(1, 2)).toBe(1)
})

it('从键盘焦点开始扩选，支持反向、追加、反选、失效锚点和已删除的行', () => {
  const group = ['a', 'b', 'c', 'd']
  expect(selectCareFiles(group, group, '', 'd', true, false, 'b')).toEqual({ anchor: 'b', selected: ['b', 'c', 'd'] })
  expect(selectCareFiles(group, ['d'], 'd', 'b', true, false)?.selected).toEqual(['b', 'c', 'd'])
  expect(selectCareFiles(group, ['a', 'd'], 'd', 'c', true, true)?.selected).toEqual(['a', 'd', 'c'])
  expect(selectCareFiles(group, ['c', 'x'], 'x', 'c', true, true)?.selected).toEqual([])
  expect(selectCareFiles(group, [], 'a', 'c', true, false)?.selected).toEqual(['c'])
  expect(selectCareFiles(group, ['a'], 'a', 'x', true, false)).toBeUndefined()
})

it('区分空结果与读取失败，拒绝不完整的比较结果和忽略条目', () => {
  const valid = { groups: [['a', 'b']], skipped: 2 }
  expect(readComparison(JSON.stringify(valid))).toEqual(valid)
  expect(readExclusions('[["a","曲目"]]')).toEqual([['a', '曲目']])
  expect(readExclusions('[]')).toEqual([])
  for (const value of ['', 'null', '{}', '[["a"]]', '[[1,"a"]]']) expect(() => readExclusions(value)).toThrow()
  for (const value of ['', 'null', '{"groups":[[]]}', '{"groups":[[1]],"skipped":0}', '{"groups":[],"skipped":-1}'])
    expect(() => readComparison(value)).toThrow()
})

it('曲库整理的分组、忽略与补全沿用相同的批量上限和资料字段', () => {
  expect(musicCareItemLimit).toBe(20000)
  const full = Array.from({ length: musicCareItemLimit }, (_, i) => String(i))
  for (const action of [
    { action: 'group', by: 'album', name: '分组' },
    { action: 'ignore' },
    { action: 'fill', fields: [...musicCareFields] }
  ]) {
    const accepts = (items: string[]) => commandSchema.safeParse({ type: 'musicCare', ...action, items }).success
    expect(accepts([])).toBe(false)
    expect(accepts(full)).toBe(true)
    expect(accepts([...full, 'extra'])).toBe(false)
  }
  for (const fields of [[], ['file'], [...musicCareFields, 'title']]) {
    expect(commandSchema.safeParse({ type: 'musicCare', action: 'restore', items: ['1'], fields }).success).toBe(false)
  }
})
