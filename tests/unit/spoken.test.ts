import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { programInput, radioInput } from '../../src/shared/radio'
import { stream } from '../../src/services/online'
import { remoteTrack } from '../../src/services/media/remote'
import { parsePodcast, publicEpisode } from '../../src/services/sources/xm/podcast'
import { meAudio } from '../../src/services/media/meAudio'
import { NotAvailable } from '../../src/services/media/mediaPolicy'

const signal = () => AbortSignal.timeout(4000)
const track = () => remoteTrack('XM', 832, 'episode', 'author', 'title', 490)[0]
const xml = (album: string, count = 1) =>
  '<rss><channel><link>https://www.ximalaya.com/album/' +
  album +
  '</link><title>台</title><itunes:author>主播</itunes:author>' +
  Array.from(
    { length: count },
    (_, n) =>
      '<item><link>https://www.ximalaya.com/sound/' +
      (832 + n) +
      '</link><guid>xmly_track_' +
      (832 + n) +
      '</guid><title>节目' +
      n +
      '</title><itunes:duration>08:10</itunes:duration><enclosure url="https://jt.ximalaya.com/audio' +
      n +
      '.m4a?secret=tmp"/></item>'
  ).join('') +
  '</channel></rss>'
const detail = (track = {}, album = {}) =>
  Response.json({
    ret: 200,
    data: {
      trackInfo: {
        trackId: 832,
        title: '节目0',
        isPaid: false,
        isAuthorized: true,
        duration: 490,
        ...track
      },
      albumInfo: { albumId: 7461, isPaid: false, title: '台', ...album }
    }
  })
