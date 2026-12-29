import { expect, it } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { lxLibrary, selectLx, type LxItem } from '../../src/renderer/src/features/settings/lxLibrary'

const token = '11fc9789-c52c-4a59-864f-49a1377be749'
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const valid = (command: unknown) => commandSchema.safeParse(command).success
it('批量操作只接受一到二百五十六个不同的音源标识，不接受脚本文本和路径', () => {
  for (const command of [
    { type: 'lxBatchVerify', token },
    { type: 'lxBatchExport' },
    { type: 'lxBatchDelete', active: ids[0] }
  ]) {
    expect(valid({ ...command, ids })).toBe(true)
    const full = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(64, '0'))
    expect(valid({ ...command, ids: full })).toBe(true)
    expect(valid({ ...command, ids, filePath: 'other.json' })).toBe(false)
    expect(valid({ ...command, ids, rawScript: 'test' })).toBe(false)
    for (const invalid of [[], ['other'], [ids[0], ids[0]], [...ids, 1], [...full, 'f'.repeat(64)]])
      expect(valid({ ...command, ids: invalid })).toBe(false)
  }
  expect(valid({ type: 'lxBatchDelete', ids })).toBe(false)
  expect(valid({ type: 'lxBatchDelete', ids, active: null })).toBe(true)
  expect(valid({ type: 'lxBatchVerify', ids, token: '' })).toBe(false)
  expect(valid({ type: 'lxCancel', token })).toBe(true)
  expect(valid({ type: 'lxCancel', token: 'other' })).toBe(false)
})

it('多选按标识区分同名脚本，切换搜索和分类后全选、取消与反选只影响当前结果', () => {
  const item: LxItem = {
    id: ids[0],
    name: '同名',
    author: 'Studio',
    version: '1',
    description: '',
    qualities: {},
    providers: ['wy'],
    selected: true,
    enabled: true
  }
  const catalog: LxItem = {
    ...item,
    id: ids[1],
    providers: [],
    selected: false,
    enabled: false,
    extension: { format: 'MyGo', identity: 'demo', resolver: true, search: true, qualities: [] }
  }
  const other: LxItem = { ...catalog, id: 'c'.repeat(64), extension: undefined }
  const sources = [item, catalog, other]
  const match = (scope: number, search = '', en = false) => lxLibrary(sources, { scope, search }, en).items
  expect(match(1, '网易')).toEqual([item])
  expect(match(1, 'NETEASE', true)).toEqual([item])
  expect(match(2, 'mygo')).toEqual([catalog])
  expect(match(3)).toEqual([other])
  const first = selectLx(new Set(), match(2), 'all')
  const both = selectLx(first, match(1), 'invert')
  expect(first).toEqual(new Set([catalog.id]))
  expect(both).toEqual(new Set(ids))
  expect(selectLx(both, match(1), 'none')).toEqual(first)
  expect(selectLx(both, match(0, '同名'), 'invert')).toEqual(new Set([other.id]))
  expect(selectLx(both, [], 'all')).toEqual(both)
})
