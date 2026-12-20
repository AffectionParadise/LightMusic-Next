import { afterEach, expect, it, vi } from 'vitest'
import { miguInfo, miguCover, miguPortrait, miguResource } from '../../src/services/catalogue/miguInfo'
import { artistInfo } from '../../src/services/catalogue/artistInfo'
import { discover } from '../../src/services/catalogue/discover'
import { completeMiguTrack, miguTrack } from '../../src/services/sources/mg/songs'
import mg from '../../src/services/sources/mg'
import { artistInput, artistLink } from '../../src/shared/artist'
import { playlistInput, playlistLink } from '../../src/shared/playlist'
import { pageable } from '../../src/shared/catalogue'

const signal = () => new AbortController().signal
const page = (kind: Parameters<typeof discover>[0], n = 1) => discover(kind, '', n, signal(), 'MG')
const song = {
  resourceType: '2',
  songName: '原版',
  copyrightId: 'AB123',
  songId: '2768',
  contentId: '600902000006889322'
}
const cover = '/data/resource-service/file-down/aa/BB-1.jpg'
const origin = 'https://d.musicapp.migu.cn'
afterEach(() => {
  vi.unstubAllGlobals()
})

it('repairs absent song and playlist images by exact ID with a bounded request count', async () => {
  const urls: URL[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    urls.push(u)
    if (u.hostname === 'jadeite.migu.cn')
      return Response.json({
        songResultData: {
          resultList: [Array.from({ length: 6 }, (_, i) => ({ ...song, copyrightId: 'A' + i }))]
        },
        songListResultData: { result: [{ id: '213040094', name: '精选' }] }
      })
    if (u.searchParams.get('resourceType') === '2021')
      return Response.json({
        resource: [{ musicListId: '213040094', title: '精选', imgItem: { img: origin + cover } }]
      })
    return Response.json({
      resource: [{ ...song, copyrightId: u.searchParams.get('copyrightId'), albumImgs: [{ img: cover }] }]
    })
  })
  const songs = await mg.search('原版', 1, signal())
  expect(songs).toHaveLength(6)
  expect(songs.filter((t) => t.remote?.albumThumbUrl === origin + cover)).toHaveLength(4)
  expect(urls).toHaveLength(5)
  const playlists = await discover('playlist', '精选', 1, signal(), 'MG')
  expect(playlists.items[0].image).toBe(origin + cover)
  expect(urls).toHaveLength(7)
})
it('round-trips public v5 links and keeps old links without mixing resource types', () => {
  const artist = { source: 'MG', id: '112' }
  const list = { source: 'MG', id: '225068708' }
  const root = 'https://music.migu.cn/'
  const base = root + 'v5/#/'
  expect(artistLink('MG', artist.id)).toBe(base + 'singerDetail?id=112')
  expect(artistInput(artistLink('MG', artist.id)!, 'NC')).toEqual(artist)
  expect(artistInput(base + 'singerDetail?singerId=112', 'NC')).toEqual(artist)
  expect(artistInput(root + 'v3/music/artist/112/song', 'NC')).toEqual(artist)
  expect(artistInput(base + 'singerDetail?id=112&singerId=113', 'NC')).toBeUndefined()
  expect(playlistInput(playlistLink('MG', list.id)!, 'NC')).toEqual(list)
  expect(playlistInput(root + 'v3/music/playlist/225068708', 'NC')).toEqual(list)
  for (const path of [
    '/evil.example/playlist?playlistId=1',
    'playlist?playlistId=1&playlistId=2',
    'playlist?playlistId=1&playlistType=radio'
  ])
    expect(playlistInput(base + path, 'MG')).toBeUndefined()
  const [song] = miguTrack({ copyrightId: 'abc', songName: '歌曲' })
  expect(mg.page({ ...song, video: true }, '600906000000423829')).toBe('')
})
it('uses trusted relative images and selects each singer by ID', async () => {
  expect(miguCover(cover)).toBe(origin + cover)
  for (const path of ['//example.org/x', '/data/other/1', cover + '/../x', cover + '%2f', '/data/oss/../x'])
    expect(miguCover(path)).toBeUndefined()
  vi.stubGlobal('fetch', async () =>
    Response.json({
      resource: [
        {
          ...song,
          singerImg: {
            '208': { miguImgItems: [{ img: '/data/oss/a.jpg' }] },
            '209': { miguImgItems: [{ img: '/data/oss/b.jpg' }, { img: cover, imgSizeType: '03' }] }
          }
        }
      ]
    })
  )
  await miguInfo('AB123', signal())
  expect(miguPortrait('208')).toBe(origin + '/data/oss/a.jpg')
  expect(miguPortrait('209')).toBe(origin + cover)
})

it('keeps recordings separate and restores only an exact legacy content or song ID', async () => {
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json({ code: '000000', resource: url.includes('copyrightId=') ? [] : [song] })
  )
  for (const id of [song.songId, song.contentId]) expect(await miguInfo(id, signal())).toEqual(song)
  await expect(miguResource('2', '2769', signal())).rejects.toThrow('id')
  await expect(miguResource('2', '2768,2769', signal())).rejects.toThrow('id')
  await expect(miguResource('D', song.contentId, signal())).rejects.toThrow('id')
  const [t] = miguTrack({ ...song, songName: '保留版本' })
  const key = t.id
  completeMiguTrack(t, { ...song, copyrightId: 'other', length: 69 })
  expect(t.duration).toBe(0)
  completeMiguTrack(t, {
    ...song,
    length: '04:28',
    disc: 'Disc 1',
    trackNumber: 2,
    album: '唱片',
    albumId: '9',
    opNumItem: { playNum: 123 },
    artists: Array.from({ length: 13 }, (_, i) => ({ id: String(i + 1), name: '歌手' + i })),
    rateFormats: [{ url: 'secret' }]
  })
  expect(t).toMatchObject({
    title: '保留版本',
    duration: 268,
    id: key,
    album: '唱片',
    remote: { duration: 268, releaseId: '9', playCount: 123, disc: 'Disc 1', trackNumber: '2' }
  })
  expect(t.remote?.credits).toHaveLength(13)
  expect(JSON.stringify(t)).not.toContain('secret')
})

