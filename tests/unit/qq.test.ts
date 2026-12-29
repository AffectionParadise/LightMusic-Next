import { afterEach, expect, it, vi } from 'vitest'
import { picture, qqSong, type Row } from '../../src/services/catalogue/catalogue'
import { comments } from '../../src/services/catalogue/comments'
import { discover, type Kind } from '../../src/services/catalogue/discover'
import { playlistInfo } from '../../src/services/catalogue/playlistInfo'
import { clearTagCache } from '../../src/services/catalogue/recommendationTags'
import { enrich, qqDetail, qqReference } from '../../src/services/catalogue/qqTracks'
import { sheetImage, sheets } from '../../src/services/catalogue/sheets'
import { qqMediaId } from '../../src/services/media/mediaRequests'
import { resolveMedia, NotAvailable } from '../../src/services/media/mediaSources'
import { lyrics } from '../../src/services/sources/qq/lyrics'

const signal = () => new AbortController().signal
const page = (kind: Kind, id: string) => discover(kind, id, 1, signal(), 'QQ')
const song = (id = 99, mid = 'testMid') => ({
  id,
  mid,
  title: '原曲',
  interval: 200,
  singer: [{ name: '甲', mid: 'singer' }],
  album: { id: 8220, mid: 'albumMID', name: '首张' },
  file: { media_mid: 'audioMID' }
})
function mock(read: (method: string, query: Row) => unknown) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
    const url = new URL(input)
    const data = options.body || url.searchParams.get('data')
    const { method, param } = data ? JSON.parse(String(data)).req : { method: url.pathname, param: {} }
    calls.push(method)
    const result = read(method, param)
    return result instanceof Response ? result : Response.json({ code: 0, req: { code: 0, data: result } })
  })
  return calls
}
afterEach(() => vi.unstubAllGlobals())

it('keeps QQ playlist artwork from both halves of recommendations, hot lists and the feed', async () => {
  const path = '/music_cover/Ab3_xyz-9/600'
  const cover = 'http://p.qpic.cn' + path + '?123456'
  const expected = 'https://qpic.y.qq.com' + path
  mock((method) => {
    if (method === 'get_hot_recommend')
      return { v_hot: [{ content_id: 1, title: '精选', cover }] }
    if (method === 'GetRecommendFeed')
      return { List: [{ Playlist: { basic: { tid: 3, title: '更多', cover: { big_url: cover } } } }] }
    return {
      v_playlist: [{ tid: 2, title: '广场', cover_url_big: cover, cover_url_medium: '//p.qpic.cn' + path }]
    }
  })
  expect((await page('recommended', '')).items).toMatchObject([
    { id: '1', image: expected },
    { id: '2', image: expected }
  ])
  expect((await page('hot', '')).items).toMatchObject([{ id: '2', image: expected }])
  expect((await page('qqFeed', '')).items).toMatchObject([{ id: '3', image: expected }])
})

it('reads nested QQ category covers and falls back to the next valid size per playlist', async ({ onTestFinished }) => {
  onTestFinished(clearTagCache)
  const big = 'https://music-file.y.qq.com/songlist/u/large.jpg'
  const medium = 'https://qpic.y.qq.com/music_cover/medium/600'
  const fallback = 'https://qpic.y.qq.com/music_cover/default/300'
  const small = 'https://qpic.y.qq.com/music_cover/small/150'
  const invalid = 'https://example.org/not-qq.jpg'
  const covers = [
    { big_url: big, medium_url: medium },
    { big_url: invalid, medium_url: medium },
    { default_url: fallback, small_url: small },
    { small_url: small },
    { big_url: invalid, layerUrl: big }
  ]
  mock((method) => {
    if (method === 'get_all_categories') return { v_group: [{ v_item: [{ name: '流行', id: 3152 }] }] }
    return {
      content: {
        v_item: covers.map((cover, i) => ({ basic: { tid: i + 1, title: '歌单' + i, cover } }))
      }
    }
  })
  for (const kind of ['recommended', 'hot', 'byTag'] as const) {
    const { items } = await page(kind, '流行')
    expect(items.map((item) => item.image)).toEqual([big, medium, fallback, small, undefined])
  }
})

