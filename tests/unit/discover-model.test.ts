import { describe, expect, it } from 'vitest'
import { discoverAtEnd, discoverLayout, discoverMoreAvailable } from '../../src/renderer/src/features/catalogue/discoverModel'

describe('目录发现数据模型', () => {
  it('识别榜单与推荐合集布局', () => {
    expect(discoverLayout({ kind: 'rank', filter: '', cards: [{ kind: 'playlist' }, { kind: 'album' }, { kind: 'radio' }] }).featureRank).toBe(true)
    expect(discoverLayout({ kind: 'new', filter: '', cards: Array.from({ length: 6 }, () => ({ kind: 'playlist' })) }).collectionFeed).toBe(true)
    expect(discoverLayout({ kind: 'new', filter: '歌手', cards: Array.from({ length: 6 }, () => ({ kind: 'playlist' })) }).feature).toBe(false)
  })

  it('区分批量请求的待处理页和普通分页', () => {
    expect(discoverMoreAvailable({ batched: true, pending: true, canPage: false, page: 1, suggestionsOnly: false })).toBe(true)
    expect(discoverMoreAvailable({ batched: false, pending: true, canPage: true, more: false, page: 1, suggestionsOnly: false })).toBe(false)
    expect(discoverMoreAvailable({ batched: false, pending: false, canPage: true, more: true, page: 500, suggestionsOnly: false })).toBe(false)
  })

  it('只有请求完成且有可见内容时显示目录尾部', () => {
    const base = {
      kind: 'search', moreAvailable: false, more: false, suggestionsOnly: false,
      canPage: true, batches: 1, visible: true
    }
    expect(discoverAtEnd(base)).toBe(true)
    expect(discoverAtEnd({ ...base, visible: false })).toBe(false)
    expect(discoverAtEnd({ ...base, incomplete: true })).toBe(false)
    expect(discoverAtEnd({ ...base, kind: 'saved' })).toBe(false)
  })
})