afterEach(() => vi.unstubAllGlobals())
it('matches only canonical episode links, preserves numeric keywords and drops pasted parameters', () => {
  expect(radioInput('https://www.ximalaya.com/album/7461.xml?share=private', 'ME')).toEqual({
    source: 'XM',
    id: '7461'
  })
  expect(programInput('https://www.ximalaya.com/sound/832?token=private', 'ALL')).toEqual({
    source: 'XM',
    id: '832'
  })
  expect(programInput('https://www.missevan.com/sound/player?id=832&share=private', 'NC')).toEqual({
    source: 'ME',
    id: '832'
  })
  expect(programInput('id:832', 'ME')).toEqual({ source: 'ME', id: '832' })
  for (const raw of [
    '832',
    'https://www.ximalaya.com@evil.test/sound/832',
    'https://ximalaya.com/sound/832/test',
    'https://www.missevan.com/sound/player?id=2&id=3',
    'https://user@missevan.com/sound/123',
    'https://missevan.com:8443/sound/123',
    'https://ximalaya.com.invalid/sound/123'
  ])
    expect(programInput(raw, 'ME')).toBeUndefined()
})
it('resolves links via only the named adapter and never leaks parameters or reads a second page', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    return url.includes('ximalaya')
      ? detail()
      : Response.json({
          success: true,
          info: {
            sound: {
              id: 832,
              soundstr: '节目',
              username: '主播',
              duration: 490000,
              episode_vip: 1,
              need_pay: '0'
            }
          }
        })
  })
  for (const [link, source] of [
    ['https://www.ximalaya.com/sound/832?secret=tmp', 'XM'],
    ['https://www.missevan.com/sound/player?id=832&secret=tmp', 'ME']
  ]) {
    const r = await discover('programSearch', link, 1, signal(), 'ALL')
    expect(r.songs[0]).toMatchObject({ source, duration: 490, remote: { id: '832' } })
    if (source === 'ME') expect(r.songs[0].remote).not.toHaveProperty('needPay')
    expect((await discover('programSearch', link, 2, signal(), 'ALL')).songs).toEqual([])
  }
  await expect(
    discover('programSearch', 'https://unknown.invalid/secret', 1, signal(), 'ALL')
  ).rejects.toThrow('id')
  expect(calls).toHaveLength(3)
  expect(calls[2]).toBe('https://www.missevan.com/dramaapi/getdramabysound?sound_id=832')
  expect(calls.join()).not.toContain('secret')
})
it('pages a public feed in both directions without persisting enclosure URLs', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    return url.endsWith('.xml') ? new Response(xml('7413', 64)) : Response.json({ ret: 407 })
  })
  const first = await discover('radioId', '7413', 1, signal(), 'XM')
  const last = await discover('radioId', '7413', 3, signal(), 'XM')
  const reversed = await discover('radioDescId', '7413', 1, signal(), 'XM')
  expect(first.songs).toHaveLength(30)
  expect(first.songs[0]).toMatchObject({
    artist: '主播',
    album: '台',
    duration: 490,
    remote: { publicFeed: true, releaseId: '7413' }
  })
  expect(last.songs).toHaveLength(4)
  expect(last.total).toBe(64)
  expect(last.more).toBe(false)
  expect(last.songs.at(-1)?.id).toBe(reversed.songs[0].id)
  expect(JSON.stringify(first.songs)).not.toContain('secret')
  expect(reversed.xm?.feedCount).toBe(64)
  const forward = await discover('radioId', '7413', 1, signal(), 'XM')
  expect(forward.songs[0].id).toBe(first.songs[0].id)
  expect(calls.map((url) => new URL(url).pathname)).toEqual([
    '/revision/album/v1/getTracksList',
    '/album/7413.xml'
  ])
  expect(calls.join()).not.toMatch(/secret|jt\.ximalaya\.com/)
  const beforeDownload = calls.slice()
  await expect(stream(first.songs[0], null, signal(), 128000, 'download')).rejects.toThrow(NotAvailable)
  expect(calls).toEqual(beforeDownload)
})
it('rechecks a restricted album after the RSS cache expires and drops the old page mode', async () => {
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(new URL(url).pathname)
    if (url.endsWith('.xml')) return new Response(xml('7415', 2))
    if (calls.length === 1) return Response.json({ ret: 407 })
    return Response.json({
      ret: 200,
      data: { pageNum: 1, tracks: [{ albumId: 7415, trackId: 987, title: '更新节目', duration: 42 }] }
    })
  })
  try {
    expect((await discover('radioId', '7415', 1, signal(), 'XM')).songs[0].remote?.publicFeed).toBe(true)
    clock.mockReturnValue(now + 120001)
    for (const kind of ['radioId', 'radioDescId'] as const) {
      const page = await discover(kind, '7415', 1, signal(), 'XM')
      expect(page.songs[0].title).toBe('更新节目')
      expect(page.songs[0].remote?.publicFeed).toBeUndefined()
    }
    expect(calls.filter((path) => path.endsWith('.xml'))).toEqual(['/album/7415.xml'])
    expect(calls).toHaveLength(4)
  } finally {
    clock.mockRestore()
  }
})
it('shares confirmed episode counts across sorts and refreshes expired stats from RSS', async () => {
  const album = '7416'
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  const requests: string[] = []
  let views = 0
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('.xml')) {
      requests.push('rss')
      return new Response(xml(album, 2))
    }
    if (url.includes('getTracksList')) {
      requests.push('list')
      return Response.json({ ret: 407 })
    }
    requests.push('stats')
    return Response.json({
      ret: 0,
      data: [832, 833].map((id, i) => ({
        id,
        trackInfo: { id, albumId: album, anchorId: 42 },
        statCountInfo: { id, playCount: views + i }
      }))
    })
  })
  const stats = async (sort: number) =>
    (await discover('xmFeed', album + '_' + sort, 1, signal(), 'XM')).songs.map((t) => t.remote?.playCount)
  try {
    await discover('radioId', album, 1, signal(), 'XM')
    expect(await stats(0)).toEqual([0, 1])
    expect(await stats(1)).toEqual([1, 0])
    expect(requests).toEqual(['list', 'rss', 'stats'])
    views = 10
    clock.mockReturnValue(now + 120001)
    expect(await stats(0)).toEqual([10, 11])
    expect(await stats(1)).toEqual([11, 10])
    expect(requests).toEqual(['list', 'rss', 'stats', 'rss', 'stats'])
  } finally {
    clock.mockRestore()
  }
})

