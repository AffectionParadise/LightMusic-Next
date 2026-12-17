import { afterEach, it, expect, vi } from 'vitest'
import { playlistLink, playlistInput, validPlaylistId } from '../../src/shared/playlist'
import { resolveMedia } from '../../src/services/media/mediaSources'
import { playbackRestricted } from '../../src/shared/access'
import { remoteTrack } from '../../src/services/media/remote'
import { playlistInfo } from '../../src/services/catalogue/playlistInfo'
import { playlistPage } from '../../src/services/catalogue/catalogue'
import { discover } from '../../src/services/catalogue/discover'
const sig = () => AbortSignal.timeout(3000)
afterEach(() => vi.unstubAllGlobals())
it.each(['NC', 'KG', 'QQ', 'KW', 'BI', 'FS', 'MG'])(
  'accepts only the canonical %s playlist route and drops tracking fields',
  (source) => {
    const id = source === 'FS' ? '1_a9' : '123'
    const url = playlistLink(source, id)!
    expect(playlistInput(url, 'NC')).toEqual({ source, id })
    expect(playlistInput(url + (url.includes('?') ? '&' : '?') + 'token=ignored', 'QQ')).toEqual({
      source,
      id
    })
  }
)
it('normalizes mobile links, preserves long IDs and rejects unsafe locations', () => {
  expect(playlistInput('https://y.qq.com/n2/m/share/details/taoge?id=55&share=private', 'NC')).toEqual({
    source: 'QQ',
    id: '55'
  })
  expect(playlistInput('7103425966566803470', 'QS')).toEqual({ source: 'QS', id: '7103425966566803470' })
  expect(playlistInput('https://music.91q.com/tracklist/AA_902', 'QQ')).toEqual({
    source: 'QI',
    id: 'AA_902'
  })
  for (const u of [
    'javascript:alert(1)',
    'https://a@music.163.com/playlist?id=1',
    'https://music.163.com:85/playlist?id=1',
    'https://music.163.com.example/playlist?id=1',
    'https://music.163.com/#//bad.test/playlist?id=1',
    'https://music.163.com/playlist?id=1%26x%3D2',
    'https://www.bilibili.com/audio/au2',
    'https://music.163.com/song?id=1'
  ])
    expect(playlistInput(u, 'NC')).toBeUndefined()
  expect(validPlaylistId('QQ', '9007199254740993')).toBe(false)
  expect(validPlaylistId('FS', '../234_123')).toBe(false)
  expect(validPlaylistId('ALL', '1')).toBe(false)
})
const title = '晚风',
  id = '123'
