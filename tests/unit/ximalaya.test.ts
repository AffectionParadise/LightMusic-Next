import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { program } from '../../src/services/sources/xm/podcast'
import { sitePage } from '../../src/services/sources/xm/search'
import { liveResponse, liveManifest } from '../../src/services/sources/xm/live'
import { fmPage, stationPage } from '../../src/services/sources/xm/fm'
import { playerWindow } from '../../src/services/sources/xm/episodes'
import { remoteTrack } from '../../src/services/media/remote'
import { publicInfo } from '../../src/main/library/library'
import { radioInput, radioLink } from '../../src/shared/radio'
import { canComment } from '../../src/shared/comments'
import { playCount, entityPlays } from '../../src/shared/playCount'
import { coverUrl } from '../../src/shared/picture'
import { currentEntity, detailTitle, profileTabs } from '../../src/shared/profiles'
import { pageable, supports } from '../../src/shared/catalogue'

const sig = () => AbortSignal.timeout(4000)
const reply = (data: unknown, ret = 200) => Response.json({ ret, data })
const url = 'https://live.ximalaya.com/public.m3u8'
const station = {
  id: 1011,
  name: 'FM 1',
  programScheduleId: 81,
  programName: '音乐',
  playUrl: { ts64: url }
}
const list = (n: number) =>
  '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-MEDIA-SEQUENCE:' +
  n +
  '\n' +
  [n, n + 1]
    .map((i) => '#EXTINF:7,\nhttps://broadcast.tx.xmcdn.com/' + i + '.ts?private=example\n')
    .join('')
const segments = (s: string) =>
  s
    .split('\n')
    .filter((t) => t.includes('.ts?'))
    .map((t) => t.split('?')[0])
afterEach(() => vi.unstubAllGlobals())

it('keeps Ximalaya host views on the same profile with one direct recommendation request', async () => {
  const tabs = profileTabs('XM', 'userId')
  expect(tabs.map((kind) => detailTitle(kind, 'XM', false))).toEqual([
    '声音升序',
    '声音降序',
    '专辑',
    '订阅',
    '关注',
    '粉丝',
    '相关推荐'
  ])
  for (const kind of tabs) {
    expect(profileTabs('XM', kind)).toEqual(tabs)
    expect(
      currentEntity({ source: 'XM', kind, name: '主播', term: '47581300' }, 'XM', 'user', '47581300')
    ).toBe(true)
    expect(pageable('XM', kind)).toBe(kind !== 'userRecommendedId')
  }
  expect(supports('NC', 'userRecommendedId')).toBe(false)
  expect(detailTitle('userRadiosId', 'NC', false)).toBe('电台')
  expect(detailTitle('radioId', 'XM', false)).toBe('升序')
  const album = { albumId: 42, albumTitle: '示例专辑', albumUserNickName: '主播' }
  const fetch = vi.fn(async (_url: string) => reply({ ranks: [album, album] }))
  vi.stubGlobal('fetch', fetch)
  const r = await discover('userRecommendedId', '47581300', 1, sig(), 'XM')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(String(fetch.mock.calls[0][0])).toContain(
    'rank/user/recommend/album?clusterTypeId=12&count=10&uid=47581300'
  )
  expect(r.items).toMatchObject([{ id: '42', source: 'XM', kind: 'radio', name: '示例专辑' }])
  expect(r.more).toBe(false)
  expect(r.xm?.groups).toBeUndefined()
  await expect(discover('userRecommendedId', '47581300_rec', 1, sig(), 'XM')).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('keeps empty, private and restricted host responses distinct from navigation', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply({ ranks: [] }))
    .mockResolvedValueOnce(reply({ riskLevel: 1 }))
    .mockResolvedValueOnce(
      reply({
        uid: 17,
        subscriptionPageInfo: { privateSub: true, subscribeInfoList: [{ albumId: 4, title: 'Private' }] }
      })
    )
  vi.stubGlobal('fetch', fetch)
  expect(await discover('userRecommendedId', '17', 1, sig(), 'XM')).toMatchObject({
    items: [],
    more: false
  })
  await expect(discover('userRecommendedId', '17', 1, sig(), 'XM')).rejects.toThrow('restricted')
  const legacy = await discover('xmHost', '17_sub', 1, sig(), 'XM')
  expect(legacy.items).toHaveLength(0)
  expect(legacy.xm?.groups).toBeUndefined()
})

