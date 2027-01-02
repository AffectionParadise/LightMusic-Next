import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildFavorites, favoriteIds, orderFavorites } from '../../src/core/favorites'
import { accountLikes, type AccountLikesState } from '../../src/main/integrations/accountLikes'
import { nativeId, type AccountRows } from '../../src/main/integrations/accountRows'
import { Favorites } from '../../src/main/library/favorites'
import { Library } from '../../src/main/library/library'
import type { AccountClient, ProviderAccount } from '../../src/services/integrations/sourceAccount'
import { remoteTrack } from '../../src/services/media/remote'
import { sourceAdapter } from '../../src/services/sources/registry'
import { accountSources } from '../../src/shared/sourceAccounts'
import type { Local } from '../../src/shared/model'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
afterEach(() => vi.useRealTimers())

const sources = ['NC', 'KG', 'QQ', 'BI'] as const
function sample(path: string, source: typeof sources[number]) {
  const library = new Library(path)
  const favorites = new Favorites(library, vi.fn())
  const localTracks = () => favoriteIds(library.s).map(id => library.data[id])
  const remote: string[] = []
  const unavailable = new Set<string>()
  const ids = (count: number) => Array.from({ length: count }, (_, i) =>
    (source === 'QQ' ? 'mid_' : '') + (1000 + (i * 47) % 103))
  const song = (id: string) => remoteTrack(source, id, '曲目 ' + id, '测试歌手')[0]
  const register = (songs: Local[]) => {
    library.add(songs)
    return songs.map(item => item.id)
  }
  const api: ProviderAccount = {
    feeds: ['likes'],
    feed: async () => ({ items: [], more: false }),
    self: async () => user,
    likes: async () => [...remote],
    like: vi.fn(async (_client, id, add) => {
      if (!add || remote.includes(id)) throw Error('changed')
      remote.unshift(id)
    }),
    resolve: async (_client, batch) => batch.filter(id => !unavailable.has(id)).map(song).reverse()
  }
  const user = { id: '7', name: '样本' }
  const client: AccountClient = { signal: new AbortController().signal, fetch: vi.fn(), csrf: async () => '' }
  const entry: AccountLikesState & AccountRows = { items: new Map() }
  const request = (direction?: 'push' | 'pull', key = '') => accountLikes(
    direction
      ? { source, revision: 1, op: 'sync', direction, preview: key }
      : { source, revision: 1, op: 'preview' },
    {
      user, api, client, entry, localTracks, validate: () => {},
      progress: { submitted: false, completed: 0 },
      accept: async (songs, placement) => favorites.setTracks(register(songs), true, placement)
    }
  )
  return {
    ids, remote, api, unavailable, library, song, favorites,
    save: (list: string[]) => favorites.setTracks(register(list.map(song)), true),
    local: () => localTracks().map(nativeId),
    preview: async () => (await request()).preview!,
    sync: request,
    [Symbol.dispose]: () => favorites.reset()
  }
}

it('逐个核对已安装账号的喜欢目录与双向同步能力', () => {
  const capable = accountSources.filter(source => {
    const api = sourceAdapter(source)?.account
    return api?.likes && api.resolve && api.like
  })
  expect(capable).toEqual(sources)
  expect(accountSources.filter(source => sourceAdapter(source)?.account?.feeds.includes('likes')))
    .toEqual(['NC', 'KG', 'QQ', 'QS', 'MG', 'ME', 'FS', 'LZ', 'QI', 'KW'])
})