const data = { id, title, name: title }
const cases: [string, unknown][] = [
  ['NC', { code: 200, playlist: { ...data, trackCount: 31 } }],
  ['KG', { status: 1, data: { specialid: id, specialname: title, songcount: '31' } }],
  ['QQ', { code: 0, req: { code: 0, data: { dirinfo: { ...data, songnum: 31 } } } }],
  ['KW', { ...data, total: '31' }],
  ['MG', { resource: [{ ...data, musicListId: id, musicNum: 31 }] }],
  ['BI', { data: { ...data, menuId: id, snum: 31 } }],
  ['FS', '<title>晚风 - 歌手的歌单 - 5sing音乐</title><span class="number">（31）</span>'],
  ['QS', { playlist: { ...data, count_tracks: 31 } }],
  ['QI', { errno: 22000, data: { ...data, trackCount: 31 } }],
  ['ME', { info: { album: { ...data, music_count: 31 } } }]
]
it.each(cases)('maps %s details from the provider without leaking the request', async (source, row) => {
  const ref = source === 'FS' ? '33_abc' : id
  vi.stubGlobal('fetch', async () => (typeof row === 'string' ? new Response(row) : Response.json(row)))
  expect(await playlistInfo(source, ref, sig())).toMatchObject({
    item: { kind: 'playlist', id: ref, name: title, source },
    tracks: 31
  })
})
it('strips untrusted markup, deduplicates tags, handles private, aborted and mismatched results', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        code: 200,
        playlist: {
          ...data,
          creator: { nickname: '某人', userId: 'abc' },
          description: '<style>bad</style>简介：回家<br>晚安<script>bad</script>',
          tags: ['轻松', '轻松', '古风'],
          playCount: 0,
          coverImgUrl: 'https://invalid.example/a.png'
        }
      })
    )
    .mockResolvedValueOnce(Response.json({ code: 200, playlist: { ...data, id: 456 } }))
    .mockResolvedValueOnce(Response.json({ info: { album: { ...data, is_private: 1 } } }))
  vi.stubGlobal('fetch', request)
  const summary = await playlistInfo('NC', id, sig())
  expect(summary).toMatchObject({
    plays: 0,
    ownerId: 'abc',
    tags: ['轻松', '古风'],
    description: '回家\n晚安'
  })
  expect(summary.item.image).toBeUndefined()
  await expect(playlistInfo('NC', id, sig())).rejects.toThrow('schema')
  await expect(playlistInfo('ME', id, sig())).rejects.toThrow('restricted')
  await expect(playlistInfo('NC', '1&bad=x', sig())).rejects.toThrow('id')
  await expect(playlistInfo('NC', id, AbortSignal.abort())).rejects.toThrow()
  expect(request).toHaveBeenCalledTimes(3)
})
it.each(['FS', 'ME', 'QS'])(
  'slices full %s playlists once and preserves repeated songs',
  async (source) => {
    const list = Array.from({ length: 32 }, (_, i) => ({ id: i === 31 ? 1 : i + 1, name: '曲目' + i }))
    const html =
      list
        .map(
          (t) =>
            '<li class="p_rel"><div class="s_title"><a href="/yc/' +
            t.id +
            '.html">' +
            t.name +
            '</a></div></li>'
        )
        .join('') + '<a href="/fc/42.html">推荐</a>'
    vi.stubGlobal('fetch', async () =>
      source === 'FS'
        ? new Response(html)
        : Response.json(
            source === 'ME' ? { success: true, info: { sounds: list } } : { status_code: 0, tracks: list }
          )
    )
    const page = (n: number) => discover('playlistId', source === 'FS' ? '3_ab' : id, n, sig(), source)
    expect(await page(1)).toMatchObject({ total: 32, more: true })
    const second = await page(2)
    expect(second.songs.map((t) => t.title)).toEqual(['曲目30', '曲目31'])
    expect(second.more).toBe(false)
    expect((await page(3)).songs).toEqual([])
  }
)
it('keeps KG global IDs separate from numeric IDs and handles denied legacy requests', async () => {
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.pathname.endsWith('/info_v2')) {
      expect(u.searchParams.get('global_specialid')).toBe('AbC123')
      return Response.json({ status: 1, data: { global_specialid: 'AbC123', specialid: 0 } })
    }
    expect(u.searchParams.get('global_collection_id')).toBe('AbC123')
    return Response.json({
      status: 1,
      data: {
        count: 31,
        info: [
          {
            mixsongid: 12,
            name: '回声',
            authors: [{ id: 1, name: '某人' }],
            albuminfo: { id: 8, name: '测试' },
            timelen: 234000
          }
        ]
      }
    })
  })
  const page = await discover('playlistId', 'AbC123', 2, sig(), 'KG')
  expect(page.more).toBe(false)
  expect(page.songs[0]).toMatchObject({ artist: '某人', title: '回声', album: '测试', duration: 234 })
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.pathname.endsWith('/info_v2'))
      return Response.json({ status: 1, data: { global_specialid: 'AbC123', specialid: 654 } })
    expect(u.searchParams.get('specialid')).toBe('654')
    return Response.json({
      status: 1,
      data: { total: 1, info: [{ hash: 'a'.repeat(32), filename: '歌手 - 示例' }] }
    })
  })
  expect((await discover('playlistId', 'AbC123', 1, sig(), 'KG')).songs[0].title).toBe('示例')
  vi.stubGlobal('fetch', async () => Response.json({ status: 0, error_code: 20010 }))
  await expect(discover('playlistId', 'AbC123', 1, sig(), 'KG')).rejects.toThrow('restricted')
})
it('uses the low quality tier when only the higher tiers are paid', () => {
  for (const [source, mask, blocked] of [
    ['KW', '1111', true],
    ['KW', '1100', false],
    ['KW', '0000', false],
    ['QQ', '1', true],
    ['QQ', '0', false]
  ] as const) {
    const t = remoteTrack(source, 123, '示例', '歌手')[0]
    t.remote!.payPlay = mask
    t.remote!.payDown = 1
    expect(playbackRestricted(t)).toBe(blocked)
  }
})
it('honors a KG throttle across queue and quality changes and permits a later retry', async () => {
  const t = remoteTrack('KG', 1, '示例', '歌手')[0]
  Object.assign(t.remote!, { hash: 'a'.repeat(32), hqHash: 'b'.repeat(32) })
  const fetcher = vi.fn(async () => Response.json({ status: 0, errcode: 1002 }))
  vi.stubGlobal('fetch', fetcher)
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    await expect(resolveMedia(t, sig(), 320000, 'play')).rejects.toThrow('HTTP 429')
    await expect(resolveMedia(t, sig(), 128000, 'download')).rejects.toThrow('HTTP 429')
    expect(fetcher).toHaveBeenCalledTimes(1)
    clock.mockReturnValue(now + 61000)
    fetcher.mockImplementation(async () =>
      Response.json({ status: 1, url: 'https://cdn.kugou.com/song.mp3' })
    )
    expect(await resolveMedia(t, sig(), 128000, 'play')).toContain('song.mp3')
    expect(fetcher).toHaveBeenCalledTimes(2)
  } finally {
    clock.mockRestore()
  }
})
it('distinguishes a full final page from an unknown result count', () => {
  const rows = { items: [], songs: [] }
  expect(playlistPage(rows, 2, 60, 30)).toMatchObject({ total: 60, more: false })
  expect(playlistPage(rows, 2, 61, 30)).toMatchObject({ total: 61, more: true })
  expect(playlistPage(rows, 2, 0, 30)).toEqual({ ...rows, more: true })
})