it('keeps same-number FM and album identities distinct throughout navigation and playback', async () => {
  expect(radioInput('https://www.ximalaya.com/radio/1011?tracking=abc', 'NC')).toEqual({
    source: 'XM',
    id: 'fm_1011'
  })
  expect(radioLink('XM', 'fm_1011')).toBe('https://www.ximalaya.com/radio/1011')
  expect(radioLink('XM', '1011')).toBe('https://www.ximalaya.com/album/1011')
  expect(radioLink('XM', 'fm_0')).toBeUndefined()
  expect(radioInput('https://www.ximalaya.com.evil.test/radio/1011', 'XM')).toBeUndefined()
  expect(profileTabs('XM', 'radioId', 'fm_1011')).toEqual([])
  const row = {
    programScheduleId: 81,
    programName: '节目',
    startTime: '00:00',
    endTime: '08:30',
    listenBackUrl: 'private'
  }
  vi.stubGlobal('fetch', async (u: string) =>
    u.includes('Schedules')
      ? Response.json({
          ret: '0000',
          result: {
            todaySchedules: [
              row,
              row,
              { ...row, programScheduleId: 82 },
              { ...row, programScheduleId: 83, startTime: '33:11' }
            ]
          }
        })
      : reply(station, 0)
  )
  const data = await discover('radioId', 'fm_1011', 1, sig(), 'XM')
  expect(data.xm?.station?.days[1].map((t) => t.id)).toEqual(['81', '82'])
  expect(JSON.stringify(data)).not.toMatch(/private|playUrl|live\.ximalaya/)
  const t = publicInfo(data.songs[0])
  expect(t).toMatchObject({ resourceId: 'fm_1011', format: 'M3U8', duration: 0, noDownload: true })
  expect(t.id).not.toBe(remoteTrack('XM', 1011, 'other', '')[0].id)
  expect(canComment(t)).toBe(false)
  expect(canComment({ source: 'XM', kind: 'radio', id: 'fm_1011', name: 'FM', by: '' })).toBe(false)
})
it('rejects malformed locations, mismatched stations, filters and page numbers', async () => {
  const fetch = vi.fn(async () =>
    reply({ id: 966, name: 'wrong', pageNum: 1, pageSize: 30, radios: [{ ...station, categoryId: 5 }] }, 0)
  )
  vi.stubGlobal('fetch', fetch)
  const ctx = { kind: 'xmFm' as const, term: '&locationId=1', signal: sig(), page: 1, source: 'XM' }
  await expect(fmPage(ctx)).rejects.toThrow('id')
  expect(fetch).not.toHaveBeenCalled()
  await expect(stationPage({ ...ctx, term: 'fm_1011' })).rejects.toThrow('schema id')
  await expect(fmPage({ ...ctx, term: '14_0_0' })).rejects.toThrow('category')
  await expect(fmPage({ ...ctx, term: '', page: 2 })).rejects.toThrow('page')
})
it('retains overlapping HLS sequence URIs but isolates each station and session', async () => {
  const first = liveManifest(list(44), url, 'a:1', '1')
  const second = liveManifest(list(45), url, 'a:1', '1')
  expect(segments(first)[1]).toBe(segments(second)[0])
  expect(segments(first)[1]).not.toBe(segments(liveManifest(list(45), url, 'a:2', '2'))[0])
  expect(first).not.toMatch(/private|https?:|xmcdn/)
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const t = remoteTrack('XM', 'fm_1011', 'radio', 'FM')[0]
  await expect(liveResponse(t, segments(first)[1], '2', sig())).rejects.toThrow('id')
  expect(fetch).not.toHaveBeenCalled()
})
it('rejects nested media, external keys, redirects to arbitrary hosts and non-TS bodies', async () => {
  for (const invalid of [
    'https://broadcast.tx.xmcdn.com.evil.test/1.ts',
    'https://user@broadcast.tx.xmcdn.com/1.ts',
    'https://live.ximalaya.com/x.m3u8',
    'http://127.0.0.1/1.ts',
    '#EXT-X-KEY:METHOD=AES-128,URI="x"'
  ]) {
    expect(() => liveManifest(list(123).replace(/^https:.*$/m, invalid), url, 'z', '5')).toThrow()
  }
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(station, 0))
    .mockResolvedValueOnce(new Response(list(2)))
    .mockResolvedValueOnce(new Response('<html>'))
  vi.stubGlobal('fetch', fetch)
  const t = remoteTrack('XM', 'fm_966', 'FM', '')[0]
  await expect(liveResponse(t, 'index.m3u8', '9', sig())).rejects.toThrow('schema id')
  fetch
    .mockReset()
    .mockResolvedValueOnce(reply(station, 0))
    .mockResolvedValueOnce(new Response(list(2)))
    .mockResolvedValueOnce(new Response('<html>'))
  const fm = remoteTrack('XM', 'fm_1011', 'FM', '')[0]
  const index = await liveResponse(fm, 'index.m3u8', '5', sig())
  expect(index.headers.get('Cache-Control')).toBe('no-store')
  expect(fetch.mock.calls[1][1].redirect).toBe('error')
  await expect(liveResponse(fm, segments(await index.text())[0], '5', sig())).rejects.toThrow('media')
})
it('resolves the cold host by UID only, preserves valid metadata on ancillary failure', async () => {
  let uid = 12
  vi.stubGlobal('fetch', async (u: string) =>
    u.includes('/user/basic')
      ? reply({ uid, nickName: '主播' })
      : reply({
          trackInfo: { trackId: 100, title: '节目', duration: 120, anchorUid: 12 },
          albumInfo: { albumId: 11, title: '专辑' }
        })
  )
  expect((await program('100', sig()))[0].remote?.credits).toEqual([{ id: 12, name: '主播' }])
  uid = 13
  expect((await program('100', sig()))[0].artist).toBe('')
  await expect(program('200', sig())).rejects.toThrow()
})
it('uses scoped counts and relative images, handles SEO pages without trusting totalPage', async () => {
  expect(entityPlays('XM', 'radio', { play: 5 })).toBe(5)
  expect(entityPlays('XM', 'radio', { albumPlayCount: '2万' })).toBe(playCount('2万'))
  expect(entityPlays('ME', 'radio', { play: 5 })).toBeUndefined()
  expect(coverUrl('XM', '/group23/a.jpg')).toBe('https://imagev2.xmcdn.com/group23/a.jpg')
  expect(coverUrl('XM', '/group23/../a.jpg')).not.toContain('https:')
  vi.stubGlobal('fetch', async () =>
    reply({
      track: { currentPage: 2, pageSize: 30, total: 65, totalPage: 1, docs: [{ id: 9 }, { id: 9 }] }
    })
  )
  expect((await sitePage('track', 'x', 2, sig())).docs).toHaveLength(1)
  await expect(sitePage('track', 'x', 1, sig())).rejects.toThrow('page')
})
it('uses actual neighboring episodes as page links and rejects cross-album windows', async () => {
  let albumId = 52
  vi.stubGlobal('fetch', async (u: string) => {
    if (u.includes('simple?'))
      return reply({
        albumId: 52,
        albumPageMainInfo: { isPaid: false, isPublic: true, anchorUid: 5, anchorName: '主播' }
      })
    if (u.includes('albumInfo?')) return reply({ albumId: 52, lastUptrackId: 7, trackCount: 200 })
    if (u.includes('show?'))
      return reply({
        albumId: 52,
        pageNum: 1,
        pageSize: 30,
        sort: 1,
        tracksAudioPlay: [7, 6].map((trackId) => ({ trackId, trackName: '声音', anchorId: 5, albumId }))
      })
    return reply(
      [7, 6, 10].map((id) => ({ id, trackInfo: { id, albumId }, statCountInfo: { id, playCount: 55 } })),
      0
    )
  })
  const r = await playerWindow('52', true, sig())
  expect(r.xm?.partial).toMatchObject({ page: 1, count: 200, next: '52_1_10' })
  expect(r.more).toBe(false)
  expect(r.total).toBeUndefined()
  expect(r.songs[0].remote?.playCount).toBe(55)
  albumId = 22
  await expect(playerWindow('52', true, sig())).rejects.toThrow('schema id')
})