it('only maps QQ music cover paths and retains the normal picture checks', () => {
  const path = '/music_cover/abc123/300'
  const expected = 'https://qpic.y.qq.com' + path
  expect(picture('//p.qpic.cn' + path + '?123#fragment')).toBe(expected)
  expect(picture(expected)).toBe(expected)
  for (const url of [
    'https://p.qpic.cn/other/abc123/300',
    'https://p.qpic.cn/music_cover/abc123/300/more',
    'https://p.qpic.cn/music_cover/abc123%2Fextra/300',
    'https://p.qpic.cn.invalid' + path,
    'https://other.qpic.cn' + path,
    'https://user@p.qpic.cn' + path,
    'https://p.qpic.cn:8080' + path,
    'ftp://p.qpic.cn' + path
  ])
    expect(picture(url)).toBeUndefined()
})

it('repairs sparse rows by identity, never by position, and preserves the original local identity and title', async () => {
  const calls = mock((_, p) => ({
    tracks: p.ids ? [song(3, 'mid3'), song(1, 'mid1')] : [song(12, 'songAA'), song(99, 'other')]
  }))
  const tracks = [1, 2, 3, 1].map((id) => qqSong({ id, title: '我的标题' })[0])
  tracks.push(qqSong({ id: 99, mid: 'songAA', title: '同名' })[0])
  const ids = tracks.map((t) => t.id)
  await enrich(tracks, signal())
  expect(calls).toEqual(['CgiGetTrackInfo', 'CgiGetTrackInfo'])
  expect(tracks.map((t) => t.id)).toEqual(ids)
  expect(tracks.map((t) => t.remote?.id)).toEqual(['mid1', '2', 'mid3', 'mid1', 'songAA'])
  expect(tracks[0]).toMatchObject({
    title: '我的标题',
    album: '首张',
    artist: '甲',
    duration: 200,
    remote: { mediaMid: 'audioMID' }
  })
  expect(tracks[4].remote?.mediaMid).toBeUndefined()
})
it('cancels before lookup and coalesces pending lookups without sharing identity checks', async () => {
  const calls = mock(() => ({ track_info: song() }))
  const s = signal()
  await expect(enrich([qqSong(song())[0]], AbortSignal.abort())).rejects.toThrow()
  const good = qqDetail('testMid', s, 99),
    bad = qqDetail('testMid', s, 12)
  await expect(bad).rejects.toThrow('schema id')
  expect((await good).track.id).toBe(99)
  expect(calls).toHaveLength(1)
})
it.each([
  [55, 'testMid'],
  [99, 'otherMid']
])('rejects mismatched detail %s %s before media, lyrics or metadata can use it', async (id, mid) => {
  const calls = mock(() => ({ track_info: song(id, mid) }))
  await expect(qqMediaId('testMid', signal(), 99)).rejects.toThrow('schema id')
  await expect(lyrics(qqSong(song())[0], signal())).rejects.toThrow('schema id')
  expect(calls).toEqual(['get_song_detail_yqq', 'get_song_detail_yqq'])
})
it('checks the ID again on the plain lyric fallback', async () => {
  mock((method) =>
    method === 'GetPlayLyricInfo'
      ? { songID: 55, lyric: Buffer.from('[00:01]另一首').toString('base64') }
      : new Response(null, { status: 503 })
  )
  await expect(lyrics(qqSong(song())[0], signal())).rejects.toThrow('schema id')
})
it.each([104003, 104004, 104013, '104004', 999])(
  'stops on explicit result %s with or without a URL',
  async (result) => {
    for (const purl of ['', 'example.mp3']) {
      const calls = mock(() => ({
        sip: ['https://isure.stream.qqmusic.qq.com/'],
        midurlinfo: [{ songmid: 'testMid', result, purl }]
      }))
      await expect(resolveMedia(qqSong(song())[0], signal(), 320000, 'play')).rejects.toBeInstanceOf(
        NotAvailable
      )
      expect(calls).toEqual(['CgiGetVkey'])
    }
  }
)
it('distinguishes a valid empty address from a trial or a different recording', async () => {
  let n = 0
  const calls = mock(() => ({
    midurlinfo: [
      { songmid: 'testMid', result: 0, purl: ++n === 1 ? '' : 'example.mp3', is_trial: n === 2 ? 1 : 0 }
    ]
  }))
  await expect(resolveMedia(qqSong(song())[0], signal(), 320000, 'play')).rejects.toBeInstanceOf(
    NotAvailable
  )
  expect(calls).toEqual(['CgiGetVkey', 'CgiGetVkey'])
})
it('requests a numeric album by albumId and rejects a different album', async () => {
  const params: Row[] = []
  mock((_, p) => {
    params.push(p)
    return { songList: [{ songInfo: song() }], totalNum: 1 }
  })
  await expect(page('albumId', '8221')).rejects.toThrow('schema id')
  expect(params.every((p) => p.albumId === 8221 && !p.albumMid)).toBe(true)
})
it('keeps available songs when QQ explicitly excludes unavailable entries on a complete final page', async () => {
  const data = {
    dirinfo: { id: 7, songnum: 31 }, total_song_num: 31, hasmore: 0,
    songlist: [song()], filtered_song: [111, 222], filter_song_num: 0
  }
  mock(() => data)
  const result = await discover('playlistId', '7', 2, signal(), 'QQ')
  expect(result).toMatchObject({ total: 33, more: false })
  expect(result.songs).toHaveLength(1)
  data.hasmore = 1
  await expect(discover('playlistId', '7', 2, signal(), 'QQ')).rejects.toThrow()
})
it('advances past only the exact filtered slots in an intermediate QQ playlist page', async () => {
  const songlist = Array.from({ length: 29 }, (_, i) => song(i + 1, 'mid' + i))
  let extra: Row = {}
  mock(() => ({
    dirinfo: { id: 7, songnum: 464 }, total_song_num: 464, hasmore: 1,
    songlist, filtered_song: [100], filter_song_num: 0, ...extra
  }))
  const read = () => discover('playlistId', '7', 11, signal(), 'QQ')
  const result = await read()
  expect(result).toMatchObject({ total: 465, more: true })
  expect(result.songs.map(track => track.remote?.id)).toEqual(songlist.map(row => row.mid))
  for (extra of [
    { songlist: songlist.slice(1) }, { filtered_song: [] }, { filtered_song: [100, 101] },
    { invalid_song: [100] }, { hasmore: 0 }, { hasmore: null }, { total_song_num: 465 },
    { total_song_num: 329, dirinfo: { id: 7, songnum: 329 } }
  ]) await expect(read()).rejects.toThrow()
})
it('retains encrypted playlist creators but rejects invalid, filtered and incomplete pages', async () => {
  const dirinfo = { id: 7, title: '歌单', songnum: 1, creator: { encrypt_uin: 'abc_X**' } }
  let extra: Row = {}
  mock(() => ({ dirinfo, songlist: [song()], total_song_num: 1, hasmore: 0, ...extra }))
  expect((await playlistInfo('QQ', '7', signal())).ownerId).toBe('abc_X**')
  expect(await page('playlistId', '7')).toMatchObject({ total: 1, more: false })
  for (extra of [
    { subcode: 1 },
    { code: 1 },
    { dirinfo: { id: 8 } },
    { hasmore: 1 },
    { songlist: [] },
    { filter_song_num: 1 },
    { total_song_num: 2 }
  ])
    await expect(page('playlistId', '7')).rejects.toThrow()
})
it('unwraps vecSong.track, removes the original and duplicate rows and keeps a valid old playlist response', async () => {
  const calls = mock(
    (method) =>
      ({
        get_song_detail_yqq: { track_info: song() },
        get_simsongs: { songInfoList: [] },
        get_related_gedan: { vec_gedan: [{ tid: 9, dissname: '可用' }] },
        GetSimilarSongs: {
          retcode: 0,
          vecSong: [song(), song(7, 'newMID'), song(7, 'newMID')].map((track) => ({ track }))
        }
      })[method]
  )
  const r = await page('related', 'song.testMid')
  expect(r.songs.map((t) => t.remote?.id)).toEqual(['newMID'])
  expect(r.items[0].name).toBe('可用')
  expect(calls).not.toContain('GetRelatedPlaylist')
})
it('never treats explicit errors as empty recommendations', async () => {
  const calls = mock((method) =>
    method === 'get_song_detail_yqq'
      ? { track_info: song() }
      : { retcode: 1, songInfoList: [], vec_gedan: [] }
  )
  await expect(page('related', 'song.testMid')).rejects.toThrow()
  expect(calls).toHaveLength(3)
})
it('joins artists and dates only to matching videos and uses the requested tag', async () => {
  const params: Row[] = []
  mock((method, p) => {
    if (method === 'GetSingerMvTag') return { list: [{ id: 1, name: '官方' }] }
    if (method === 'GetSingerMvList') {
      params.push(p)
      return { list: ['videoA', 'videoB'].map((vid) => ({ vid, title: vid })), total: 2 }
    }
    const singers = [{ name: '甲', mid: 'singer' }]
    return { videoB: { vid: 'other', singers }, videoA: { vid: 'videoA', singers, pubdate: 1704110400 } }
  })
  const data = await page('qqVideosId', 'singer_1')
  expect(params[0]).toMatchObject({ tagid: 1 })
  expect(data.categories).toEqual(['1 官方'])
  expect(data.songs.map((t) => t.artist)).toEqual(['甲', ''])
  expect(data.songs[0].remote?.pubTime).toBe('2024-01-01')
})
it('joins chart positions by song ID and does not copy them into persisted metadata', async () => {
  mock(() => ({
    songInfoList: [song(8, 'other'), song()],
    data: {
      topId: 26,
      totalNum: 2,
      period: '2026-12-20',
      song: [
        { songId: 99, rank: 2 },
        { songId: 8, rank: 1 }
      ]
    }
  }))
  const d = await page('rankId', '26')
  expect(d.chart?.[d.songs[0].id]).toMatchObject({ rank: 1, period: '2026-12-20' })
  expect(d.songs[0].remote).not.toHaveProperty('rank')
  await expect(page('rankId', '27')).rejects.toThrow('schema id')
})
it('repairs missing QQ chart tracks by ID and never promotes a stray detail to an unavailable position', async () => {
  const calls = mock((method, params) => {
    if (method === 'CgiGetTrackInfo') {
      expect(params.ids).toEqual([12, 13])
      return { tracks: [song(13, 'third'), song(98, 'unrelated')] }
    }
    return {
      songInfoList: [song(14, 'fourth'), song(11, 'first'), song(77, 'stray')],
      data: {
        topId: 26,
        song: [11, 12, 13, 14].map((songId, i) => ({ songId, rank: i + 1 }))
      }
    }
  })
  const result = await page('rankId', '26')
  expect(calls).toEqual(['GetDetail', 'CgiGetTrackInfo'])
  expect(result.songs.map((t) => t.remote?.id)).toEqual(['first', 'third', 'fourth'])
  expect(result.chartOrder).toEqual([1, 3, 4])
})
it('scopes sheet previews to the requested song and the approved picture host and path', async () => {
  const t = qqSong(song())[0]
  const url = 'https://y.gtimg.cn/music/photo_new/T063M000valid.jpg'
  const row = {
    songMID: 'testMid',
    scoreMID: 'tabA',
    scoreName: '吉他谱',
    picURLs: [url, url + '?x=1', url.replace('y.gtimg.cn', 'example.org')]
  }
  mock(() => ({ result: [row, { ...row, songMID: 'wrong', scoreMID: 'tabB' }] }))
  const { rows } = await sheets(t)
  expect(rows).toHaveLength(1)
  expect(rows[0].pages).toBe(1)
  const { images } = await sheets(t, rows[0].id)
  expect(sheetImage(images[0].split('/').at(-1)!)).toBe(url)
  await expect(sheets(qqSong(song())[0], rows[0].id)).rejects.toThrow('Unknown sheet')
})
it('accepts a null first page of QQ timestamp comments only with a terminal flag and empty cursor', async () => {
  let data: Row = { CmList: null, HasMore: 0, NextPos: '' }
  const calls = mock((method) => (method === 'get_song_detail_yqq' ? { track_info: song() } : data))
  const read = () => page('qqMomentsId', 'testMid')
  await expect(read()).resolves.toMatchObject({ notes: [], more: false })
  expect(calls).toEqual(['get_song_detail_yqq', 'GetSongTsCmList'])
  for (const invalid of [
    { HasMore: 0, NextPos: '' },
    { CmList: null, NextPos: '' },
    { CmList: null, HasMore: 0 },
    { CmList: null, HasMore: 1, NextPos: '' },
    { CmList: null, HasMore: 0, NextPos: 'opaque' }
  ]) {
    data = invalid
    await expect(read()).rejects.toThrow('schema')
  }
})
it('uses the timestamp cursor, filters out-of-range markers and deduplicates comments', async () => {
  const pos: unknown[] = []
  mock((method, p) => {
    if (method === 'get_song_detail_yqq') return { track_info: song() }
    pos.push(p.LastPos, p.Size)
    const times = p.LastPos ? [23, 202, 1] : [23]
    return {
      CmList: times.map((Ts) => ({ CmId: String(Ts), Content: '评论', SongTsElems: [{ Ts }] })),
      NextPos: 'opaque',
      HasMore: 1
    }
  })
  const { notes } = await page('qqMomentsId', 'testMid')
  expect(pos).toEqual(['', 15, 'opaque', 15])
  expect(notes).toHaveLength(2)
  expect(notes![0]).toContain('0:01')
})
it.each(['hot', 'new'])(
  'keeps %s RPC comments on their own cursor after a gateway error',
  async (order) => {
    const calls = mock((method, p) => {
      if (method.startsWith('/')) return new Response(null, { status: 503 })
      const row = { CmId: 'comment' + p.PageNum, Nick: '甲', Content: '好听', PraiseNum: 5, SeqNo: '' }
      return { CommentList: { Comments: [row, row], Total: 200, HasMore: p.PageNum === 0 ? 1 : 0 } }
    })
    const term = order + '.song.99'
    const r = await comments('QQ', term, 1, signal())
    expect(r).toMatchObject({
      more: true,
      total: 200,
      cursor: '002',
      threads: [{ id: 'comment0', likes: 5 }]
    })
    const next = await comments('QQ', term + '.' + r.cursor, 2, signal())
    expect(next).toMatchObject({ more: false, threads: [{ id: 'comment1' }] })
    expect(calls.slice(1)).toEqual(
      Array(2).fill(order === 'new' ? 'GetNewCommentList' : 'GetHotCommentList')
    )
  }
)

