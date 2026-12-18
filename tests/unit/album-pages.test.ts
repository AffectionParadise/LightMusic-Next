import { it, expect, vi, afterEach } from 'vitest'
import { albumInput, albumLink } from '../../src/shared/album'
import { discover } from '../../src/services/catalogue/discover'
import { withAlbum } from '../../src/services/catalogue/collectionInfo'
import { stream } from '../../src/services/online'
import { ncSearch } from '../../src/services/search/searchApi'
import { NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'
import { remoteTrack } from '../../src/services/media/remote'
import { publicInfo } from '../../src/main/library/library'
vi.mock('electron', () => ({ dialog: {}, shell: {} }))
afterEach(() => vi.unstubAllGlobals())
const sig = () => AbortSignal.timeout(5000)
const album = (source: string, id: string, page = 1) => discover('albumId', id, page, sig(), source)
it.each([
  ['NC', '23'],
  ['KG', '24'],
  ['QQ', '00aBc'],
  ['KW', '25'],
  ['MG', '26'],
  ['QI', 'P12'],
  ['LZ', 'album-2'],
  ['DT', '27']
])('normalizes %s album links locally', (source, id) => {
  expect(albumInput(albumLink(source, id)!, 'QQ')).toEqual({ source, id })
})
it('accepts long IDs without rounding, rejects unrelated, privileged and malformed routes', () => {
  const id = '7140464612995349143'
  expect(albumInput(id, 'QS')).toEqual({ source: 'QS', id })
  for (const input of [
    'file:///album/012',
    'https://music.163.com.evil.test/album?id=1',
    'https://music.163.com/playlist?id=1',
    'https://a@music.163.com/#/album?id=1',
    'https://music.163.com:4321/#/album?id=1',
    'https://music.163.com/#//example.org/album?id=1',
    'https://music.163.com/#/album?id=1%26more',
    '0',
    '-12'
  ])
    expect(albumInput(input, 'NC')).toBeUndefined()
})
it('checks exact NetEase paths for cloud search and both media purposes', async () => {
  const paths: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const { pathname, host } = new URL(url)
    if (host === 'cdn.music.126.net')
      return new Response('ID3-test', { headers: { 'content-type': 'audio/mpeg' } })
    expect(host).toBe('interface.music.163.com')
    expect(init.method).toBe('POST')
    paths.push(pathname)
    if (pathname === '/eapi/cloudsearch/pc')
      return Response.json({ code: 200, result: { albums: [{ id: 90 }] } })
    return Response.json({
      code: 200,
      data: [
        { id: 42, url: 'https://cdn.music.126.net/test.mp3', freeTrialInfo: null, type: 'mp3', code: 200 }
      ]
    })
  })
  expect((await ncSearch('test', 10, 1, sig())).albums).toHaveLength(1)
  const [t] = remoteTrack('NC', 42, '曲目', '歌手')
  for (const use of ['play', 'download'] as const)
    await (await stream(t, null, sig(), 128000, use)).body?.cancel()
  expect(paths).toEqual([
    '/eapi/cloudsearch/pc',
    '/eapi/song/enhance/player/url/v1',
    '/eapi/song/enhance/player/url/v1'
  ])
})
it('preserves the ordered duplicate across album pages and strips untrusted metadata', async () => {
  const artist = { name: '歌手', id: 4 }
  const release = {
    id: 123,
    name: '唱片',
    artist,
    artists: [artist],
    description: '<p>简介：夏日</p><script>bad()</script>',
    tags: ['摇滚', '摇滚'],
    company: '厂牌',
    publishTime: Date.UTC(2021, 5, 7, 17),
    picUrl: 'file:///test'
  }
  vi.stubGlobal('fetch', async () =>
    Response.json({
      code: 200,
      album: release,
      songs: Array.from({ length: 31 }, (_, i) => ({
        id: (i % 30) + 1,
        name: '音乐',
        ar: [artist],
        dt: 10000
      }))
    })
  )
  const first = await album('NC', '123'),
    second = await album('NC', '123', 2)
  expect(first).toMatchObject({
    total: 31,
    more: true,
    album: {
      item: { kind: 'album', name: '唱片', id: '123', by: '歌手' },
      ownerId: '4',
      description: '夏日',
      tags: ['摇滚'],
      company: '厂牌',
      published: '2021-06-08'
    }
  })
  expect(first.album?.item.image).toBeFalsy()
  expect(first.songs).toHaveLength(30)
  expect(second.songs).toHaveLength(1)
  expect(second.more).toBe(false)
  expect(second.songs[0]).toMatchObject({
    id: first.songs[0].id,
    album: '唱片',
    remote: { releaseId: '123' }
  })
  await expect(album('NC', '120')).rejects.toThrow('schema id')
})
it('reads both types of Migu album, maps performers and duration without carrying download flags', async () => {
  const seen: string[] = []
  const mg = {
    albumId: '77',
    title: '春天',
    singer: '歌手',
    singerId: '12',
    publishTime: '20240405',
    songItems: [
      {
        copyrightId: 'AA66',
        songName: '风',
        artists: [{ name: '歌手', id: '12' }],
        length: '00:04:26',
        isDownload: '0'
      }
    ]
  }
  vi.stubGlobal('fetch', async (input: string) => {
    const type = new URL(input).searchParams.get('resourceType')!
    seen.push(type)
    return Response.json({ code: '000000', resource: seen.length === 1 ? [] : [mg] })
  })
  const a = await album('MG', '77')
  expect(seen).toEqual(['2003', '5'])
  expect(a.album).toMatchObject({ published: '2024-04-05', ownerId: '12', tracks: 1 })
  expect(publicInfo(a.songs[0])).toMatchObject({
    duration: 266,
    title: '风',
    album: '春天',
    releaseId: '77',
    credits: [{ name: '歌手', id: '12' }],
    noDownload: false
  })
  await expect(stream(a.songs[0], null, sig(), 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(seen).toEqual(['2003', '5', '2'])
  expect(a.songs[0].remote).not.toHaveProperty('canDownload')
  await expect(album('MG', '78')).rejects.toThrow('schema id')
  expect(seen).toEqual(['2003', '5', '2', '2003'])
})
it('does not retry the digital album endpoint on a service restriction', async () => {
  const request = vi.fn(async () => new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', request)
  await expect(album('MG', '77')).rejects.toThrow()
  expect(request).toHaveBeenCalledTimes(1)
})
it('uses the delivered Migu recording despite conflicting resource flags', async () => {
  const [song] = remoteTrack('MG', 'AA66', '歌名', '歌手')
  let meta: Record<string, unknown> = {}
  let deny = false
  const original = { copyrightId: 'AA66', contentId: 5 }
  let calls = 0
  vi.stubGlobal('fetch', async (input: string) => {
    if (input.includes('resourceinfo.do')) return Response.json({ resource: [{ ...original, ...meta }] })
    calls++
    return Response.json({
      code: '000000',
      data: { song: original, canDownload: !deny, url: 'https://music.migu.cn/a.mp3' }
    })
  })
  for (meta of [{}, { isDownload: 0 }, { isDownload: '1', canDownload: '0', vipType: 1 }])
    await expect(resolveMedia(song, sig(), 128000, 'download')).resolves.toBe('https://music.migu.cn/a.mp3')
  for (meta of [
    { canDownload: 1, needEncrypt: '1' },
    { isDownload: 1, copyrightId: 'BB66' }
  ])
    await expect(resolveMedia(song, sig(), 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(calls).toBe(3)
  deny = true
  meta = { isDownload: '1' }
  await expect(resolveMedia(song, sig(), 128000, 'download')).rejects.toMatchObject({
    detail: 'audio-download'
  })
  deny = false
  meta = { isDownload: '1' }
  await expect(resolveMedia(song, sig(), 128000, 'download')).resolves.toBe('https://music.migu.cn/a.mp3')
})
it('uses Qianqian album asset IDs, rate map and inherited artist data', async () => {
  const data = {
    title: '夏天',
    albumAssetCode: 'P888',
    artist: [{ name: '作者', artistCode: 'A123' }],
    releaseDate: '2024-08-09',
    lang: '国语',
    genre: '民谣,流行',
    trackList: [
      { assetId: 'T1', title: '曲目', duration: 209, rateFileInfo: { '320': {} } },
      { TSID: 'T2', title: '曲目二' }
    ]
  }
  vi.stubGlobal('fetch', async () => Response.json({ errno: 22000, data }))
  const a = await album('QI', 'P888')
  expect(a.album).toMatchObject({
    published: '2024-08-09',
    ownerId: 'A123',
    tracks: 2,
    language: '国语',
    tags: ['民谣', '流行']
  })
  expect(a.songs[0]).toMatchObject({
    title: '曲目',
    artist: '作者',
    duration: 209,
    album: '夏天',
    remote: { id: 'T1', releaseId: 'P888', qualityType: 2 }
  })
  expect(a.songs[1].remote?.id).toBe('T2')
  await expect(album('QI', 'P889')).rejects.toThrow('schema id')
})
it('keeps legitimate tracks if the optional release summary is unavailable', () => {
  const songs = remoteTrack('QQ', 'A1', '曲目', '歌手', '唱片')
  const a = withAlbum({ songs, items: [], total: 32 }, 'QQ', 'B1', { name: undefined })
  expect(a.album).toMatchObject({ item: { name: '唱片', by: '歌手', id: 'B1' }, tracks: 32 })
  expect(a.songs[0].remote?.releaseId).toBe('B1')
})
it('uses the live track count if the album summary still reports zero', () => {
  const songs = remoteTrack('KG', '123', '歌', '歌手', '新碟')
  const page = withAlbum({ items: [], songs, total: 1 }, 'KG', '22', {
    tracks: 0,
    name: '新碟',
    published: '2023-02-29'
  })
  expect(page.album?.tracks).toBe(1)
  expect(page.album?.published).toBeUndefined()
})
it('checks the current resource despite contradictory Migu album flags', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      code: '000000',
      resource: [
        {
          albumId: '12',
          title: '夏',
          songItems: [{ copyrightId: 'AA11', songName: '夏天', isDownload: '0', canDownload: 1 }]
        }
      ]
    })
  )
  const a = await album('MG', '12')
  expect(publicInfo(a.songs[0]).noDownload).toBe(false)
  expect(a.songs[0].remote).not.toHaveProperty('canDownload')
  await expect(stream(a.songs[0], null, sig(), 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
})