it('keeps the visible parent ID for duplicate category labels and sends the actual metadata name', async () => {
  const fetch = vi.fn(async (raw: string) => {
    const url = new URL(raw)
    if (url.pathname.endsWith('allCategory')) return reply({ categories: [{ id: 2, title: '音乐' }] })
    if (url.pathname.endsWith('metadata/info'))
      return reply({
        metadata: [
          {
            metadataValues: [
              {
                id: 811307,
                displayName: '课程引导',
                metadataValues: [{ id: 100, displayName: '课程引导' }]
              }
            ]
          }
        ]
      })
    expect(url.searchParams.get('metadataValues')).toEqual('课程引导')
    return reply({ pageNum: 1, pageSize: 30, total: 0, albums: [] })
  })
  vi.stubGlobal('fetch', fetch)
  const r = await discover('xmCategory', '2_811307', 1, sig(), 'XM')
  expect(r.xm?.groups?.[1]?.selected).toBe('2_811307')
  expect(r.xm?.groups?.[1]?.options.map((t) => t.term)).toEqual(['2', '2_811307'])
})
it('re-resolves a failed public station and rejects stale segments', async () => {
  const t = remoteTrack('XM', 'fm_1011', 'FM', '')[0]
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(station, 0))
    .mockResolvedValueOnce(new Response(list(3)))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(reply(station, 0))
    .mockResolvedValueOnce(new Response(list(4)))
  vi.stubGlobal('fetch', fetch)
  const r = await liveResponse(t, 'index.m3u8', '300', sig())
  const token = segments(await r.text())[1]
  await expect(liveResponse(t, token, '300', sig())).rejects.toThrow('HTTP 503')
  await expect(liveResponse(t, token, '301', sig())).rejects.toThrow('id')
  const refreshed = await liveResponse(t, 'index.m3u8', '300', sig())
  expect(segments(await refreshed.text())[0]).toBe(token)
  expect(fetch.mock.calls.filter(([url]) => url.includes('v1/radio?'))).toHaveLength(2)
})

