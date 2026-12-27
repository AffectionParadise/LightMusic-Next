import { afterEach, expect, it, vi } from 'vitest'
import { browse } from '../../src/services/sources/kw/browse'
import { repairAlbums, playlistInfo } from '../../src/services/sources/kw/collections'
import { bannerCards } from '../../src/services/sources/kw/directory'
import { kwSong, tracks, type Context, type Row } from '../../src/services/catalogue/catalogue'
import { previewPage } from '../../src/services/catalogue/songFields'
import { musicInfo } from '../../src/services/catalogue/kuwo'
import { kwTagPlaylists } from '../../src/services/catalogue/playlistTags'
import { requireSource } from '../../src/services/sources/registry'

const art = 'https://img4.kuwo.cn/star/albumcover/500/a/b.jpg'
const portrait = 'https://img4.kuwo.cn/star/starheads/500/a/b.jpg'
const payload = (data: unknown) => Response.json({ code: 200, data })
const pc = (id: number, extra: Row = {}) => ({
  id,
  albumid: 7,
  name: '原歌',
  artist: '原唱',
  song_duration: 200,
  formats: 'ALFLAC|MP3H',
  ...extra
})
const web = (rid: number, extra: Row = {}) => ({
  rid,
  musicrid: 'MUSIC_' + rid,
  albumid: 7,
  artistid: 1,
  artist: '歌手',
  name: '同名',
  online: 1,
  duration: 200,
  albumpic: art,
  payInfo: { refrain_start: 30000, refrain_end: 45000 },
  ...extra
})
const get = (
  kind: Context['kind'] = 'rankId',
  term = '16',
  page = 1,
  signal = new AbortController().signal
) => browse({ kind, term, page, signal, source: 'KW' })
const setup = (read: (u: URL, signal: AbortSignal) => Response | Promise<Response>) => {
  const request = vi.fn(async (url: string, init: RequestInit) => read(new URL(url), init.signal!))
  vi.stubGlobal('fetch', request)
  return request
}
// Advance the artist request clock for each simulated response. No wall-time
// sleep is needed to test pagination, including the one boundary recheck.
let artistClock = Date.now()
function artistServer(read: (u: URL) => Response) {
  artistClock = Math.max(artistClock, Date.now()) + 1500
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ['Date'], now: artistClock })
  vi.setSystemTime(artistClock)
  return setup((url) => {
    artistClock = Math.max(artistClock, Date.now()) + 1500
    vi.setSystemTime(artistClock)
    return read(url)
  })
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('merges chart source IDs in PC order and treats previews only as metadata', async () => {
  setup((u) => {
    if (u.pathname.endsWith('/bangMenu'))
      return payload([
        {
          list: [
            { id: 99, sourceid: 16, name: '网页' },
            { id: 534790, sourceid: 336, name: '新增' },
            { id: 3, sourceid: 'https://example.org', name: '链接' }
          ]
        }
      ])
    if (u.pathname.endsWith('/bangList'))
      return payload([
        { id: 16, num: 1, musicList: [{ name: '样本' }] },
        { id: 99, name: '无入口' }
      ])
    return Response.json({
      child: [
        { sourceid: 340, name: '保留' },
        { sourceid: '16', name: '原名' }
      ]
    })
  })
  const { items } = await get('rank', '')
  expect(items.map((t) => t.id)).toEqual(['340', '16', '336'])
  expect(items[1]).toMatchObject({ name: '原名', by: '', preview: ['样本'] })
  expect(items[1].trackCount).toBeUndefined()
})
it('matches only reliable IDs across shifted pages and preserves the complete primary recording', async () => {
  const first = [
    pc(1),
    pc(2),
    pc(3, { albumid: 8 }),
    pc(4, { pic: art + '?old', payInfo: { refrain_start: 50000, refrain_end: 70000 } })
  ]
  const second = [web(4), web(1), web(3), web(5)]
  const request = setup((u) =>
    u.hostname.startsWith('kbangserver')
      ? Response.json({ musiclist: first })
      : payload({ musicList: second })
  )
  const { songs } = await get('rankId', '16', 2)
  const expected = tracks(first, (t) => kwSong(t)).songs
  expect(expected[0].remote?.qualityType).toBeTruthy()
  expected[0].remote!.albumThumbUrl = art
  for (const i of [0, 2]) expected[i].remote!.songSections = [{ kind: 'chorus', start: 30, end: 45 }]
  expect(songs).toEqual(expected)
  expect(request.mock.calls.map(([url]) => new URL(url).searchParams.get('pn'))).toEqual(['1', '2'])
})
it('skips duplicate, offline, conflicting and different-duration recordings, retaining valid independent fields', async () => {
  const first = [pc(1), pc(2), pc(3), pc(3), pc(4), pc(5), pc(6), pc(7, { online: 0 }), pc(8), pc(9)]
  const second = [
    web(1, { musicrid: 'MUSIC_990' }),
    web(2),
    web(2),
    web(3),
    web(4, { online: 0 }),
    web(5, { duration: 204 }),
    web(6, { duration: 0 }),
    web(7),
    web(8, { payInfo: { refrain_start: 210000, refrain_end: 230000 } }),
    web(9, { albumpic: portrait, pic: 'https://img1.kuwo.cn/chart.png' })
  ]
  setup((u) =>
    u.hostname.startsWith('kbangserver')
      ? Response.json({ musiclist: first })
      : payload({ musicList: second })
  )
  const { songs } = await get()
  expect(songs.slice(0, 8)).toEqual(tracks(first.slice(0, 8), (t) => kwSong(t)).songs)
  expect(songs[8].remote?.songSections).toBeUndefined()
  expect(songs[8].remote?.albumThumbUrl).toBe(art)
  expect(songs[9].remote?.songSections).toHaveLength(1)
  expect(songs[9].remote?.albumThumbUrl).toBeUndefined()
})
it.each([
  { success: false, code: 200 },
  { code: 403 },
  { code: 200, data: null },
  { code: 200, data: { pn: 2, musicList: [web(1)] } }
])('keeps the PC chart on rejected or malformed supplements', async (response) => {
  setup((u) => Response.json(u.hostname.startsWith('kbangserver') ? { musiclist: [pc(1)] } : response))
  expect((await get()).songs).toEqual(tracks([pc(1)], (t) => kwSong(t)).songs)
})
it('publishes a usable page first, and a late reply cannot patch a cancelled chart', async () => {
  const controller = new AbortController()
  let complete!: (response: Response) => void
  let published!: () => void
  const delayed = new Promise<Response>((resolve) => {
    complete = resolve
  })
  const preview = new Promise<void>((resolve) => {
    published = resolve
  })
  setup((u) => (u.hostname.startsWith('kbangserver') ? Response.json({ musiclist: [pc(1)] }) : delayed))
  const rows = tracks([pc(1)], (t) => kwSong(t)).songs
  const result = previewPage(
    controller.signal,
    () => get('rankId', '16', 1, controller.signal),
    (songs) => {
      rows.splice(0, 1, ...songs)
      published()
    }
  )
  await preview
  expect(rows[0].remote?.albumThumbUrl).toBeUndefined()
  controller.abort()
  complete(payload({ musicList: [web(1)] }))
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(rows[0].remote?.songSections).toBeUndefined()
  expect(rows[0].remote?.albumThumbUrl).toBeUndefined()
})
it('keeps timed out optional artwork from blocking the following page', async () => {
  const request = setup((u, signal) =>
    u.hostname.startsWith('kbangserver')
      ? Response.json({ musiclist: [pc(1)] })
      : u.searchParams.get('pn') === '1'
        ? new Promise<Response>((_, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason), { once: true })
          )
        : payload({ musicList: [web(1)] })
  )
  expect((await get()).songs[0].remote?.albumThumbUrl).toBeUndefined()
  expect((await get('rankId', '16', 2)).songs[0].remote?.albumThumbUrl).toBe(art)
  expect(request).toHaveBeenCalledTimes(4)
})
it('repairs known releases once, ignoring missing IDs, unrelated albums and artist portraits', async () => {
  const rows = tracks(
    [pc(1, { pic: portrait }), pc(2), pc(3, { albumid: 0 }), pc(4, { albumid: 8 })],
    (t) => kwSong(t)
  ).songs
  const request = setup((u) =>
    payload({ albumid: u.searchParams.get('albumId') === '7' ? 7 : 999, pic: art })
  )
  expect(kwSong(web(1, { pic: portrait, albumpic: portrait }))[0].remote?.albumThumbUrl).toBeUndefined()
  await repairAlbums(rows, new AbortController().signal)
  expect(rows.map((t) => t.remote?.albumThumbUrl)).toEqual([art, art, undefined, undefined])
  expect(request).toHaveBeenCalledTimes(2)
})
it('requires the requested track and a valid business reply for detail lookups', async () => {
  const s = new AbortController().signal
  for (const raw of [
    { code: 403, data: web(1) },
    { code: 200, data: web(2) },
    { code: 200, data: web(1, { musicrid: 'MUSIC_2' }) },
    { code: 200, data: web(1, { online: 0 }) }
  ]) {
    setup(() => Response.json(raw))
    await expect(musicInfo('1', s)).rejects.toThrow()
    expect(await requireSource('KW').songSections!(kwSong(pc(1))[0], s)).toEqual([])
  }
})

