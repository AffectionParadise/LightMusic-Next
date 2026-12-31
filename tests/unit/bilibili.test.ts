import { it, expect, vi, afterEach } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { playlistInfo } from '../../src/services/catalogue/playlistInfo'
import { remoteTrack } from '../../src/services/media/remote'
import { resolveMedia } from '../../src/services/media/mediaSources'
import { playlistInput, playlistLink } from '../../src/shared/playlist'
import { biliInput, biliQualityNote, isBiliDetailTerm } from '../../src/shared/bili'
import { lyrics } from '../../src/services/sources/bi/lyrics'
import { video } from '../../src/services/sources/bi/common'
import { videoParent } from '../../src/shared/related'
import { pageFor } from '../../src/services/providers'
import { Library } from '../../src/main/library/library'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
vi.mock('electron', () => ({ dialog: {}, shell: {} }))

afterEach(() => vi.unstubAllGlobals())
const sig = () => new AbortController().signal
const request = (kind: Parameters<typeof discover>[0], term: string, page = 1) =>
  discover(kind, term, page, sig(), 'BI')
const bvid = 'BV17x411w7KC'
const audio = () => remoteTrack('BI', '13598', 'demo', 'author', '', 240)[0]
const cdn = 'https://a.bilivideo.com/track.mp4'
const v = {
  bvid,
  title: 'demo',
  pic: 'https://i0.hdslb.com/bfs/a.jpg',
  duration: 2412,
  cid: 11,
  aid: 170001,
  owner: { mid: 77, name: 'author' },
  pages: [
    { page: 1, cid: 11, part: 'one', duration: 199 },
    { page: 2, cid: 22, part: 'two', duration: 2213 }
  ]
}
function fixture(handler: (url: URL) => unknown) {
  const calls: URL[] = []
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = new URL(input)
    calls.push(url)
    if (url.pathname.endsWith('/nav'))
      return Response.json({
        data: {
          wbi_img: {
            img_url: 'https://i0.hdslb.com/' + 'a'.repeat(32) + '.png',
            sub_url: 'https://i0.hdslb.com/' + 'b'.repeat(32) + '.png'
          }
        }
      })
    const data = handler(url)
    return data instanceof Response ? data : Response.json({ code: 0, data })
  })
  return calls
}
it('keeps AM, ML, AU, AV, BV and CID namespaces distinct', () => {
  expect(playlistInput('10624', 'BI')).toEqual({ source: 'BI', id: '10624' })
  expect(playlistLink('BI', '10624')).toBe('https://www.bilibili.com/audio/am10624')
  expect(playlistInput('https://space.bilibili.com/72/favlist?fid=123', 'ALL')?.id).toBe('ml123')
  expect(playlistInput(playlistLink('BI', 'ml123')!, 'ALL')?.id).toBe('ml123')
  expect(biliInput('https://www.bilibili.com/video/' + bvid + '?p=2')?.id).toBe(bvid + '_p2')
  expect(biliInput('av170001')?.id).toBe('av170001')
  expect(biliInput('au13598')?.id).toBe('13598')
  for (const value of [
    'https://bilibili.com.evil.com/audio/au12',
    'https://user@www.bilibili.com/audio/au2',
    'MA123',
    'am12',
    'https://www.bilibili.com/video/' + bvid + '?p=-1'
  ])
    expect(biliInput(value)).toBeUndefined()
})
it.each([
  { type: -1, size: 101 },
  { type: '-1', size: 0 },
  { size: 0 },
  { sid: 999 },
  { is_pay: 1 },
  { limit: 1 }
])('rejects incomplete or mismatched AU replies %j', async (fields) => {
  const calls = fixture(() => ({ sid: 13598, size: 120000, cdns: [cdn], ...fields }))
  for (const purpose of ['play', 'download'] as const)
    await expect(resolveMedia(audio(), sig(), 128000, purpose)).rejects.toThrow()
  expect(calls.every((t) => t.pathname.endsWith('/web/url'))).toBe(true)
})
it('rejects an unsuccessful response even if its data includes a usable address', async () => {
  fixture(() => Response.json({ code: 7201006, data: { sid: 13598, size: 120000, cdns: [cdn] } }))
  await expect(resolveMedia(audio(), sig(), 128000, 'play')).rejects.toThrow()
})
it('checks a legacy whole-video entry against the selected CID without rewriting its stored duration', async () => {
  let length = 199000
  const calls = fixture((u) =>
    u.pathname.endsWith('/view') ? v : { timelength: length, durl: [{ url: cdn }] }
  )
  const legacy = remoteTrack('BI', bvid, 'old', 'author', '', 2412, true)[0]
  expect(await resolveMedia(legacy, sig(), 1080, 'play')).toBe(cdn)
  expect(legacy.duration).toBe(2412)
  expect(calls.at(-1)?.searchParams.get('qn')).toBe('80')
  expect(calls.at(-1)?.searchParams.get('cid')).toBe('11')
  length = 30000
  await expect(resolveMedia(legacy, sig(), 720, 'play')).rejects.toThrow()
})
it('preserves per-part identities, owner, cover and parent comments', async () => {
  fixture(() => v)
  const page = await request('partsId', bvid)
  const song = page.songs[1]
  expect(song).toMatchObject({
    duration: 2213,
    artist: 'author',
    remote: { id: bvid + '_p2_22', credits: [{ id: '77', name: 'author' }] }
  })
  expect(song.remote?.albumThumbUrl).toBeTruthy()
  expect(videoParent({ ...song, resourceId: String(song.remote?.id) })).toBe(bvid)
  expect(pageFor(song)).toBe('https://www.bilibili.com/video/' + bvid + '?p=2')
  fixture(() => ({ ...v, bvid: 'BVother' }))
  await expect(resolveMedia(song, sig(), 720, 'play')).rejects.toThrow()
})
it('admits only supported Bilibili resource IDs at the dialog boundary', () => {
  for (const id of [bvid, 'av42', '42', 'av42_p1', bvid + '_p99999', bvid + '_p2_456'])
    expect(isBiliDetailTerm(id)).toBe(true)
  for (const id of [null, {}, 42, '42_p1', 'av42_p2_456', 'au42', '0', '9'.repeat(24),
    bvid + '_p0', bvid + '_p1_0', bvid + '_p100000', 'https://www.bilibili.com/video/' + bvid])
    expect(isBiliDetailTerm(id)).toBe(false)
})
it('keeps a usable Bilibili video cover when the first provider field is invalid', () => {
  const [song] = video({
    bvid: 'BVcoverFallback',
    title: 'cover fallback',
    pic: 'https://untrusted.example/cover.jpg',
    cover: 'https://archive.biliimg.com/bfs/archive/cover.jpg'
  })
  expect(song.remote?.albumThumbUrl).toBe('https://archive.biliimg.com/bfs/archive/cover.jpg')
})
it('keeps a valid Bilibili episode cover after rejecting an invalid preferred field', async () => {
  fixture((u) =>
    u.pathname.endsWith('/detail')
      ? {
          View: {
            ...v,
            ugc_season: {
              id: 3,
              mid: 77,
              sections: [{ episodes: [{ bvid, title: 'Episode', cover: 'https://untrusted.example/a.jpg', arc: { pic: v.pic } }] }]
            }
          },
          Tags: []
        }
      : v
  )
  const result = await request('biliInfoId', bvid)
  expect(result.bili?.episodes?.[0].cover).toBe(v.pic)
})
it('preserves legacy edits and fills sparse BI metadata only on the identical part', async () => {
  const lib = new Library(join(tmpdir(), randomUUID()))
  fixture(() => v)
  const [old] = (await request('partsId', bvid)).songs
  old.title = 'my edit'
  old.lyric = '[00:01]user lyrics'
  old.cover = 'light://art/' + old.id
  lib.add([old])
  const sparse = remoteTrack('BI', old.remote!.id, 'updated', '', '', 0, true)[0]
  lib.add([sparse])
  expect(lib.data[old.id]).toMatchObject({
    title: old.title,
    artist: old.artist,
    duration: 199,
    lyric: old.lyric,
    cover: old.cover,
    remote: { name: 'updated', credits: old.remote!.credits, albumThumbUrl: old.remote!.albumThumbUrl }
  })
  const other = remoteTrack('BI', bvid + '_p2_22', 'another', '', '', 0, true)[0]
  lib.add([other])
  expect(lib.data[other.id].title).toBe('another')
  expect(lib.data[other.id].lyric).toBeUndefined()
  const full = remoteTrack('BI', old.remote!.id, 'new title', 'new author', '', 198, true)[0]
  lib.add([full])
  expect(lib.data[old.id]).toMatchObject({ title: 'my edit', artist: 'new author', duration: 198 })
})
it('does not fall back to the pagelist on restricted or mismatched video details', async () => {
  const calls = fixture(() => Response.json({ code: -352 }))
  await expect(request('partsId', bvid)).rejects.toThrow('restricted')
  expect(calls).toHaveLength(1)
  fixture(() => ({ ...v, bvid: 'BVother' }))
  await expect(request('partsId', bvid)).rejects.toThrow('schema bvid')
})
it('uses the actual page size and count returned by the series API', async () => {
  fixture((u) => ({ page: { num: Number(u.searchParams.get('pn')), count: 2, size: 1 }, archives: [v] }))
  expect(await request('playlistId', 'series77_123')).toMatchObject({ total: 2, more: true })
  expect(await request('playlistId', 'series77_123', 2)).toMatchObject({ total: 2, more: false })
})
it('recognizes an empty series only when the page confirms zero videos', async () => {
  fixture(() => ({ page: { num: 1, count: 0, size: 30 }, archives: null }))
  await expect(request('playlistId', 'series77_123')).resolves.toMatchObject({
    items: [], songs: [], total: 0, more: false
  })
  fixture(() => ({ page: { page_num: 1, total: '0' }, archives: null }))
  await expect(request('playlistId', 'series77_123')).resolves.toMatchObject({ total: 0, more: false })
})
it('keeps invalid or restricted Bilibili collections distinct from empty series', async () => {
  for (const count of [1, false, undefined, ' ']) {
    fixture(() => ({ page: { num: 1, count }, archives: null }))
    await expect(request('playlistId', 'series77_123')).rejects.toThrow('schema')
  }
  fixture(() => ({ page: { count: 0 } }))
  await expect(request('playlistId', 'series77_123')).rejects.toThrow('schema')
  fixture(() => ({ page: { num: 2, count: 0 }, archives: null }))
  await expect(request('playlistId', 'series77_123')).rejects.toThrow('schema page')
  fixture(() => ({ page: { total: 0 }, archives: null }))
  await expect(request('playlistId', 'season77_123')).rejects.toThrow('schema')
  fixture(() => Response.json({ code: -403, data: { page: { count: 0 }, archives: null } }))
  await expect(request('playlistId', 'series77_123')).rejects.toThrow('restricted')
})
it('uses provider pagination before filtering invalid or duplicate videos', async () => {
  const calls = fixture((u) =>
    u.pathname.endsWith('/popular')
      ? { list: [v], no_more: true }
      : { page: 1, numPages: 3, numResults: 50, result: [v, v, { title: 'no BV' }] }
  )
  const found = await request('mv', 'music')
  expect(found.songs).toHaveLength(1)
  expect(found).toMatchObject({ total: 50, more: true })
  expect(calls.at(-1)?.pathname).toBe('/x/web-interface/wbi/search/type')
  expect((await request('mvTop', '')).more).toBe(false)
})
it('recovers AM from the matching public snapshot, ignores snum and never trusts embedded links', async () => {
  const songsList = Array.from({ length: 31 }, (_, i) => ({
    id: i + 20,
    song_id: i + 20,
    status: 2,
    title: 'clip' + i,
    cover_url: v.pic,
    mid: 77,
    uploader_name: 'owner',
    author: 'artist',
    duration: 120,
    play_num: 100 + i,
    is_cacheable: 0,
    url: 'https://example.org/temporary'
  }))
  const calls = fixture((u) => {
    if (u.pathname.endsWith('of-menu')) return new Response(null, { status: 404 })
    if (u.pathname.endsWith('menu/info')) return { menuId: 77, uid: 77, snum: 0, title: 'set' }
    expect(u.pathname).toBe('/audio/music-service-c/h5/menus/77')
    return { menusRespones: { menuId: 77, uid: 77, title: 'set', snum: 653, songNum: 31 }, songsList }
  })
  const one = await request('playlistId', '77')
  expect(one).toMatchObject({ total: 31, more: true, album: { tracks: 31 } })
  expect(one.songs).toHaveLength(30)
  expect(one.songs[0]).toMatchObject({
    artist: 'artist',
    noDownload: true,
    remote: { id: '20', playCount: 100, catalogueMatch: false }
  })
  expect(JSON.stringify(one)).not.toContain('example.org')
  const two = await request('playlistId', '77', 2)
  expect(two).toMatchObject({ more: false, songs: [{ remote: { id: '50' } }] })
  expect((await playlistInfo('BI', '77', sig())).tracks).toBe(31)
  expect(calls.some((u) => u.pathname.endsWith('menu/rank'))).toBe(false)
})
it('distinguishes invalid AM entries from incomplete menus and refuses an unrelated or offline menu', async () => {
  const m = { menuId: 77, title: 'set', songNum: 5, isOff: 0 }
  const calls = fixture((u) => {
    if (u.pathname.endsWith('of-menu') || u.pathname.includes('/h5/'))
      return new Response(null, { status: 404 })
    return {
      menusRespones: m,
      songsList: [
        { id: 1, title: 'valid' },
        { id: 2, title: 'deleted', is_off: 1 },
        { id: 3, title: 'paid', is_pay: 1 },
        { id: 4, title: 'mismatch', song_id: 444 },
        { id: 5, title: 'trial', is_preview: 1 }
      ]
    }
  })
  const r = await request('playlistId', '77')
  expect(r).toMatchObject({
    total: 5,
    more: false,
    bili: { partial: 'incomplete' },
    songs: [{ title: 'valid' }]
  })
  expect(calls.at(-1)?.pathname).toBe('/audio/music-service-c/menus/77')
  m.menuId = 78
  await expect(request('playlistId', '77')).rejects.toThrow('schema menu')
  m.menuId = 77
  m.isOff = 1
  await expect(request('playlistId', '77')).rejects.toThrow('restricted')
})
it('checks the staff of joint uploads without replacing the lead author or losing adjacent rows', async () => {
  fixture((u) => {
    if (u.pathname.endsWith('/view')) return { ...v, staff: [{ mid: 5 }] }
    return {
      page: { pn: 1, count: 3 },
      list: {
        vlist: [
          { bvid: 'BVother', title: 'ordinary', mid: 5, author: 'singer' },
          { ...v, mid: 77, is_union_video: 1 },
          { bvid: 'BVwrong', aid: 123, title: 'unrelated', mid: 99 }
        ]
      }
    }
  })
  const page = await request('userVideosSavedId', '5')
  expect(page.songs.map((t) => t.artist)).toEqual(['singer', 'author'])
  expect(page.bili?.partial).toBe('filtered')
})
it('reads a public archive only in its supported order and binds each row to its uploader', async () => {
  const calls = fixture((u) => {
    if (u.pathname.endsWith('/arc/search')) return Response.json({ code: -352 })
    if (u.pathname.endsWith('/card')) return { card: { mid: 5, name: 'creator' } }
    if (u.pathname.endsWith('/view')) return { ...v, staff: [] }
    return {
      page: { num: 1, total: 38, size: 30 },
      archives: [
        { title: 'own', upMid: 5, bvid: 'BV1', stat: { view: 222 } },
        { ...v, upMid: 77 }
      ]
    }
  })
  const page = await request('userVideosPlayedId', '5')
  expect(page).toMatchObject({
    total: 38,
    more: true,
    songs: [{ artist: 'creator', remote: { id: 'BV1', playCount: 222 } }],
    bili: { partial: 'archiveFiltered' }
  })
  expect(calls.find((u) => u.pathname.endsWith('recArchivesByKeywords'))?.searchParams.get('orderby')).toBe(
    'views'
  )
  await expect(request('userVideosSavedId', '5')).rejects.toThrow('restricted')
  expect(calls.filter((u) => u.pathname.endsWith('recArchivesByKeywords'))).toHaveLength(1)
})
it('keeps only complete, verified upload pages for the same author, sort and page on temporary limits', async () => {
  const now = vi.spyOn(Date, 'now')
  let time = 1700000000000
  now.mockImplementation(() => time)
  try {
    let code = 0
    const calls = fixture((u) => {
      if (!u.pathname.endsWith('/arc/search')) throw Error('unexpected archive')
      if (code) return Response.json({ code })
      return {
        page: { pn: 1, ps: 30, count: 1 },
        list: { vlist: [{ bvid: 'BVkeep', mid: 501, title: 'original' }] }
      }
    })
    const kind = 'userVideosSavedId'
    const first = await request(kind, '501')
    first.songs[0].title = 'changed'
    code = -352
    expect((await request(kind, '501')).songs[0].title).toBe('original')
    expect(calls.filter((u) => u.pathname.endsWith('/arc/search'))).toHaveLength(1)
    time += 31000
    expect((await request(kind, '501')).bili?.partial).toBe('snapshot')
    await expect(request(kind, '501', 2)).rejects.toThrow('restricted')
    await expect(request(kind, '502')).rejects.toThrow('restricted')
    code = -403
    await expect(request(kind, '501')).rejects.toThrow('restricted')
    code = -412
    await expect(request(kind, '501')).rejects.toThrow('restricted')
    code = 0
    await request(kind, '501')
    time += 600001
    code = -352
    await expect(request(kind, '501')).rejects.toThrow('restricted')
    expect(
      calls
        .filter((u) => u.pathname.endsWith('/arc/search'))
        .every((u) => u.searchParams.get('order') === 'stow')
    ).toBe(true)
  } finally {
    now.mockRestore()
  }
})
it('slices an archive block exactly once per sort and verifies the new block number', async () => {
  const calls = fixture((u) => {
    if (u.pathname.endsWith('/arc/search')) return Response.json({ code: -352 })
    if (u.pathname.endsWith('/card')) return { card: { mid: 503, name: 'uploader' } }
    const num = Number(u.searchParams.get('pn'))
    expect(u.searchParams.get('ps')).toBe('90')
    return {
      page: { num, size: 90, total: 95 },
      archives: Array.from({ length: num === 1 ? 90 : 5 }, (_, i) => ({
        title: 'item',
        bvid: 'BV' + ((num - 1) * 90 + i + 1),
        upMid: 503
      }))
    }
  })
  const ids = []
  for (let i = 1; i <= 4; i++) {
    const r = await request('userVideosId', '503', i)
    expect(r.more).toBe(i < 4)
    ids.push(...r.songs.map((x) => x.remote?.id))
  }
  expect(ids).toEqual(Array.from({ length: 95 }, (_, i) => 'BV' + (i + 1)))
  expect(calls.filter((u) => u.pathname.endsWith('/recArchivesByKeywords'))).toHaveLength(2)
  await expect(request('userVideosSavedId', '503')).rejects.toThrow('restricted')
})
it('uses the public creator directory and verified inline season when the standalone listing is temporarily unavailable', async () => {
  const meta = { mid: 77, season_id: 12, total: 2, name: 'concert' }
  const calls = fixture((u) => {
    if (u.pathname.endsWith('/view'))
      return {
        ...v,
        ugc_season: {
          id: 12,
          mid: 77,
          sections: [
            {
              episodes: [
                { season_id: 12, bvid, aid: v.aid, title: 'one' },
                { season_id: 12, bvid: 'BV2', aid: 23, title: 'two' }
              ]
            }
          ]
        }
      }
    if (u.pathname.endsWith('home/seasons_series'))
      return { items_lists: { seasons_list: [{ meta, archives: [v] }] } }
    return Response.json({ code: -352 })
  })
  const page = await request('playlistId', 'season77_12')
  expect(page).toMatchObject({
    more: false,
    total: 2,
    album: { tracks: 2 },
    songs: [{ title: 'one' }, { title: 'two' }]
  })
  expect(calls.find((u) => u.pathname.endsWith('home/seasons_series'))?.searchParams.has('w_rid')).toBe(
    true
  )
  meta.mid = 78
  await expect(request('playlistId', 'season77_12')).rejects.toThrow('restricted')
})
it('keeps a partial collection visible, without requesting a private season or inventing another page', async () => {
  let code = -352
  const calls = fixture((u) => {
    if (u.pathname.endsWith('seasons_archives_list')) return Response.json({ code })
    if (u.pathname.endsWith('/view')) return { ...v, ugc_season: { id: 4444, mid: 77 } }
    return {
      items_lists: {
        seasons_list: [{ meta: { mid: 77, season_id: 12, total: 36, name: 'set' }, archives: [v] }]
      }
    }
  })
  expect(await request('playlistId', 'season77_12')).toMatchObject({
    total: 36,
    more: false,
    bili: { partial: 'seasonPreview' }
  })
  code = -403
  const before = calls.length
  await expect(request('playlistId', 'season77_12')).rejects.toThrow('restricted')
  expect(calls.length).toBe(before + 1)
})
it.each([
  [true, 1, 20, 1, undefined, true],
  [true, 1, 14, 1, undefined, false],
  [true, 2, 3, 2, undefined, false],
  [true, 1, 0, 1, undefined, false],
  [false, 1, 20, 20, 20, false],
  [false, 1, 20, 23, 23, true],
  [false, 2, 3, 23, 23, false]
] as const)(
  'paginates collection directories by response type (home=%s, page=%i, rows=%i, reported=%i)',
  async (home, page, count, reported, total, more) => {
    const groups = Array.from({ length: count }, (_, i) => ({
      meta: { mid: 77, season_id: (page - 1) * 20 + i + 1, name: 'collection ' + i }
    }))
    fixture((url) => {
      if (home && url.pathname.endsWith('seasons_series_list')) return Response.json({ code: -352 })
      return {
        items_lists: {
          page: { page_num: page, page_size: 20, total: reported },
          seasons_list: groups,
          series_list: []
        }
      }
    })
    const result = await request('userCollectionsId', '77', page)
    expect(result.items).toHaveLength(count)
    expect(result.more).toBe(more)
    expect(result.total).toBe(total)
    expect(result.bili?.partial).toBe(home ? 'directoryPreview' : undefined)
  }
)
it('rejects restricted collection directories and mismatched page numbers', async () => {
  const calls = fixture(() => Response.json({ code: -403 }))
  await expect(request('userCollectionsId', '77')).rejects.toThrow('restricted')
  expect(calls).toHaveLength(1)
  fixture(() => ({ items_lists: { page: { page_num: 1, total: 1 }, series_list: [] } }))
  await expect(request('userCollectionsId', '77', 2)).rejects.toThrow('schema page')
})
it('uses the first trusted public episode cover when the collection art cannot be loaded', async () => {
  const group = {
    meta: { mid: 77, season_id: 12, name: 'test', total: 1, cover: 'https://untrusted.example/image.jpg' },
    archives: [v],
    page: { total: 1 }
  }
  fixture((u) =>
    u.pathname.endsWith('seasons_series_list') ? { items_lists: { seasons_list: [group] } } : group
  )
  expect((await request('userCollectionsId', '77')).items[0].image).toBe(v.pic)
  expect((await request('playlistId', 'season77_12')).album?.item.image).toBe(v.pic)
})
it('distinguishes a low-resolution original from a missing stream tier, including vertical video', () => {
  const info = { requested: 64, returned: 64, available: [64, 16] }
  expect(biliQualityNote({ ...info, sourceSize: [512, 288] }, 720, 512, 288, false)).toBe('已达片源尺寸')
  expect(biliQualityNote({ ...info, requested: 32, returned: 16 }, 480, 639, 360, true)).toBe(
    'Requested tier unavailable'
  )
  expect(biliQualityNote({ ...info, returned: 16 }, 720, 360, 640, true)).toBe('Lower tier returned')
  expect(biliQualityNote(info, 720, 720, 1280, true)).toBe('')
  expect(biliQualityNote(info, 720, 0, 0, true)).toBe('')
})
it('keeps the public chart excerpt marked and retains statistic.play', async () => {
  fixture((u) =>
    u.pathname.endsWith('of-menu')
      ? new Response(null, { status: 404 })
      : u.pathname.endsWith('menu/rank')
        ? { data: [{ menuId: 77, title: 'list', audios: [{ id: 13 }] }] }
        : { id: 13, title: 'sample', statistic: { sid: 13, play: 108 } }
  )
  expect(await request('playlistId', '77')).toMatchObject({
    songs: [{ remote: { playCount: 108, catalogueMatch: true } }],
    more: false,
    bili: { partial: 'excerpt' }
  })
})
it('does not turn playlist metadata into a false empty playlist', async () => {
  fixture((u) =>
    u.pathname.endsWith('of-menu')
      ? new Response(null, { status: 404 })
      : u.pathname.endsWith('menu/rank')
        ? { data: [] }
        : { menuId: 77, title: 'list', uid: 7, collectionId: 0 }
  )
  expect((await request('playlistId', '77')).bili?.partial).toBe('missing')
})
it('checks the folder ID, creator and type before mapping mixed media', async () => {
  let owner = 15
  fixture((u) =>
    u.pathname.endsWith('of-menu')
      ? new Response(null, { status: 404 })
      : u.pathname.endsWith('menu/rank')
        ? { data: [] }
        : u.pathname.endsWith('menu/info')
          ? { menuId: 77, title: 'list', uid: 7, collectionId: 88 }
          : {
              info: { id: 88, title: 'list', upper: { mid: owner }, media_count: 4 },
              medias: [
                { id: 13, type: 12, title: 'audio', cnt_info: { play: 108 } },
                { ...v, type: 2, id: v.aid },
                { type: 99, id: 11, title: 'bad' },
                { type: 12, id: 45, attr: 1, title: 'deleted' }
              ],
              has_more: false
            }
  )
  await expect(request('playlistId', '77')).rejects.toThrow('schema owner')
  owner = 7
  const page = await request('playlistId', '77')
  expect(page.songs.map((t) => t.remote?.id)).toEqual(['13', bvid])
  expect(page.songs[0].remote?.playCount).toBe(108)
  expect(page.bili?.partial).toBe('filtered')
  await expect(request('playlistId', 'ml99')).rejects.toThrow('schema folder')
  expect((await playlistInfo('BI', 'ml88', sig())).tracks).toBe(4)
})
it('maps MA chart entries to separate linked videos and verifies the original folder owner', async () => {
  const calls = fixture((u) => {
    if (u.pathname.endsWith('music_list'))
      return {
        list: [
          { music_id: 'MA123', music_title: 'title', mv_bvid: bvid, creation_bvid: 'BV2', rank: 1 },
          { music_id: 'MA222', music_title: 'no links' }
        ]
      }
    if (u.pathname.endsWith('/detail')) return { fav_mid: 107, all_fid: 88, listen_fid: 92 }
    const id = u.searchParams.get('media_id')
    return { info: { id, title: 'set', upper: { mid: id === '8807' ? 107 : 200 } } }
  })
  const result = await request('rankId', '1_459')
  expect(result.items.map((i) => i.id)).toEqual(['ml8807'])
  expect(result.songs).toHaveLength(0)
  expect(result.bili?.chart?.[0]).toMatchObject({ musicId: 'MA123', mv: bvid, creation: 'BV2' })
  expect(result.bili?.chart?.[1].mv).toBeUndefined()
  expect(calls.some((u) => u.pathname.includes('/web/url'))).toBe(false)
})
it('pins both newest issues and fetches covers only for featured charts and the opened archive', async () => {
  const calls = fixture((u) => {
    if (u.pathname.endsWith('all_period')) {
      const type = Number(u.searchParams.get('list_type'))
      return {
        list: {
          2026: [
            { ID: type, publish_time: 1000 },
            { ID: type + 10, publish_time: 2000 * type }
          ]
        }
      }
    }
    if (u.pathname.endsWith('/detail')) return { cover_url: 'https://i0.hdslb.com/bfs/a.jpg' }
    return { list: [{ music_id: 'MA13', music_title: 'test' }] }
  })
  const list = await request('rank', '')
  expect(list.items.slice(0, 2).map((t) => t.id)).toEqual(['1_11', '2_12'])
  expect(list.items[0].image).toBeTruthy()
  await request('rankId', '1_11')
  expect(calls.filter((u) => u.pathname.endsWith('/detail'))).toHaveLength(2)
  const opened = await request('rankId', '2_2')
  expect(opened.album).toMatchObject({ item: { id: '2_2', kind: 'rank' }, tracks: 1 })
  expect(calls.filter((u) => u.pathname.endsWith('/detail'))).toHaveLength(3)
})
it('keeps role credits separate from uploader IDs and checks linked video CID', async () => {
  let cid = 22
  fixture((u) => {
    if (u.pathname.endsWith('/view')) return v
    if (u.pathname.endsWith('/member/song')) return [{ type: 2, list: [{ name: 'writer', mid: 0 }] }]
    if (u.pathname.endsWith('/tag/song')) return [{ info: 'tag' }]
    if (u.pathname.endsWith('/stat/song')) return { sid: 13598, play: 99 }
    return { id: 13598, title: 'song', uid: 7, uname: 'up', bvid, aid: v.aid, cid }
  })
  const result = await request('biliInfoId', '13598')
  expect(result.bili).toMatchObject({ tags: ['tag'], credits: [{ role: 2, names: ['writer'] }], plays: 99 })
  expect(result.songs.map((s) => s.remote?.id)).toEqual(['13598', bvid + '_p2_22'])
  cid = 33
  expect((await request('biliInfoId', '13598')).songs).toHaveLength(1)
})
it('keeps chapters and background music scoped to one CID and filters remote preview URLs', async () => {
  let cid = 22
  fixture((u) => {
    if (u.pathname.endsWith('/detail'))
      return {
        View: {
          ...v,
          ugc_season: {
            id: 9,
            mid: 77,
            sections: [
              {
                episodes: [
                  { bvid: 'BVepisode1', title: '第一集', arc: { pic: 'https://i0.hdslb.com/episode1.jpg' } },
                  { bvid: 'BVepisode2', title: '第二集', pic: 'https://i0.hdslb.com/episode2.jpg' },
                  { bvid: 'BVepisode3', title: '第三集', cover: 'https://i0.hdslb.com/episode3.jpg' }
                ]
              }
            ]
          }
        },
        Tags: [{ tag_name: 'song' }]
      }
    if (u.pathname.endsWith('/v2'))
      return {
        cid,
        aid: v.aid,
        bgm_info: { music_title: 'track' },
        need_login_subtitle: true,
        subtitle: { subtitles: [{ lan_doc: 'hidden' }] },
        view_points: [{ from: 3, content: 'first' }]
      }
    if (u.pathname.endsWith('/videoshot'))
      return {
        img_x_len: 10,
        img_y_len: 10,
        img_x_size: 160,
        img_y_size: 90,
        image: ['https://bad.invalid/a.jpg'],
        index: [0, 0, 20]
      }
    return 'description'
  })
  const page = await request('biliInfoId', 'av170001_p2')
  expect(page.bili).toMatchObject({
    chapters: [{ title: 'first', seconds: 3 }],
    bgm: 'track',
    subtitles: [],
    description: 'description',
    episodes: [
      { id: 'BVepisode1', title: '第一集', cover: 'https://i0.hdslb.com/episode1.jpg' },
      { id: 'BVepisode2', title: '第二集', cover: 'https://i0.hdslb.com/episode2.jpg' },
      { id: 'BVepisode3', title: '第三集', cover: 'https://i0.hdslb.com/episode3.jpg' }
    ]
  })
  expect(page.bili?.preview).toBeUndefined()
  cid = 11
  expect((await request('biliInfoId', bvid + '_p2')).bili?.bgm).toBeUndefined()
  await expect(request('biliInfoId', bvid + '_p2_11')).rejects.toThrow('schema cid')
})
it('accepts only trusted associated LRC files, never an arbitrary address', async () => {
  let url = 'https://evil.invalid/bfs/music/test.lrc'
  const calls = fixture((u) =>
    u.pathname.endsWith('/lyric')
      ? ''
      : u.pathname.endsWith('/info')
        ? { id: 13598, lyric: url }
        : new Response('[00:01.20]demo')
  )
  expect(await lyrics(audio(), sig())).toBeUndefined()
  expect(calls).toHaveLength(2)
  url = 'http://i0.hdslb.com/bfs/music/test.lrc'
  expect((await lyrics(audio(), sig()))?.lyric).toContain('demo')
  expect(calls.at(-1)?.protocol).toBe('https:')
})
it('binds opaque reply cursors to one parent, page and ordering', async () => {
  const calls = fixture((u) => {
    if (u.pathname.endsWith('/view')) return v
    const first = JSON.parse(u.searchParams.get('pagination_str')!).offset === ''
    return {
      replies: [
        {
          type: 1,
          oid: v.aid,
          rpid: first ? 71 : 72,
          member: { uname: 'abc' },
          content: { message: 'text' }
        }
      ],
      cursor: { all_count: 500, is_end: !first, pagination_reply: { next_offset: 'provider-position' } }
    }
  })
  const first = await request('comments', 'new.video.' + bvid + '_p1_11')
  expect(first.cursor).toMatch(/^\d+$/)
  expect(first.total).toBe(500)
  await expect(request('comments', 'hot.video.' + bvid + '.' + first.cursor, 2)).rejects.toThrow('cursor')
  const next = await request('comments', 'new.video.' + bvid + '.' + first.cursor, 2)
  expect(next.more).toBe(false)
  expect(next.threads?.[0].id).toBe('72')
  expect(calls.filter((x) => x.pathname.endsWith('/view'))).toHaveLength(1)
})
it('preserves known totals when no root comments are returned', async () => {
  fixture((u) =>
    u.pathname.endsWith('/count') ? { count: 12 } : { replies: null, cursor: { all_count: 0 } }
  )
  expect(await request('comments', 'new.song.99')).toMatchObject({ more: false, total: 12, threads: [] })
})