describe.each(sources)('%s 云端收藏顺序', (source) => {
  it('先预览最新 30 首，乱序详情、重叠成员、三批确认及重开均保留顺序', async () => {
    vi.useFakeTimers()
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-cloud-order-'))
    using s = sample(dir.path, source)
    const ids = s.ids(67)
    s.remote.push(...ids.slice(0, 30), ids[3], ...ids.slice(30))
    const old = source === 'QQ' ? 'mid_9000' : '9000'
    s.save([old])
    for (let start = 0; start < ids.length; start += 30) {
      vi.advanceTimersByTime(2000)
      const batch = ids.slice(start, start + 30)
      const plan = await s.preview()
      expect(plan.samples).toEqual(batch.map(id => s.song(id).title))
      expect(await s.sync('pull', plan.key)).toEqual({ completed: batch.length })
      expect(s.local()).toEqual([...ids.slice(0, start + 30), old])
    }
    const reopened = new Library(dir.path)
    const expected = [...ids, old].map(id => s.song(id).id)
    expect(favoriteIds(reopened.s)).toEqual(expected)
    expect(orderFavorites(buildFavorites(reopened.s), 'recent').map(row => row.track?.id)).toEqual(expected)
    expect(s.api.like).not.toHaveBeenCalled()
  })

  it('云端逐条置顶，多批确认后仍与本地列表顺序一致', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-cloud-push-'))
    using s = sample(dir.path, source)
    const limit = source === 'QQ' ? 1 : 10
    const ids = s.ids(2 * limit + 1)
    s.save(ids)
    s.remote.push('9')
    for (let n = ids.length; n > 0; n -= limit) {
      const plan = await s.preview()
      const batch = ids.slice(Math.max(0, n - limit), n)
      expect(plan.uploads).toEqual(batch.map(id => s.song(id).title))
      expect(await s.sync('push', plan.key)).toEqual({ completed: batch.length })
      expect(s.remote).toEqual([...ids.slice(Math.max(0, n - limit)), '9'])
    }
    expect(s.local()).toEqual(ids)
    expect(s.api.like).toHaveBeenCalledTimes(ids.length)
  })
})

it('缺失详情不会卡住后续批次，补齐后回到原位，已有收藏与置顶不被重排', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-cloud-gap-'))
  using s = sample(dir.path, 'NC')
  const ids = s.ids(36)
  s.remote.push(...ids)
  s.save(['9', ids[1], '8', ids[34]])
  const key = 't:' + s.song(ids[1]).id
  s.library.s.favoriteMeta![key].pinned = true
  const meta = { ...s.library.s.favoriteMeta![key] }
  for (const id of ids.slice(0, 31)) s.unavailable.add(id)
  expect(await s.preview()).toMatchObject({ pull: 0, missing: 30, remainingPull: 4 })
  const later = await s.preview()
  expect(later).toMatchObject({ pull: 4, missing: 30, remainingPull: 0 })
  await s.sync('pull', later.key)
  s.unavailable.clear()
  const retry = await s.preview()
  expect(retry).toMatchObject({ pull: 30, missing: 0, remainingPull: 0 })
  await s.sync('pull', retry.key)
  expect(s.local()).toEqual([ids[0], '9', ...ids.slice(1, 34), '8', ...ids.slice(34)])
  expect(s.library.s.favoriteMeta![key]).toEqual(meta)
})

it('确认前云端顺序变更时不落盘，单次预览不能重用', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-cloud-reorder-'))
  using s = sample(dir.path, 'KG')
  s.remote.push(...s.ids(3))
  const plan = await s.preview()
  s.remote.reverse()
  await expect(s.sync('pull', plan.key)).rejects.toThrow('changed')
  s.remote.reverse()
  await expect(s.sync('pull', plan.key)).rejects.toThrow('changed')
  expect(s.local()).toEqual([])
})

it('逐首核对期间本地顺序变化时停止，不能将过期预览写入云端', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-cloud-stale-'))
  using s = sample(dir.path, 'NC')
  s.save(['6', '3', '4'])
  const plan = await s.preview()
  s.api.liked = async () => {
    s.save(['7'])
    return false
  }
  await expect(s.sync('push', plan.key)).rejects.toThrow('changed')
  expect(s.api.like).not.toHaveBeenCalled()
  expect(s.local()).toEqual(['7', '6', '3', '4'])
})

it('云端补入多个空位时，连续两次撤销只恢复仍缺失的本地歌曲', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-cloud-undo-'))
  using s = sample(dir.path, 'NC')
  s.save(['7', '1', '8', '2', '9', '3', '4'])
  for (const id of ['7', '8', '9']) await s.favorites.setTracks([s.song(id).id], false)
  s.remote.push('6', '1', '5', '2', '3', '8', '4')
  await s.sync('pull', (await s.preview()).key)
  expect(s.local()).toEqual(['6', '1', '5', '2', '3', '8', '4'])
  const undo = () => s.favorites.act({ type: 'favoriteUndo', id: s.library.s.favoriteNotice!.undo! })
  await undo()
  expect(s.local()).toEqual(['6', '1', '5', '2', '9', '3', '8', '4'])
  await undo()
  expect(s.local()).toEqual(['6', '7', '1', '5', '2', '9', '3', '8', '4'])
  expect(s.library.s.favoriteNotice?.undo).toBeUndefined()
})
