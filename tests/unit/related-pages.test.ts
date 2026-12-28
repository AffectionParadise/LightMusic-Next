import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { publicInfo } from '../../src/main/library/library'
import { relatedTerm, songVideoTerm } from '../../src/shared/related'
import { profileTabs } from '../../src/shared/profiles'
import { pageable, sourcesFor } from '../../src/shared/catalogue'
import { sourcePage } from '../../src/services/providers'
import { artistInfo } from '../../src/services/catalogue/artistInfo'
import { remoteTrack } from '../../src/services/media/remote'
import { stream } from '../../src/services/online'
import { NotAvailable } from '../../src/services/media/mediaSources'
const sig = () => AbortSignal.timeout(5000)
function mock(f: (u: URL) => unknown) {
  const fn = vi.fn(async (input: string) => Response.json(f(new URL(input))))
  vi.stubGlobal('fetch', fn)
  return fn
}
afterEach(() => vi.unstubAllGlobals())
const songs = (source = 'NC', id = '11', page = 1) => discover('songVideosId', id, page, sig(), source)
const feed = (i: number) => ({
  resource: {
    mlogBaseData: { id: 'mlog' + i, originalTitle: ' ', text: '演出' + i, duration: 12000 },
    userProfile: { userId: 48, nickname: '剧场' }
  }
})
it('exposes the separate video action only on eligible tracks and rejects other sites and malformed IDs', async () => {
  const fn = mock(() => ({}))
  expect(sourcesFor('songVideosId')).toEqual(['NC', 'KG', 'QQ'])
  expect(pageable('KG', 'songVideosId')).toBe(false)
  const recording = remoteTrack('KG', '387156', '歌', '甲')[0]
  expect(songVideoTerm(publicInfo(recording))).toBe('')
  recording.remote!.kgMixId = '387156'
  const mix = publicInfo(recording)
  expect(songVideoTerm(mix)).toBe('387156')
  expect(songVideoTerm({ ...mix, resourceId: '123abc' })).toBe('')
  await expect(songs('KG', '123abc')).rejects.toThrow('id')
  expect(pageable('NC', 'songVideosId')).toBe(true)
  expect(pageable('QQ', 'songVideosId')).toBe(false)
  const t = publicInfo(remoteTrack('NC', 12, '歌', '甲')[0])
  expect(songVideoTerm(t)).toBe('12')
  expect(songVideoTerm({ ...t, video: true })).toBe('')
  expect(songVideoTerm({ ...t, programId: '99' })).toBe('')
  await expect(songs('BI')).rejects.toThrow('source')
  await expect(songs('QQ', '123%')).rejects.toThrow('id')
  await expect(songs('NC', '7h')).rejects.toThrow('id')
  await expect(discover('playlistSubscribersId', 'id', 1, sig(), 'NC')).rejects.toThrow('id')
  expect(fn).not.toHaveBeenCalled()
})
it('keeps Mlog, video and uploader identities distinct and pages deduplicated recommendations', async () => {
  const data = Array.from({ length: 31 }, (_, i) => feed(i))
  mock((u) => {
    if (u.pathname.endsWith('/feed/list')) return { code: 200, data: { feeds: [...data, feed(0), {}] } }
    if (u.pathname.endsWith('/convert/id')) return { code: 200, data: 'VID92' }
    if (u.pathname.endsWith('/allvideo/rcmd'))
      return {
        code: 200,
        data: [
          { vid: 'VID92', title: '原视频' },
          { vid: '531', title: '续集', creator: [{ userId: 7, userName: '乐队' }], durationms: 1500 }
        ]
      }
    throw Error('unexpected')
  })
  const first = await songs(),
    last = await songs('NC', '11', 2)
  expect(first.songs.length).toEqual(30)
  expect(first).toMatchObject({ total: 31, more: true })
  expect(last).toMatchObject({
    more: false,
    songs: [{ duration: 12, title: '演出30', video: true, remote: { mlogId: 'mlog30', videoType: 2 } }]
  })
  const item = last.songs[0]
  expect(await sourcePage(item, sig())).toBe('https://music.163.com/#/video?id=VID92')
  const t = publicInfo(item)
  expect(t.credits).toEqual([{ id: '48', name: '剧场' }])
  expect(relatedTerm(t)).toBe('video.mlog_mlog30')
  const result = await discover('related', relatedTerm(t), 1, sig(), 'NC')
  expect(result.songs).toMatchObject([{ title: '续集', duration: 1.5, video: true }])
  expect(relatedTerm(publicInfo(result.songs[0]))).toEqual('video.clip_531')
  expect(await sourcePage(result.songs[0], sig())).toContain('/video?id=531')
})
it('only falls back to the official MV on a successful empty feed and an identical song ID', async () => {
  let id = 19
  mock((u) =>
    u.pathname.endsWith('feed/list')
      ? { code: 200, data: { feeds: [] } }
      : u.pathname.endsWith('/mv/detail')
        ? { code: 200, data: { id: 99, name: '重演', duration: 67000 } }
        : { code: 200, songs: [{ id, mv: 99, name: 'MV' }] }
  )
  expect((await songs()).songs).toEqual([])
  id = 11
  expect((await songs()).songs).toMatchObject([
    { video: true, title: '重演', duration: 67, remote: { id: '99', videoType: 0 } }
  ])
  const fn = mock(() => ({ code: 403 }))
  await expect(songs()).rejects.toThrow('restricted')
  expect(fn).toHaveBeenCalledTimes(1)
})
it('never requests an unrelated video URL or a trial video for download', async () => {
  const t = remoteTrack('NC', 'test', 'concert', 'host', 'MV', 60, true)[0]
  for (const entry of [{ id: 'test', fee: 1 }, { id: 'other' }, { id: 'test', freeTrialInfo: {} }]) {
    const fn = mock(() => ({ code: 200, urls: [{ ...entry, url: 'https://vod.126.net/clip.mp4' }] }))
    await expect(stream(t, null, sig(), 720, 'download')).rejects.toBeInstanceOf(NotAvailable)
    expect(fn).toHaveBeenCalledTimes(1)
  }
})
it('matches QQ song mids before querying the numeric song service and uses the bound MV on empty feeds', async () => {
  let mid = 'SongMID',
    empty = false
  mock((u) => {
    const { req } = JSON.parse(u.searchParams.get('data')!)
    if (req.method === 'get_video_info_batch') {
      expect(req.param.vidlist).toEqual(['official'])
      return {
        code: 0,
        req: { code: 0, data: { official: { vid: 'official', name: '原曲 (KTV版)', duration: 255 } } }
      }
    }
    const info = req.method === 'get_song_detail_yqq'
    if (!info)
      expect(req).toMatchObject({
        module: 'MvService.MvInfoProServer',
        method: 'GetSongRelatedMv',
        param: { songid: 777, songtype: 1, lastmvid: 0, num: 10 }
      })
    return {
      code: 0,
      req: {
        code: 0,
        data: info
          ? { track_info: { id: 777, mid, name: '原曲', mv: { vid: 'official' } } }
          : {
              list: empty
                ? []
                : [{ vid: 'vidQQ', title: '现场', singers: [{ mid: 'singer', name: '乐队' }] }]
            }
      }
    }
  })
  expect((await songs('QQ', mid)).songs).toMatchObject([
    { title: '现场', remote: { id: 'vidQQ', credits: [{ id: 'singer', name: '乐队' }] } }
  ])
  empty = true
  expect((await songs('QQ', mid)).songs).toMatchObject([
    { title: '原曲 (KTV版)', duration: 255, remote: { id: 'official' } }
  ])
  mid = 'other'
  await expect(songs('QQ', 'SongMID')).rejects.toThrow('schema')
})
it('returns unique NC subscribers with the server paging decision and optional gender', async () => {
  mock(() => ({
    code: 200,
    more: false,
    total: 30,
    subscribers: [
      { userId: 3, nickname: '用户', gender: 2 },
      { userId: 3, nickname: '重复' },
      { userId: 'bad', nickname: '坏数据' }
    ]
  }))
  const r = await discover('playlistSubscribersId', '133', 1, sig(), 'NC')
  expect(r).toMatchObject({
    more: false,
    total: 30,
    items: [{ id: '3', kind: 'user', userStats: { gender: 'female' } }]
  })
  await expect(discover('playlistSubscribersId', '133', 1, sig(), 'QQ')).rejects.toThrow('source')
})
it.each(['userCreatedId', 'userSavedId', 'userRadiosId', 'userSubscriptionsId'] as const)(
  'distinguishes hidden ME %s from an empty list and a malformed response',
  async (kind) => {
    let info: Record<string, unknown> = { is_hidden: true }
    mock(() => ({ success: true, info }))
    const read = () => discover(kind, '42', 1, sig(), 'ME')
    await expect(read()).rejects.toThrow('restricted')
    info = { is_hidden: false, Datas: [], pagination: { count: 0 } }
    await expect(read()).resolves.toMatchObject({ items: [], more: false, total: 0 })
    info = { is_hidden: 'false' }
    await expect(read()).rejects.toThrow('schema')
  }
)
it('keeps organization IDs separate from actors and requests the server-sized page only once', async () => {
  mock((u) => {
    const kind = u.pathname.split('/').at(-1)!
    if (kind.startsWith('get'))
      return {
        success: true,
        info: { Datas: [{ id: 5, name: '名字' }], pagination: { p: 1, hasMore: false } }
      }
    expect(u.searchParams.get('organization_id')).toEqual('5')
    if (kind === 'profile') return { info: { organization: { id: 5, name: '社团名' } } }
    return {
      info: { [kind]: [{ id: 9, name: '声音' }], pagination: { page: 2, count: 41, page_size: 20 } }
    }
  })
  const list = await discover('singers', '', 1, sig(), 'ME')
  expect(list.items.map((x) => x.id)).toEqual(['5', 'org_5'])
  expect(profileTabs('ME', 'artistId', '5')).toEqual(['artistId'])
  expect(profileTabs('ME', 'artistId', 'org_5')).toHaveLength(3)
  expect((await artistInfo('ME', 'org_5', sig())).item.name).toEqual('社团名')
  for (const [kind, type] of [
    ['artistFansId', 'user'],
    ['artistPartnersId', 'artist'],
    ['artistId', 'radio']
  ] as const) {
    expect(await discover(kind, 'org_5', 2, sig(), 'ME')).toMatchObject({
      total: 41,
      more: true,
      items: [{ kind: type, id: '9' }]
    })
  }
  await expect(discover('artistFansId', '5', 1, sig(), 'ME')).rejects.toThrow('id')
})
it.each([
  ['userVideosId', 'pubdate'],
  ['userVideosPlayedId', 'click'],
  ['userVideosSavedId', 'stow']
] as const)('requests BI %s with matching author and page', async (kind, order) => {
  mock((u) => {
    if (u.pathname === '/x/web-interface/nav') {
      const image = 'https://i0.hdslb.com/' + 'a'.repeat(32) + '.png'
      return { data: { wbi_img: { img_url: image, sub_url: image } } }
    }
    expect(u.pathname).toBe('/x/space/wbi/arc/search')
    expect(u.searchParams.has('w_rid')).toBe(true)
    expect(u.searchParams.get('order')).toBe(order)
    expect(u.searchParams.get('pn')).toBe('2')
    return {
      code: 0,
      data: {
        page: { pn: 2, count: 90 },
        list: { vlist: [{ mid: 5, bvid: 'BV12345', title: '现场', length: '03:05' }] }
      }
    }
  })
  expect(await discover(kind, '5', 2, sig(), 'BI')).toMatchObject({
    more: true,
    songs: [{ duration: 185, video: true }]
  })
  await expect(discover(kind, '6', 2, sig(), 'BI')).rejects.toThrow('schema id')
})
it.each([
  ['radioId', '0'],
  ['radioDescId', '1']
] as const)('orders XM station episodes independently from user tracks %s', async (kind, order) => {
  mock((u) => {
    expect(u.searchParams.get('sort')).toEqual(order)
    expect(u.searchParams.get('pageNum')).toEqual('2')
    return {
      ret: 200,
      data: { trackTotalCount: 31, tracks: [{ trackId: 35, title: '节目', albumId: 11 }] }
    }
  })
  expect(await discover(kind, '11', 2, sig(), 'XM')).toMatchObject({
    more: false,
    total: 31,
    songs: [{ remote: { releaseId: 11 } }]
  })
  await expect(discover(kind, '12', 2, sig(), 'XM')).rejects.toThrow('schema id')
})