it('retries unverified counts without downloading the feed again or misattributing stats', async () => {
  let stats = 0,
    rss = 0
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('.xml')) {
      rss++
      return new Response(xml('7417', 2))
    }
    if (url.includes('getTracksList')) return Response.json({ ret: 407 })
    stats++
    if (stats === 1) return Response.json({ ret: 407 })
    return Response.json({
      ret: 0,
      data: [832, 833].map((id) => ({
        id,
        trackInfo: { id, albumId: 7417, anchorId: 31 },
        statCountInfo: { id: stats === 2 && id === 832 ? 833 : id, playCount: id }
      }))
    })
  })
  const feed = await discover('radioId', '7417', 1, signal(), 'XM')
  const counts = async () => {
    const result = await discover('xmFeed', '7417_0', 1, signal(), 'XM')
    expect(result.songs.map((t) => t.id)).toEqual(feed.songs.map((t) => t.id))
    return result.songs.map((t) => t.remote?.playCount)
  }
  expect(await counts()).toEqual([undefined, undefined])
  expect(await counts()).toEqual([undefined, 833])
  expect(await counts()).toEqual([832, 833])
  expect(await counts()).toEqual([832, 833])
  expect({ rss, stats }).toEqual({ rss: 1, stats: 3 })
})

it('keeps per-page play counts when the catalogue endpoint is missing rather than restricted', async () => {
  const calls: string[] = []
  const nearby = 'https://www.ximalaya.com/m-revision/page/track/queryRelativeTracksById?'
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    if (url.endsWith('.xml')) return new Response(xml('7414', 64))
    if (!url.startsWith(nearby)) return new Response(null, { status: 404 })
    const id = new URL(url).searchParams.get('trackId')
    return Response.json({
      ret: 0,
      data: [{ id, trackInfo: { id, albumId: 7414 }, statCountInfo: { id, playCount: 812 } }]
    })
  })
  const first = await discover('radioId', '7414', 1, signal(), 'XM')
  const last = await discover('radioId', '7414', 3, signal(), 'XM')
  const reversed = await discover('radioDescId', '7414', 1, signal(), 'XM')
  const counts = calls.filter((url) => url.startsWith(nearby))
  const midpoints = [first, last, reversed].map(({ songs }) => songs[Math.floor(songs.length / 2)].remote)
  expect(counts.map((url) => new URL(url).searchParams.get('trackId'))).toEqual(
    midpoints.map((meta) => String(meta?.id))
  )
  expect(midpoints.map((meta) => meta?.playCount)).toEqual([812, 812, 812])
  expect(calls.filter((url) => !url.startsWith(nearby))).toHaveLength(2)
  expect(calls.filter((url) => url.endsWith('/7414.xml'))).toHaveLength(1)
})
it('rejects malformed, ambiguous, cross-station, preview and off-host podcast enclosures', () => {
  const safe = xml('7461')
  for (const broken of [
    safe.replace('/album/7461', '/album/123'),
    safe.replace('track_832', 'track_12'),
    safe.replace('08:10', '0'),
    safe.replace('audio0', 'preview'),
    safe.replace('jt.ximalaya.com', 'jt.ximalaya.com.invalid'),
    safe.replace('jt.ximalaya.com', 'john@jt.ximalaya.com'),
    safe.replace('<rss>', '<rss><!DOCTYPE rss>'),
    safe.replace('<item>', '<item>' + safe.split('<item>')[1].split('</item>')[0] + '</item><item>')
  ])
    expect(() => parsePodcast(broken, '7461')).toThrow(NotAvailable)
})
it('requires a fresh matching free episode even after the legacy endpoint disappears', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    url = String(url)
    calls.push(url)
    if (url.endsWith('.xml')) return new Response(xml('7461'))
    if (url.includes('/track/simple')) return detail()
    if (url.includes('/revision/play/')) return new Response(null, { status: 404 })
    throw Error('requested verified enclosure')
  })
  await expect(stream(track(), null, signal())).rejects.toThrow('requested verified enclosure')
  expect(calls.at(-1)).toContain('jt.ximalaya.com/audio0')
  expect((await publicEpisode(track(), '832', signal())).url).toContain('audio0')
  for (const flags of [
    { isPaid: true },
    { isPaid: null },
    { isAuthorized: false },
    { trackId: 333 },
    { trial: true },
    { vipType: 1 },
    { duration: 410 },
    { duration: 900 },
    { isDrm: 1 }
  ]) {
    vi.stubGlobal('fetch', async () => detail(flags))
    await expect(publicEpisode(track(), '832', signal())).rejects.toThrow(NotAvailable)
  }
  vi.stubGlobal('fetch', async () => detail({}, { isPaid: true }))
  await expect(publicEpisode(track(), '832', signal())).rejects.toThrow(NotAvailable)
  const denied = vi.fn(async () => new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', denied)
  await expect(stream(track(), null, signal())).rejects.toThrow()
  expect(denied).toHaveBeenCalledTimes(1)
})
it('refreshes publisher attachments, rejects removed or blocked episodes and verifies download access', async () => {
  const station = '7461'
  const rss = xml(station)
    .replace('<channel>', '<channel><itunes:block>No</itunes:block>')
    .replace('<item>', '<item><itunes:block>No</itunes:block><itunes:episodeType>full</itunes:episodeType>')
    .replace('<enclosure ', '<enclosure type="audio/x-m4a" length="6350000" ')
  let xmlText = rss
  let denied = false
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: unknown) => {
    const u = String(input)
    requests.push(u)
    if (u.includes('/track/simple')) return detail({ canDownload: !denied })
    if (u.endsWith('.xml')) return new Response(xmlText)
    if (u.includes('/revision/play/')) return new Response(null, { status: 410 })
    throw Error('verified enclosure')
  })
  const song = track()
  const live = () => publicEpisode(song, '832', signal(), 'download')
  expect(await live()).toMatchObject({ recording: { source: 'XM', id: '832', seconds: 490 } })
  for (const invalid of [
    xml(station),
    rss.replace('No', 'Yes'),
    rss.replace('full', 'trailer'),
    rss.replace('length="6350000"', 'length="0"'),
    rss.replace('audio/x-m4a', 'text/html'),
    rss.replace('xmly_track_832', 'xmly_track_80'),
    rss.replace('08:10', '08:19')
  ]) {
    xmlText = invalid
    await expect(live()).rejects.toBeInstanceOf(NotAvailable)
  }
  denied = true
  xmlText = rss
  await expect(live()).rejects.toMatchObject({ detail: 'audio-download' })
  denied = false
  await expect(stream(song, null, signal(), 128000, 'download')).rejects.toThrow('verified enclosure')
  expect(requests.some((u) => u.includes('/revision/play/'))).toBe(true)
  requests.length = 0
  song.remote!.releaseId = station
  await expect(stream(song, null, signal(), 128000, 'download')).rejects.toThrow('verified enclosure')
  expect(requests.some((u) => u.includes('/revision/play/'))).toBe(false)
})
it('keeps same-episode backup links, honors standard quality and excludes unauthorized hosts', async () => {
  const me = remoteTrack('ME', 832, 'episode', 'author')[0]
  const low = 'https://static.missevan.com/standard.mp3',
    high = 'https://static.missevan.com/original.m4a'
  let other = low
  vi.stubGlobal('fetch', async () =>
    Response.json({ success: true, info: { sound: { id: 832, soundurl: high, soundurl_128: other } } })
  )
  expect(await meAudio(me, 128000, 'play', signal())).toMatchObject({ url: low, backups: [high] })
  expect(await meAudio(me, 320000, 'play', signal())).toMatchObject({ url: high, backups: [low] })
  other = 'https://invalid.test/clip.mp3'
  expect((await meAudio(me, 320000, 'play', signal())).backups).toBeUndefined()
})
