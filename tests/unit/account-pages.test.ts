import { describe, it, expect } from 'vitest'
import type { PersonalItem } from '../../src/shared/sourceAccounts'
import { appendPage, replaceKeys } from '../../src/renderer/src/features/accounts/pages'

function songs(...ids: string[]) {
  return {
    items: ids.map((identity, i): PersonalItem => ({
      kind: 'song',
      title: 'Same title',
      identity,
      key: 'key-' + i + '-' + identity
    })),
    more: true
  }
}
describe('private list continuation', () => {
  it('喜欢列表保留第一次出现的位置，整页缺详情后仍能继续', () => {
    const first = appendPage(undefined, songs('c', 'c', 'a'), 1, 'likes')
    const gap = appendPage(first, { ...songs(), missing: 30 }, 2, 'likes')
    const last = appendPage(gap, { ...songs('a', 'b', 'b'), more: false }, 3, 'likes')
    expect(gap).toMatchObject({ more: true, stopped: false, missing: 30 })
    expect(last.items.map(row => [row.identity, row.page])).toEqual([['c', 1], ['a', 1], ['b', 3]])
    expect(appendPage(first, songs('c', 'c', 'a'), 2, 'likes').stopped).toBe(true)
    expect(appendPage(first, songs(), 2, 'likes').stopped).toBe(true)
    for (const feed of ['playlist', 'recent', 'dailyHistory'] as const)
      expect(appendPage(undefined, songs('c', 'c'), 1, feed).items).toHaveLength(2)
  })
  it('continues past a playlist page with identified gaps but stops on an unexplained empty page', () => {
    const gap = appendPage(undefined, { ...songs(), missing: 30 }, 1, 'playlist')
    expect(gap).toMatchObject({ more: true, stopped: false, missing: 30 })
    expect(appendPage(gap, songs('a'), 2, 'playlist').items[0].page).toBe(2)
    expect(appendPage(gap, songs(), 2, 'playlist').stopped).toBe(true)
  })
  it('preserves duplicate playlist members and consecutive listening history but skips overlapping likes', () => {
    for (const feed of ['playlist', 'recent', 'likes'] as const) {
      const old = appendPage(undefined, songs('a', 'b'), 1, feed)
      const joined = appendPage(old, songs('b', 'c'), 2, feed)
      expect(joined.items.map((row) => row.identity)).toEqual(
        feed === 'likes' ? ['a', 'b', 'c'] : ['a', 'b', 'b', 'c']
      )
      expect(joined.more).toBe(true)
    }
  })
  it('stops a cursor loop and distinguishes an incomplete page from a legitimate end', () => {
    const a = appendPage(undefined, songs('1', '2'), 1, 'fm')
    const b = appendPage(a, songs('3'), 2, 'fm')
    const cycle = appendPage(b, songs('1', '2'), 3, 'fm')
    expect(cycle).toMatchObject({ stopped: true, more: false })
    expect(cycle.items).toHaveLength(3)
    expect(appendPage(b, songs(), 3, 'fm').stopped).toBe(true)
    expect(appendPage(b, { items: [], more: false }, 3, 'fm').stopped).toBe(false)
  })
  it('only renews expired keys after verifying the complete page in order', () => {
    const original = appendPage(undefined, songs('a', 'b', 'a'), 1, 'playlist')
    const same = songs('a', 'b', 'a')
    same.items[0].key = 'new'
    const refreshed = replaceKeys(original, 1, same)!
    expect(refreshed.items[0].key).toBe('new')
    expect(original.items[0].key).not.toBe('new')
    expect(replaceKeys(original, 1, songs('a', 'a', 'b'))).toBeUndefined()
    expect(replaceKeys(original, 1, songs('a', 'b'))).toBeUndefined()
  })
})
