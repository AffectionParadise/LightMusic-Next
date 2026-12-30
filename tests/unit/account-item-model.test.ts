import { describe, expect, it } from 'vitest'
import {
  accountItemCapabilities,
  accountItemFavoriteKey,
  accountItemMetrics,
  accountItemRows,
  accountItemTrack,
  isAccountDirectory
} from '../../src/renderer/src/features/accounts/accountItemModel'
import type { PersonalItem } from '../../src/shared/sourceAccounts'

const song = (key: string, extra: Partial<PersonalItem> = {}): PersonalItem => ({
  key,
  kind: 'song',
  title: key,
  media: { id: key, format: 'mp3' },
  ...extra
})

describe('账号卡片数据模型', () => {
  it('将媒体行映射为完整曲目并保留可选字段', () => {
    expect(accountItemTrack(song('s1', { subtitle: '歌手', album: '专辑', duration: 12, cover: 'cover' }), 'NC'))
      .toMatchObject({ id: 's1', source: 'NC', title: 's1', artist: '歌手', album: '专辑', duration: 12, cover: 'cover' })
    expect(accountItemTrack({ key: 'i1', kind: 'info', title: '信息' }, 'NC')).toBeUndefined()
  })

  it('混合曲目和目录时保持曲目顺序并去掉重复目录曲目', () => {
    const first = song('first')
    const second = song('second')
    const playlist: PersonalItem = { key: 'playlist', kind: 'playlist', title: '歌单' }
    expect(accountItemRows([playlist, second, song('third')], [first, second], 'library')).toEqual([first, second, playlist])
    expect(accountItemRows([playlist], [], 'library')).toEqual([playlist])
  })

  it('只在存在指标时启用统计栏并识别目录网格', () => {
    expect(accountItemMetrics([song('a')], false)).toEqual({ listeningTime: false, metrics: false })
    expect(accountItemMetrics([song('a', { playedAt: 1 })], false)).toEqual({ listeningTime: true, metrics: true })
    expect(isAccountDirectory('people', false, [{ key: 'p', kind: 'info', title: '人' }])).toBe(true)
    expect(isAccountDirectory('people', true, [{ key: 'p', kind: 'info', title: '人' }])).toBe(false)
  })

  it('使用稳定媒体键和资源实体键，不使用临时行键', () => {
    expect(accountItemFavoriteKey(song('row', { media: { id: 'media-id', format: 'mp3' } }), 'NC', true)).toBe('media-id')
    expect(accountItemFavoriteKey({ key: 'row', kind: 'playlist', title: '歌单', resource: { kind: 'playlist', id: 'p1' } }, 'QQ', false)).toBe('QQ-playlist-p1')
    expect(accountItemFavoriteKey({ key: 'row', kind: 'playlist', title: '歌单', resourceKey: 'saved-p1' }, 'QQ', false)).toBe('saved-p1')
  })

  it('统一菜单动作资格并在受限或添加模式下关闭危险操作', () => {
    const item = song('row', { track: true, subscription: false })
    const base = {
      item,
      source: 'NC' as const,
      tile: false,
      editPlaylists: true,
      adding: false,
      recheck: false,
      restricted: false,
      accountLikes: true,
      accountSync: true,
      routeIsLikes: false,
      cloudLiked: false,
      countFeed: false
    }
    expect(accountItemCapabilities(base)).toMatchObject({ canLike: true, canSubscribe: true, actionable: true })
    expect(accountItemCapabilities({ ...base, restricted: true })).toMatchObject({ canLike: false, actionable: true })
    expect(accountItemCapabilities({ ...base, adding: true })).toMatchObject({ canLike: true, canSubscribe: true, canFavoriteResource: false, actionable: false })
    expect(accountItemCapabilities({ ...base, routeIsLikes: true }).unlike).toBe(true)
  })
})

it('视频、失效歌曲和添加模式共用同一组队列及云端操作资格', () => {
  const input = {
    item: song('one'), source: 'NC' as const, tile: false, editPlaylists: true, adding: false, recheck: false,
    restricted: false, accountLikes: true, accountSync: true, routeIsLikes: false, cloudLiked: true, countFeed: false
  }
  expect(accountItemCapabilities(input)).toMatchObject({ canQueue: true, canAddToPlaylist: true, unlike: true })
  expect(accountItemCapabilities({ ...input, item: song('video', { video: true }) }))
    .toMatchObject({ track: false, canLike: false, canAddToPlaylist: false, canQueue: true })
  expect(accountItemCapabilities({ ...input, item: song('missing', { unavailable: true }) }).canQueue).toBe(false)
  const item: PersonalItem = { key: 'p', kind: 'playlist', title: '歌单', editable: true, resource: { kind: 'playlist', id: '42' } }
  expect(accountItemCapabilities({ ...input, item, adding: true }))
    .toMatchObject({ canChooseList: true, canManageList: false, canQueue: false, actionable: false })
  expect(accountItemCapabilities({ ...input, item, recheck: true }))
    .toMatchObject({ canChooseList: false, canManageList: false })
})