it('uses the visible comment page boundary and deduplicates XM threads by stable ID', async () => {
  const rows = [
    { id: 11, nickname: 'A', content: 'first' },
    { commentId: 11, nickname: 'A', content: 'first' },
    { commentId: 22, nickname: 'B', content: 'second' }
  ]
  vi.stubGlobal('fetch', async () => reply({ comments: { list: rows, maxPageId: 1, pageId: 1, totalCount: 390 } }, 0))
  const page = await discover('comments', 'new.radio.123', 1, sig(), 'XM')
  expect(page.threads?.map(t => t.id)).toEqual(['11','22'])
  expect(page.more).toBe(false)
  await expect(discover('comments', 'new.radio.123', 2, sig(), 'XM')).rejects.toThrow('schema page')
})

it('uses verified latest episodes only for empty XM categories and keeps the category order', async () => {
  const fetch = vi.fn(async (raw: string) => {
    const u = new URL(raw)
    if (u.pathname.endsWith('allCategory')) return reply({ categories: [{ id: 2, title: '音乐' }] })
    if (u.pathname.endsWith('/search/track'))
      return Response.json({ code: 0, data: { trackInfos: [], total: 0 } })
    if (u.pathname.endsWith('/category/v2/albums')) {
      expect(u.searchParams.get('sort')).toBe('2')
      expect(u.searchParams.get('categoryId')).toBe('2')
      return reply({
        pageNum: 1,
        pageSize: 9,
        total: 3,
        albums: [
          {
            albumId: 41,
            id: 43,
            title: '专辑',
            albumTitle: '钢琴',
            albumUserNickName: '作者',
            anchorId: 6,
            playCount: 998
          },
          { albumId: 42 },
          { albumId: 43 }
        ]
      })
    }
    const id = Number(u.searchParams.get('albumId'))
    return reply({ albumId: id === 42 ? 88 : id, lastUptrackId: id + 100, trackTitle: '单期' + id })
  })
  vi.stubGlobal('fetch', fetch)
  const r = await discover('xmLatest', '2', 1, sig(), 'XM')
  expect(r.songs.map((t) => t.title)).toEqual(['单期41', '单期43'])
  expect(String(r.songs[0].remote?.releaseId)).toBe('41')
  expect(r.songs[0].remote?.playCount).toBeUndefined()
  expect(r.xm).toMatchObject({ latestByAlbum: true, missingUpdates: 1 })
  expect(r.more).toBe(false)
  await expect(discover('xmLatest', '2', 2, sig(), 'XM')).rejects.toThrow('schema page')
})

it('keeps the original XM index for populated categories and empty global results', async () => {
  const fetch = vi.fn(async (raw: string) => {
    const u = new URL(raw)
    if (u.pathname.endsWith('allCategory')) return reply({ categories: [{ id: 2, title: '音乐' }] })
    const trackInfos =
      u.searchParams.get('categoryId') === '2' ? [{ trackId: 8, trackTitle: '原始声音' }] : []
    return Response.json({ code: 0, data: { trackInfos, total: trackInfos.length } })
  })
  vi.stubGlobal('fetch', fetch)
  // Test two cold reads, independent of the category menu primed by other tests.
  const now = Date.now() + 300001
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    const r = await discover('xmLatest', '2', 1, sig(), 'XM')
    expect(r.songs.map((t) => t.title)).toEqual(['原始声音'])
    expect(r.xm?.latestByAlbum).toBeUndefined()
    clock.mockReturnValue(now + 300001)
    expect((await discover('xmLatest', '', 1, sig(), 'XM')).songs).toEqual([])
    const requests = fetch.mock.calls.map(([raw]) => new URL(raw))
    expect(requests.filter((u) => u.pathname.endsWith('/allCategory'))).toHaveLength(2)
    const tracks = requests.filter((u) => u.pathname.endsWith('/search/track'))
    expect(tracks.map((u) => u.searchParams.get('categoryId'))).toEqual(['2', ''])
    expect(fetch).toHaveBeenCalledTimes(4)
  } finally {
    clock.mockRestore()
  }
})