it('restores missing QQ failover credits without changing the original recording or retrying a refusal', async () => {
  const partial = { ...qqSong(song())[0], artist: '', album: '' }
  const calls = mock((method) =>
    method === 'get_song_detail_yqq'
      ? { track_info: song() }
      : { midurlinfo: [{ songmid: 'testMid', result: 104003 }] }
  )
  await expect(resolveMedia(partial, signal(), 'master', 'play')).rejects.toMatchObject({
    detail: 'qq-address'
  })
  const ref = await qqReference(partial, signal())
  expect(ref).toMatchObject({ id: partial.id, artist: '甲', duration: 200, album: '首张' })
  expect(partial.artist).toBe('')
  expect(calls).toEqual(['CgiGetVkey', 'get_song_detail_yqq'])
  expect(await qqReference({ ...partial, duration: 0 }, signal())).toMatchObject({
    artist: '甲',
    duration: 200,
    album: '首张'
  })
  for (const change of [
    { mid: 'wrong' },
    { id: 98 },
    { title: '另一首' },
    { interval: 198 },
    { file: { media_mid: 'wrong' } }
  ]) {
    mock(() => ({ track_info: { ...song(), ...change } }))
    expect(await qqReference(partial, signal())).toBe(partial)
  }
  const ctrl = new AbortController()
  ctrl.abort()
  await expect(qqReference(partial, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' })
})