it('deduplicates in-flight requests without caching access decisions or aborting a second reader', async () => {
  const get = vi.fn(async (_url: string, { signal }: { signal: AbortSignal }) => {
    await new Promise((resolve) => setTimeout(resolve, 5))
    signal.throwIfAborted()
    return Response.json({ resource: [song] })
  })
  vi.stubGlobal('fetch', get)
  const c = new AbortController()
  const a = miguInfo('AB123', c.signal),
    b = miguInfo('AB123', signal())
  c.abort()
  await expect(a).rejects.toMatchObject({ name: 'AbortError' })
  await expect(b).resolves.toEqual(song)
  expect(get).toHaveBeenCalledTimes(1)
  await miguInfo('AB123', signal())
  expect(get).toHaveBeenCalledTimes(2)
})

it('paginates the full new song column without issuing per-song lookups', async () => {
  const contents = Array.from({ length: 31 }, (_, i) => ({
    relationType: 4001,
    objectInfo: { ...song, copyrightId: 'C' + i, duration: 100, playNumDesc: '1.2万', img3: cover }
  }))
  const fetch = vi.fn(async () => Response.json({ code: '000000', data: { columnInfo: { contents } } }))
  vi.stubGlobal('fetch', fetch)
  expect(pageable('MG', 'new')).toBe(true)
  expect(await page('new')).toMatchObject({ total: 31, more: true })
  expect(await page('new', 2)).toMatchObject({
    total: 31,
    more: false,
    songs: [{ duration: 100, remote: { id: 'C30', playCount: 12000 } }]
  })
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('keeps homepage rows when optional repairs fail and does not repeat fixed cards', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('music-index-show'))
      return Response.json({
        code: '000000',
        data: {
          contents: [
            {
              contents: [
                { ...song, resType: 2 },
                { ...song, resType: 2, copyrightId: 'B' }
              ]
            }
          ]
        }
      })
    if (url.includes('copyrightId=AB123')) return Response.json({ resource: [{ ...song, length: 200 }] })
    throw Error('offline')
  })
  expect(await page('new')).toMatchObject({ more: false, songs: [{ duration: 200 }, { duration: 0 }] })
  expect(await page('recommended', 2)).toMatchObject({ more: false, items: [] })
})

it('uses different feeds for latest and hot, preserving the page and never following a supplied URL', async () => {
  const urls: URL[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(new URL(url))
    const itemList = [
      { actionUrl: 'mgmusic://song-list-info?id=222', title: '歌单', barList: [{ title: '1.2万' }] }
    ]
    return Response.json({
      code: '000000',
      data: { nextPageUrl: 'https://example.org', contentItemList: [{ itemList }] }
    })
  })
  expect(pageable('MG', 'latestPlaylists')).toBe(true)
  expect(await page('latestPlaylists', 2)).toMatchObject({
    more: true,
    items: [{ id: '222', plays: 12000 }]
  })
  await page('hot')
  expect(urls.map((u) => [u.searchParams.get('type'), u.searchParams.get('start')])).toEqual([
    ['2', '2'],
    ['1', '1']
  ])
})

it('uses the specific search group for counts, page boundaries and descriptions', async () => {
  const result = [
    {
      id: '112',
      name: '歌手',
      songCount: 20,
      albumCount: 2,
      mvCount: 7,
      singerPicUrl: cover,
      musicNum: '100',
      userId: 'creator',
      intro: '精选',
      desc: '专辑介绍',
      publishDate: '2026-04-23'
    }
  ]
  const group = { totalCount: 31, result }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      resultNum: 1000,
      singerResultData: group,
      albumResultData: group,
      songListResultData: group,
      songResultData: { totalCount: 31, resultList: [[song, { ...song, copyrightId: 'B' }]] }
    })
  )
  const get = (kind: 'artist' | 'album' | 'playlist') => discover(kind, '词', 2, signal(), 'MG')
  expect(await get('artist')).toMatchObject({
    more: false,
    total: 31,
    items: [{ trackCount: 20, albumCount: 2, mvCount: 7 }]
  })
  expect(await get('album')).toMatchObject({
    items: [{ published: '2026-04-23', description: '专辑介绍' }]
  })
  expect(await get('playlist')).toMatchObject({
    items: [{ creatorId: 'creator', trackCount: 100, description: '精选' }]
  })
  const second = await mg.searchPage('词', 2, signal())
  expect(second.more).toBe(false)
  expect(second.songs).toHaveLength(2)
})
it('combines the singer biography with header counts only for matching IDs', async () => {
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(
      url.includes('resourceinfo')
        ? {
            code: '000000',
            resource: [
              {
                resourceType: '2002',
                singerId: '123',
                summary: '人物简介',
                followNums: '128',
                imgs: [{ img: cover }]
              }
            ]
          }
        : {
            code: '000000',
            data: {
              contents: [
                { contents: [{ txt: '歌手', singerId: new URL(url).searchParams.get('singerId') }] },
                { contents: [{ action: 'album', txt2: '8' }] }
              ]
            }
          }
    )
  )
  expect(await artistInfo('MG', '123', signal())).toMatchObject({
    description: '人物简介',
    fans: 128,
    albums: 8,
    item: { image: origin + cover }
  })
  expect((await artistInfo('MG', '124', signal())).description).toBeFalsy()
})
