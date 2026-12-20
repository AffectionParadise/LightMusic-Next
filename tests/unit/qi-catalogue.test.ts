import { afterEach, expect, it, vi } from 'vitest'
import { querySource, pageFor } from '../../src/services/providers'
import { artistInput } from '../../src/shared/artist'
import { albumInput } from '../../src/shared/album'
import { playlistInput, playlistLink } from '../../src/shared/playlist'
import { relatedTerm } from '../../src/shared/related'
import { discover, type Kind } from '../../src/services/catalogue/discover'
import { qiDirectory, qiId } from '../../src/services/catalogue/qiDirectory'
import { artistInfo } from '../../src/services/catalogue/artistInfo'
import { lyrics } from '../../src/services/online'
import { NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'
import { remoteTrack } from '../../src/services/media/remote'
import { sourceAdapter } from '../../src/services/sources/registry'

const signal = () => AbortSignal.timeout(4000)
const page = (kind: Kind, term = '', n = 1) => discover(kind, term, n, signal(), 'QI')
const song = (TSID: string) => ({
  TSID,
  title: TSID,
  duration: 60,
  albumAssetCode: 'P1',
  artist: [{ artistCode: 'A1', name: '作者' }]
})
function stub(read: (path: string, query: URLSearchParams, url: URL) => unknown) {
  const fetcher = vi.fn(async (input: string | URL) => {
    const url = new URL(input)
    const data = read(url.pathname.slice(4), url.searchParams, url)
    return data instanceof Response ? data : Response.json({ errno: 22000, data })
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}
afterEach(() => vi.unstubAllGlobals())

it('accepts both official origins and never resolves arbitrary links as IDs', async () => {
  for (const host of ['music.taihe.com', 'music.91q.com']) {
    const prefix = 'https://' + host
    expect(artistInput(prefix + '/artist/A1', 'NC')).toEqual({ source: 'QI', id: 'A1' })
    expect(albumInput(prefix + '/album/P1', 'NC')).toEqual({ source: 'QI', id: 'P1' })
    expect(playlistInput(prefix + '/songlist/42', 'NC')).toEqual({ source: 'QI', id: '42' })
  }
  expect(playlistInput(playlistLink('QI', '309519')!, 'NC')).toEqual({ source: 'QI', id: '309519' })
  const fetcher = stub(() => [])
  for (const prefix of ['music.taihe.com.invalid', 'user@music.taihe.com', 'music.taihe.com:81']) {
    expect(playlistInput('https://' + prefix + '/songlist/42', 'QI')).toBeUndefined()
    await expect(querySource('QI', 'https://' + prefix + '/song/T1', 1, signal())).rejects.toThrow('id')
  }
  expect(fetcher).not.toHaveBeenCalled()
})

it('maps only echoed legacy IDs, then checks the actual destination', async () => {
  stub((path, q) => {
    switch (path) {
      case 'artist/artistid2asid':
        return [{ artistid: '1', asid: 'A9' }]
      case 'artist/info':
        return { artistCode: q.get('artistCode'), name: '作者' }
      case 'artist/album':
        return { total: 1, result: [{ albumAssetCode: 'P1', title: q.get('artistCode'), trackCount: 2 }] }
      case 'album/albumid2psid':
        return [{ albumid: '2', psid: 'P1' }]
      case 'album/info':
        return {
          albumAssetCode: q.get('albumAssetCode'),
          title: 'test',
          trackList: [{ assetId: 'T1', title: 'one' }]
        }
      case 'song/songid2tsid':
        return [
          { songid: '9', tsid: 'T9' },
          { songid: '3', tsid: 'T1' }
        ]
      case 'song/info':
        return [song('T9'), song('T1')]
      default:
        throw Error('unexpected')
    }
  })
  expect((await artistInfo('QI', '1', signal())).item.id).toBe('A9')
  expect((await page('artistAlbumsId', '1')).items[0]).toMatchObject({ name: 'A9', trackCount: 2 })
  expect((await page('albumId', '2')).songs[0].remote).toMatchObject({ id: 'T1', releaseId: 'P1' })
  const [hit] = await querySource('QI', 'http://music.baidu.com/song/3', 1, signal())
  expect(hit.remote?.id).toBe('T1')
  await expect(qiId('song', '4', signal())).rejects.toThrow('schema id')
  stub(() => [{ songid: '3', tsid: 'V1' }])
  await expect(qiId('song', '3', signal())).rejects.toThrow('id')
  stub((path) => (path === 'song/songid2tsid' ? [{ songid: '3', tsid: 'T3' }] : [song('T5')]))
  await expect(querySource('QI', 'https://music.taihe.com/song/3', 1, signal())).rejects.toThrow(
    'schema id'
  )
})

it('restores partial song batches by TSID and keeps every original position', async () => {
  const fetcher = stub((path, q) => {
    if (path === 'tracklist/info')
      return {
        id: '42',
        trackCount: 4,
        trackList: ['T1', 'T2', 'T3', 'T1'].map((TSID) => ({ TSID, title: 'original', isVip: 1 }))
      }
    expect(q.get('TSID')).toBe('T1,T2,T3')
    return [song('T3'), song('T9'), song('T1')]
  })
  const result = await page('playlistId', '42')
  expect(result.songs.map((t) => [t.remote?.id, t.title, t.duration, t.remote?.isVip])).toEqual(
    ['T1', 'T2', 'T3', 'T1'].map((id) => [id, 'original', id === 'T2' ? 0 : 60, 1])
  )
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it.each(['playlistId', 'rankId'] as const)(
  'rejects unrelated %s before fetching missing data',
  async (kind) => {
    const fetcher = stub(() => ({ id: '43', bdid: 43, result: [song('T3')] }))
    await expect(page(kind, '42')).rejects.toThrow('schema id')
    expect(fetcher).toHaveBeenCalledTimes(1)
  }
)

it('keeps typed themes, filters unrelated modules, deduplicates and preserves a zero count', async () => {
  stub(() => [
    { type: 'tracklist', module_name: '民谣', result: [{ id: 1, title: '一', trackCount: 0 }] },
    {
      type: 'tracklist',
      module_name: '电子',
      result: [
        { id: 1, title: '一' },
        { id: 2, title: '二', trackCount: 5 }
      ]
    },
    { type: 'video', module_name: '歌单', result: [{ id: 3, title: '三' }] }
  ])
  const result = await page('recommended')
  expect(result.items.map((t) => [t.id, t.trackCount, t.by])).toEqual([
    ['1', 0, '民谣'],
    ['2', 5, '电子']
  ])
  expect(result.more).toBe(false)
  expect((await page('recommended', '', 2)).items).toHaveLength(0)
})

it('does not mix radio, spotlights and library pages or copy provider paths', async () => {
  stub((path) => {
    if (path === 'radio/random') return { result: [song('T1'), song('T1'), song('T2')] }
    if (path === 'banner/list')
      return {
        result: [
          { jumpType: '2', jumpLinkOutput: 'P2', title: 'Album' },
          { jumpType: 5, jumpLinkOutput: 'T1' },
          { jumpType: 5, jumpLinkOutput: 'https://invalid.test/' },
          { jumpType: 2, jumpLinkOutput: 'T2' }
        ]
      }
    if (path === 'song/info') return [song('T1')]
    if (path === 'video/recommend')
      return {
        result: [
          {
            assetCode: 'V1',
            duration: 123000,
            title: 'Video',
            originalReleaseDate: '2020-01-02T00:00:00Z',
            path: 'secret',
            allRate: [{ path: 'secret' }]
          }
        ]
      }
    if (path === 'artist/list')
      return {
        total: 35,
        result: [{ artistCode: 'A1', name: '原' }],
        recommend: [{ artistCode: 'A2', name: '荐' }]
      }
    if (path === 'tracklist/list') return { total: 31, result: [{ id: 11, title: '曲', trackCount: 12 }] }
    throw Error('unexpected')
  })
  expect(await page('qiRadio')).toMatchObject({ total: 2, more: false })
  const highlights = await page('qiBanners')
  expect(highlights.items.map((t) => t.id)).toEqual(['P2'])
  expect(highlights.songs.map((t) => t.remote?.id)).toEqual(['T1'])
  const videos = await page('qiVideos')
  expect(videos.songs[0]).toMatchObject({
    video: true,
    duration: 123,
    remote: { id: 'V1', pubTime: '2020-01-02' }
  })
  expect(JSON.stringify(videos)).not.toContain('secret')
  expect(pageFor(videos.songs[0])).toBe('https://music.91q.com/mv/V1')
  expect((await page('qiArtists')).items[0].id).toBe('A2')
  expect(await page('singers')).toMatchObject({ total: 35, more: true, items: [{ id: 'A1' }] })
  expect(await page('hot', '', 2)).toMatchObject({ total: 31, more: false, items: [{ trackCount: 12 }] })
})

it('lists all explicitly linked versions in provider order without assigning a video to any recording', async () => {
  stub((path) =>
    path === 'video/info'
      ? [{ assetCode: 'V1', trackAssetCode: ['T2', 'T1', 'T2', 'V4'] }]
      : [song('T1'), song('T2'), song('T4')]
  )
  const term = relatedTerm({ ...remoteTrack('QI', 'V1', 'MV', '', '', 0, true)[0], resourceId: 'V1' })
  const result = await page('related', term)
  expect(result.songs.map((t) => t.remote?.id)).toEqual(['T2', 'T1'])
  expect(result.songs.every((t) => !t.video && !t.remote?.mvId)).toBe(true)
  await expect(page('related', 'video.V3')).rejects.toThrow('schema id')
})

it('keeps text, synchronization and errors distinct', async () => {
  const t = remoteTrack('QI', 'T1', '歌曲', '作者')[0]
  for (const [raw, format] of [
    ['第一行\n第二行', 'txt'],
    ['[00:01.00]第一行', 'lrc'],
    ['暂无歌词', undefined],
    ['Forbidden', undefined],
    ['<html>bad</html>', undefined],
    ['{"code":403}', undefined],
    ['x\0y', undefined]
  ]) {
    stub((path) =>
      path === 'song/info'
        ? [{ TSID: 'T1', lyric: 'https://static-qianqian.taihe.com/sample.txt' }]
        : new Response(raw)
    )
    expect((await lyrics(t, signal()))?.format).toBe(format)
  }
  const fetcher = stub(() => [])
  await sourceAdapter('QI')?.lyrics?.({ ...t, video: true }, signal())
  expect(fetcher).not.toHaveBeenCalled()
})

it('retries only verified read paths for server failures and respects cancellation', async () => {
  const fetcher = stub((_p, _q, url) =>
    url.hostname === 'music.91q.com' ? new Response('', { status: 503 }) : [song('T1')]
  )
  expect((await qiDirectory('song/info', { TSID: 'T1' }, signal())).data).toHaveLength(1)
  expect(fetcher).toHaveBeenCalledTimes(2)
  await expect(qiDirectory('song/tracklink', {}, signal())).rejects.toThrow('HTTP 503')
  expect(fetcher).toHaveBeenCalledTimes(3)
  for (const status of [403, 429]) {
    const fetcher = stub(() => new Response('', { status }))
    await expect(qiDirectory('search', {}, signal())).rejects.toThrow('HTTP ' + status)
    expect(fetcher).toHaveBeenCalledTimes(1)
  }
  const denied = stub(() => Response.json({ errno: 22001 }))
  await expect(querySource('QI', '歌曲', 1, signal())).rejects.toThrow('restricted')
  const task = new AbortController()
  task.abort()
  await expect(qiDirectory('song/info', {}, task.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(denied).toHaveBeenCalledTimes(1)
})

it('repairs MV times only from matching details, keeping an unavailable video visible', async () => {
  stub((path, q) => {
    if (path === 'video/list')
      return { result: ['V1', 'V2', 'V3'].map((assetCode) => ({ assetCode, title: 'MV', duration: 0 })) }
    const id = q.get('assetCode')
    if (id === 'V2') return Response.json({ errno: 23010 })
    return [{ assetCode: 'V1', duration: 123000, originalReleaseDate: '2026-01-01', path: 'secret' }]
  })
  const { songs } = await page('mvTop')
  expect(songs.map((t) => t.duration)).toEqual([123, 0, 0])
  expect(songs.map((t) => !!t.restricted)).toEqual([false, true, false])
  expect(songs[0].remote).toMatchObject({ duration: 123, pubTime: '2026-01-01' })
  expect(JSON.stringify(songs)).not.toContain('secret')
})

it('uses the exact MV list record for display and linked songs only after a missing detail', async () => {
  let linked = true
  const fetcher = stub((path, q) => {
    if (path === 'video/info') return Response.json({ errno: 23010 })
    if (path === 'video/list') {
      expect(q.get('pageNo')).toBe('1')
      expect(q.get('pageSize')).toBe('100')
      return {
        result: [
          { assetCode: 'V2', title: '作品', trackAssetCode: ['T2'] },
          {
            assetCode: 'V1',
            title: '作品',
            artist: [{ artistCode: 'A1', name: '歌手' }],
            originalReleaseDate: '2026-02-09T12:00:00.000Z',
            playnum: 42,
            trackAssetCode: ['T1', 'T1'],
            path: 'secret',
            allRate: [{ path: 'secret' }]
          }
        ]
      }
    }
    expect(path).toBe('song/info')
    expect(q.get('TSID')).toBe('T1')
    return linked ? [song('T1')] : Response.json({ errno: 23010 })
  })
  const [video] = await querySource('QI', 'https://music.taihe.com/mv/V1', 1, signal())
  expect(video).toMatchObject({
    title: '作品',
    artist: '歌手',
    duration: 0,
    restricted: true,
    video: true,
    remote: { id: 'V1', pubTime: '2026-02-09', playCount: 42, credits: [{ id: 'A1' }] }
  })
  expect(JSON.stringify(video)).not.toContain('secret')
  for (const purpose of ['play', 'download'] as const)
    await expect(resolveMedia(video, signal(), 720, purpose)).rejects.toBeInstanceOf(NotAvailable)
  expect(fetcher).toHaveBeenCalledTimes(2)
  await expect(querySource('QI', 'V3', 1, signal())).rejects.toThrow('schema 23010')
  expect(fetcher).toHaveBeenCalledTimes(4)
  expect((await page('related', 'video.V1')).songs.map((t) => t.remote?.id)).toEqual(['T1'])
  linked = false
  expect(await page('related', 'video.V1')).toMatchObject({ songs: [], more: false })
})

it('does not search the MV list after cancellation, a denied lookup or a mismatched detail', async () => {
  for (const [reply, reason] of [
    [Response.json({ errno: 22001 }), 'restricted'],
    [Response.json({ errno: 23001 }), 'schema 23001'],
    [Response.json({ errno: 22000, data: [{ assetCode: 'V2' }] }), 'schema id'],
    [new Response('', { status: 429 }), 'HTTP 429']
  ] as const) {
    const fetcher = stub(() => reply)
    await expect(querySource('QI', 'V1', 1, signal())).rejects.toThrow(reason)
    expect(fetcher).toHaveBeenCalledTimes(1)
  }
  const task = new AbortController()
  const fetcher = stub(() => {
    task.abort()
    return Response.json({ errno: 23010 })
  })
  await expect(querySource('QI', 'V1', 1, task.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetcher).toHaveBeenCalledTimes(1)
})