it('preserves creator ID, exact order and offline playlist entries even when details drift', async () => {
  setup((u) =>
    u.hostname === 'nplserver.kuwo.cn'
      ? Response.json({
          id: '7',
          title: '歌单',
          uid: 52,
          pn: 0,
          total: 2,
          musiclist: [pc(1, { online: 0 }), pc(2)]
        })
      : payload({
          id: 7,
          name: '别名',
          uPic: portrait,
          img700: art,
          tag: '旅行,轻快',
          listencnt: 9,
          musicList: [web(2), web(1)]
        })
  )
  const result = await get('playlistId', '7')
  expect(result.songs.map((t) => t.remote?.id)).toEqual(['1', '2'])
  expect(result.songs.map((t) => t.remote?.albumThumbUrl)).toEqual([undefined, art])
  expect(await playlistInfo('7', new AbortController().signal)).toMatchObject({
    ownerId: '52',
    tracks: 2,
    plays: 9,
    item: { name: '歌单', image: art },
    tags: ['旅行', '轻快']
  })
})
it('does not transfer another release’s metadata or a collection counter to a song', async () => {
  for (const albumid of [7, 8]) {
    setup((u) =>
      u.hostname.startsWith('search')
        ? Response.json({ albumid: 7, company: '厂牌', name: '专辑', musiclist: [pc(1)] })
        : payload({
            albumid,
            playCnt: 200,
            lang: '国语',
            releaseDate: '2021-01-01',
            pic: art,
            musicList: []
          })
    )
    const { album, songs } = await get('albumId', '7')
    expect(album?.company).toBe('厂牌')
    expect(album?.plays).toBe(albumid === 7 ? 200 : undefined)
    expect(songs[0].remote?.albumThumbUrl).toBe(albumid === 7 ? art : undefined)
    expect(songs[0].remote?.playCount).toBeUndefined()
  }
})
it('holds only page two of the same PC artist snapshot and retains primary quality and offsets', async () => {
  const req = setup((u) => {
    const pn = Number(u.searchParams.get('pn'))
    const rn = Number(u.searchParams.get('rn'))
    const list = Array.from({ length: rn }, (_, i) => pc(pn * rn + i + 1))
    return Response.json({ pn, total: 90, musiclist: list })
  })
  const result = []
  for (const page of [1, 2, 3]) {
    const { songs } = await get('artistId', '1', page)
    expect(songs.every((t) => t.remote?.qualityType)).toBe(true)
    result.push(...songs.map((t) => Number(t.remote?.id)))
  }
  expect(result).toEqual(Array.from({ length: 90 }, (_, i) => i + 1))
  expect(req).toHaveBeenCalledTimes(2)
  await get('artistId', '1', 1)
  await get('artistId', '2', 2)
  expect(req).toHaveBeenCalledTimes(4)
})
it('converts the 20-slot artist API to 30 slots without repeating the boundary or losing the tail', async () => {
  const requested: number[] = []
  artistServer((u) => {
    if (u.hostname.startsWith('search')) return new Response(null, { status: 503 })
    const page = Number(u.searchParams.get('pn'))
    requested.push(page)
    const offset = (page - 1) * 20
    return payload({
      total: 65,
      list: Array.from({ length: Math.min(65 - offset, 20) }, (_, i) => web(i + offset + 1))
    })
  })
  const result = []
  for (const page of [1, 2, 3]) {
    const list = await get('artistId', '1', page)
    expect(list.more).toBe(page < 3)
    result.push(...list.songs.map((t) => Number(t.remote?.id)))
  }
  expect(result).toEqual(Array.from({ length: 65 }, (_, i) => i + 1))
  expect(requested).toEqual([1, 2, 3, 4])
})
it('rejects partial overlaps and duplicates within a page before caching any part', async () => {
  for (const duplicate of ['within', 'between']) {
    artistServer((u) => {
      if (u.hostname.startsWith('search')) return new Response(null, { status: 503 })
      const start = u.searchParams.get('pn') === '1' ? 1 : 21
      const list = Array.from({ length: 20 }, (_, i) => web(start + i))
      if (start === 21) list[2] = web(duplicate === 'within' ? 21 : 20)
      return payload({ total: 60, list })
    })
    await expect(get('artistId', '1')).rejects.toThrow('schema page')
  }
})
it('rejects a repeated upstream page and preserves empty or restricted primary replies', async () => {
  artistServer((u) =>
    u.hostname.startsWith('search')
      ? new Response(null, { status: 502 })
      : payload({ total: 80, list: Array.from({ length: 20 }, (_, i) => web(i + 1)) })
  )
  await expect(get('artistId', '1')).rejects.toThrow('schema page')
  for (const status of [200, 403, 429]) {
    const request = setup(() => Response.json({ abslist: [] }, { status }))
    if (status === 200) expect((await get('playlist', '晴天')).items).toEqual([])
    else await expect(get('playlist', '晴天')).rejects.toThrow('HTTP ' + status)
    expect(request).toHaveBeenCalledTimes(1)
  }
})
it('only accepts supported internal banner routes and does not page editorial cards', async () => {
  const item = { url: 'https://www.kuwo.cn/playlist_detail/7', newPicText: '推荐' }
  const cards = bannerCards([
    item,
    { ...item, url: 'https://outside.example/playlist_detail/7' },
    { ...item, url: item.url + '?src=external' },
    { ...item, url: 'https://www.kuwo.cn/download.exe' }
  ])
  expect(cards.map((t) => t.id)).toEqual(['7'])
  const request = setup((u) =>
    u.pathname.endsWith('/bannerList')
      ? payload([item])
      : u.pathname.endsWith('/index/playlist')
        ? payload({ list: [{ id: 7, name: '歌单' }] })
        : payload({ total: 50, data: [{ id: 8, name: '新歌' }] })
  )
  const page = await get('recommended', '')
  expect(page.items.map((t) => t.id)).toEqual(['7', '8'])
  expect(page.more).toBe(true)
  expect((await get('recommended', '', 2)).items.map((t) => t.id)).toEqual(['8'])
  expect(request).toHaveBeenCalledTimes(4)
})
it('resolves only matching radio collections and never opens an episode ID as an album', async () => {
  setup((u) =>
    u.pathname.endsWith('/radioList')
      ? payload({
          albumList: [
            { rid: 1, album: '栏目', artist: '歌手' },
            { rid: 2, album: '不相关', artist: '歌手' }
          ]
        })
      : payload(web(Number(u.searchParams.get('mid')), { album: '栏目' }))
  )
  const result = await get('hotRadio', '')
  expect(result.items).toMatchObject([{ id: '7', kind: 'album', name: '栏目' }])
  expect(result.more).toBe(false)
})
it('resolves singer prefixes without contacting other sources and filters offline MV rows', async () => {
  const { discover } = await import('../../src/services/catalogue/discover')
  const req = setup((u) =>
    u.pathname.endsWith('/artistInfo')
      ? payload({ artistList: [{ id: 1, name: '甲', artistFans: 21, musicNum: 38 }] })
      : payload({
          mvlist: [
            { id: 1, name: '下线', online: 0 },
            { id: 2, name: '在线', online: 1, mvPlayCnt: 3 }
          ]
        })
  )
  const result = await discover('singers', 'Z', 1, new AbortController().signal, 'KW')
  expect(result.items[0]).toMatchObject({ trackCount: 38, userStats: { fans: 21 } })
  expect(req).toHaveBeenCalledTimes(1)
  expect(new URL(req.mock.calls[0][0]).searchParams.get('prefix')).toBe('Z')
  expect((await get('mv', '晴天')).songs).toMatchObject([{ remote: { id: '2', playCount: 3 } }])
})
it.each(['mv', 'mvTop'] as const)('decodes Kuwo %s collaborators without assigning the lead ID to every artist', async kind => {
  const request = setup(() => payload({
    mvlist: [
      { id: 1, name: '现场', artist: '蒋敦豪\\\\u0026王一珩OneSD', artistid: 293947 },
      { id: 2, name: '合唱', artist: '甲\\u0026乙 &amp; 丙＆丁、戊', allartistid: '1,2,,4,5' },
      { id: 3, name: '独唱', artist: 'A\\u0042', artistid: 9 }
    ]
  }))
  const { songs } = await get(kind, kind === 'mv' ? '蒋敦豪' : '')
  expect(request).toHaveBeenCalledOnce()
  expect(songs.map(song => song.artist)).toEqual(['蒋敦豪、王一珩OneSD', '甲、乙、丙、丁、戊', 'A\\u0042'])
  expect(songs.map(song => song.remote?.artist)).toEqual(songs.map(song => song.artist))
  expect(songs[0].remote?.credits).toEqual([
    { id: '293947', name: '蒋敦豪' }, { id: '', name: '王一珩OneSD' }
  ])
  expect(songs[1].remote?.credits).toEqual([
    { id: '1', name: '甲' }, { id: '2', name: '乙' }, { id: '', name: '丙' },
    { id: '4', name: '丁' }, { id: '5', name: '戊' }
  ])
})
it('recovers ordinary tag playlists but keeps the dedicated special category route', async () => {
  const req = setup((u) =>
    u.hostname === 'mobileinterfaces.kuwo.cn'
      ? Response.json([{ list: [{ id: 3, name: '专题' }] }])
      : u.pathname.startsWith('/api/pc')
        ? new Response(null, { status: 503 })
        : payload({ data: [{ id: 2, name: '普通' }] })
  )
  const s = new AbortController().signal
  expect((await kwTagPlaylists('1', false, 1, s)).items[0].id).toBe('2')
  expect((await kwTagPlaylists('1', true, 1, s)).items[0].id).toBe('3')
  expect(req).toHaveBeenCalledTimes(3)
})
