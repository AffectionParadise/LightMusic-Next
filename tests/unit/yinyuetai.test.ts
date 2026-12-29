import { afterEach, expect, it, vi } from 'vitest'
import { playlistInput, playlistLink } from '../../src/shared/playlist'
import { favoriteVideoTag, recommendationTags } from '../../src/shared/recommendations'
import { relatedTerm } from '../../src/shared/related'
import { discover } from '../../src/services/catalogue/discover'
import { lookup } from '../../src/services/search/lookup'
import { catalogueIssue, stream } from '../../src/services/online'
import { requireSource } from '../../src/services/sources/registry'
import { videoChoices } from '../../src/services/sources/yy/playback'
import { videos } from '../../src/services/sources/yy/videos'
import { directoryVideos } from '../../src/services/sources/yy/directory'
import {
  channelUrl,
  publicPlaylistId,
  websiteReadAllowed,
  yinyuetaiVideoId as videoInput
} from '../../src/shared/yinyuetai'
import { media } from '../../src/services/sources/yy/playback'
import type { PlaybackRequest } from '../../src/services/sources/contract'
const id = '7098204220213551104'
const signal = new AbortController().signal
const api = requireSource('YY')
const song = (id: string, artist = '8') => ({
  id,
  title: 'Video ' + id,
  artists: [{ id: artist, name: 'Sample' }],
  fullClip: { videoId: id, duration: '56.5', fullVersion: true }
})
const reply = (data: unknown) => Response.json({ code: 0, data })
function stub(read: (url: URL) => Response) {
  const requests: URL[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    expect(url.origin).toBe('https://video-api.yinyuetai.com')
    requests.push(url)
    return read(url)
  })
  return requests
}
afterEach(() => {
  vi.unstubAllGlobals()
  api.clearCatalogue?.()
})
it('confines website reads to explicitly selected channel pages and public playlist links', () => {
  const name = '韩语 · 官网会话'
  expect(recommendationTags('YY', 'recommended')).toContain(name)
  expect(recommendationTags('ALL', 'recommended')).not.toContain(name)
  expect(channelUrl('__proto__')).toBeUndefined()
  const page = channelUrl(name)!
  const allowed = (url: string, resourceType = 'xhr', method = 'GET') =>
    websiteReadAllowed(page, { url, method, resourceType })
  const api = 'https://video-api.yinyuetai.com/video/'
  const url = api + 'explore/channelPlaylists?channelId=6998475633361805312'
  expect(allowed(page, 'mainFrame')).toBe(true)
  expect(allowed(page.replace('www.', 'index.'), 'mainFrame')).toBe(false)
  expect(allowed(url, 'xhr', 'OPTIONS')).toBe(true)
  expect(allowed(url)).toBe(true)
  expect(allowed(url, 'xhr', 'POST')).toBe(false)
  expect(allowed(url, 'media')).toBe(false)
  for (const other of [
    url + '&channelId=2',
    url + '0',
    url.replace('video-api.', 'evil.'),
    api + 'playlist/listByUser',
    'https://person-api.yinyuetai.com/person/get',
    'https://interaction-api.yinyuetai.com/interaction/favorite/get_favorites.json'
  ])
    expect(allowed(other)).toBe(false)
  const link = playlistLink('YY', id)!
  expect(publicPlaylistId(link)).toBe(id)
  for (const other of [link + '?x=1', link.replace('www.', 'www.evil.'), link.replace('playlist', 'user')])
    expect(publicPlaylistId(other)).toBeUndefined()
  expect(catalogueIssue('YY', Error('YY website'))).toBe('yyWebsite')
})
it('verifies every website ID and ignores a non-public card without changing the order', async () => {
  stub((u) => {
    const id = u.searchParams.get('playlistId')
    return reply({ id, privacy: id === '2' ? 2 : 1, title: 'Public ' + id, videos: [] })
  })
  const r = await api.websitePlaylists!(1, signal, ['4', '2', '5', '3', '8'])
  expect(r.items.map((t) => t.id)).toEqual(['4', '5', '3'])
  expect(r.more).toBe(true)
  expect(r.failed).toEqual(['YY'])
  expect(
    (await api.websitePlaylists!(2, signal, ['4', '2', '5', '3', '8'])).items.map((t) => t.id)
  ).toEqual(['8'])
})
it('uses only verified, still matching public playlist names for keyword search', async () => {
  const calls = stub((u) => {
    const key = u.searchParams.get('playlistId')
    return reply({ id: key, privacy: 1, title: key === id ? 'KCON LA 2023' : 'Renamed', videos: [] })
  })
  const r = await discover('playlist', 'ｋｃｏｎ', 1, signal, 'YY')
  expect(calls).toHaveLength(4)
  expect(r.items).toMatchObject([{ id, catalogueMatch: true }])
  expect((await discover('playlist', 'Missing', 1, signal, 'YY')).items).toEqual([])
  expect(calls).toHaveLength(4)
})
it.each(['dns', 'protocol'])(
  'matches keywords against bounded public channels on %s errors',
  async (reason) => {
    const rows = Array.from({ length: 33 }, (_, i) => song(String(i + 1)))
    const requests: URL[] = []
    vi.stubGlobal('fetch', async (raw: string) => {
      const url = new URL(raw)
      if (url.hostname === 'search-api.yinyuetai.com') {
        if (reason === 'protocol') return Response.json({ code: 1102 })
        throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } })
      }
      requests.push(url)
      return reply(rows)
    })
    const first = await discover('mv', 'Ｓample video', 1, signal, 'YY')
    expect(first).toMatchObject({ total: 33, more: true })
    expect(first.songs).toHaveLength(30)
    expect(first.songs.every((t) => t.remote?.catalogueMatch)).toBe(true)
    const next = await discover('mv', 'Ｓample video', 2, signal, 'YY')
    expect(next.songs).toHaveLength(3)
    expect(next.more).toBe(false)
    expect(requests).toHaveLength(4)
    expect(requests.map((u) => u.searchParams.get('channelId'))).toContain('6998499728862334976')
    expect(
      requests.every((u) => u.pathname === '/video/explore/channelVideos' && !u.href.includes('ample'))
    ).toBe(true)
    await expect(api.search('unrelated', 1, signal)).rejects.toThrow()
    api.clearCatalogue?.()
    await api.search('Sample', 1, signal)
    expect(requests).toHaveLength(8)
  }
)
function catalogue(read: (url: URL) => Response) {
  const calls: URL[] = []
  vi.stubGlobal('fetch', async (raw: string) => {
    const url = new URL(raw)
    if (url.hostname === 'search-api.yinyuetai.com') return Response.json({ code: 1102 })
    calls.push(url)
    return read(url)
  })
  return calls
}
it('shares simultaneous anonymous pages but keeps cancellation and matches independent', async () => {
  let resume!: () => void
  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })
  const signals: AbortSignal[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    signals.push(init.signal!)
    await gate
    return reply([song('11'), song('12')])
  })
  const ctrl = new AbortController()
  const first = directoryVideos('Video 11', 1, ctrl.signal)
  const second = directoryVideos('Video 12', 1, signal)
  ctrl.abort()
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  expect(signals).toHaveLength(4)
  expect(signals.every((s) => !s.aborted)).toBe(true)
  resume()
  expect((await second).songs.map((t) => t.remote?.id)).toEqual(['12'])
  expect((await directoryVideos('Video 11', 1, signal)).songs.map((t) => t.remote?.id)).toEqual(['11'])
  expect(signals).toHaveLength(4)
})

it('stops the final cancelled channel read and never caches its partial response', async () => {
  const signals: AbortSignal[] = []
  vi.stubGlobal('fetch', async (_input: string, init: RequestInit) => {
    signals.push(init.signal!)
    return reply([song('11')])
  })
  const ctrl = new AbortController()
  const pending = directoryVideos('Video 11', 1, ctrl.signal)
  ctrl.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(signals).toHaveLength(4)
  expect(signals.every((s) => s.aborted)).toBe(true)
  await directoryVideos('Video 11', 1, signal)
  expect(signals).toHaveLength(8)
})

it('keeps the second channel page in order when its two ranges finish backwards', async () => {
  let finish!: (response: Response) => void
  const slow = new Promise<Response>((resolve) => {
    finish = resolve
  })
  const offsets: string[] = []
  vi.stubGlobal('fetch', async (raw: string) => {
    const u = new URL(raw)
    if (u.searchParams.get('channelId') !== '6998475633361805312') return reply([])
    const offset = u.searchParams.get('offset')!
    offsets.push(offset + '/' + u.searchParams.get('size'))
    if (offset === '0') return reply(Array.from({ length: 100 }, (_, i) => song(String(i + 1))))
    if (offset === '100') return slow
    const other = reply([{ ...song('151'), title: 'Extra 2' }])
    finish(reply([{ ...song('101'), title: 'Extra 1' }]))
    return other
  })
  for (let n = 0; n < 2; n++) {
    const result = await directoryVideos('Extra', 1, signal)
    expect(result.songs.map((t) => t.remote?.id)).toEqual(['101', '151'])
  }
  expect(offsets).toEqual(['0/100', '100/50', '150/50'])
})

it('keeps channel order and follows verified artist cursors only as needed', async () => {
  const batch = Array.from({ length: 40 }, (_, i) => song(String(1000 + i)))
  const calls = catalogue((u) => {
    if (u.pathname.endsWith('channelVideos')) return reply([song('1005')])
    if (u.searchParams.get('sinceId') === '0') return reply(batch)
    return reply([song('1039'), song('1200', '9'), song('1201')])
  })
  const read = (page: number) => discover('mv', 'Ｓample', page, signal, 'YY')
  const first = await read(1)
  expect(first.songs).toHaveLength(30)
  expect(first.songs[0].remote?.id).toBe('1005')
  expect(first.total).toBeUndefined()
  expect(first.more).toBe(true)
  const all = [...first.songs]
  expect(calls).toHaveLength(5)
  const last = await read(2)
  expect(last).toMatchObject({ more: false, total: 41 })
  const ids = [...all, ...last.songs].map((t) => t.remote?.id)
  expect(new Set(ids).size).toBe(41)
  expect(ids.at(-1)).toBe('1201')
  expect(ids).not.toContain('1200')
  expect(calls.slice(4).map((u) => u.pathname + u.search)).toEqual([
    '/video/listByArtist?artistId=8&sinceId=0&size=40',
    '/video/listByArtist?artistId=8&sinceId=1039&size=40'
  ])
})
it('pages past the site cursor limit without mixing in restored site results', async () => {
  let site = 0
  vi.stubGlobal('fetch', async (raw: string) => {
    const url = new URL(raw)
    if (url.hostname === 'search-api.yinyuetai.com')
      return ++site === 1 ? Response.json({ code: 1102 }) : reply([song('900')])
    if (url.pathname.endsWith('channelVideos')) return reply([song('100')])
    const start = (Number(url.searchParams.get('sinceId')) || 99) + 1
    return reply(Array.from({ length: 40 }, (_, i) => song(String(start + i))))
  })
  const ids = []
  for (let page = 1; page <= 7; page++) {
    const results = await api.search('Sample', page, signal)
    ids.push(...results.map((s) => s.remote?.id))
  }
  expect(site).toBe(1)
  expect(ids).toEqual(Array.from({ length: 200 }, (_, i) => String(100 + i)))
  expect(await api.search('Sample', 1, signal)).toMatchObject([{ remote: { id: '900' } }])
})
it('uses an exact artist phrase plus title even if only the second channel page credits them', async () => {
  const batch = Array.from({ length: 100 }, (_, i) => song(String(1 + i)))
  const guest = { ...song('120'), artists: [{ id: '99', name: 'A Band' }] }
  const calls = catalogue((u) => {
    if (u.pathname.endsWith('channelVideos'))
      return reply(u.searchParams.get('offset') === '0' ? batch : [guest])
    return reply([{ ...guest, id: '130', title: 'New', fullClip: { videoId: '130' } }, guest])
  })
  const result = await api.search('a  band New', 1, signal)
  expect(result).toMatchObject([{ title: 'New', remote: { catalogueMatch: true } }])
  expect(calls.at(-1)?.searchParams.get('artistId')).toBe('99')
  expect(calls.some((u) => u.href.includes('New'))).toBe(false)
  await expect(api.search('Band New', 1, signal)).rejects.toThrow('1102')
  expect(calls).toHaveLength(9)
})
it('does not combine namesakes or use an ambiguous artist as a new query', async () => {
  const calls = catalogue(() => reply([song('101'), song('102', '9')]))
  expect(await api.search('sample', 1, signal)).toHaveLength(2)
  expect(calls).toHaveLength(4)
})
it('returns channel hits when optional work expires and skips unnecessary channel pages', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => song(String(1 + i), '88'))
  rows[0] = { ...song('1'), artists: [{ id: '8', name: 'Solo' }] }
  const calls = catalogue(() => reply(rows))
  const optional = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort())
  try {
    const first = await discover('mv', 'Solo', 1, signal, 'YY')
    expect(first.songs).toMatchObject([{ remote: { id: '1', catalogueMatch: true } }])
    expect(first.total).toBeUndefined()
    expect(calls).toHaveLength(4)
    expect(calls.every((u) => u.searchParams.get('offset') === '0')).toBe(true)
  } finally {
    optional.mockRestore()
  }
})
it('retains partial matches, retries failed artist pages and honors cancellation', async () => {
  const ctrl = new AbortController()
  let attempt = 0
  catalogue((u) => {
    if (u.pathname.endsWith('channelVideos')) return reply([song('23')])
    if (++attempt === 1) return Response.json({ code: 1102 })
    if (attempt === 3) ctrl.abort()
    return reply([song('24')])
  })
  expect(await api.search('sample', 1, signal)).toHaveLength(1)
  expect(await api.search('sample', 1, signal)).toHaveLength(2)
  api.clearCatalogue?.()
  await expect(api.search('sample', 1, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(attempt).toBe(3)
})
it('honors a working empty search, access denials and cancellation without a catalogue fallback', async () => {
  const visit = vi.fn(async () => reply([]))
  vi.stubGlobal('fetch', visit)
  expect(await api.search('Sample', 1, signal)).toEqual([])
  visit.mockResolvedValueOnce(Response.json({ code: 403 }))
  await expect(api.search('Sample', 1, signal)).rejects.toThrow('restricted')
  await expect(api.search('Sample', 1, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
  expect(visit).toHaveBeenCalledTimes(2)
})
it('keeps only canonical public MV and playlist identifiers, including the mobile share spelling', () => {
  expect(playlistInput(playlistLink('YY', id)!, 'NC')).toEqual({ source: 'YY', id })
  const share = 'https://share.yinyuetai.com/#/plshatre?id=' + id
  expect(playlistInput(share, 'QQ')).toEqual({ source: 'YY', id })
  expect(videoInput(share)).toBe('')
  expect(playlistInput('https://yinyuetai.com/playlist/' + id, 'NC')).toEqual({ source: 'YY', id })
  expect(videoInput('https://yinyuetai.com/watch/' + id)).toBe(id)
  expect(videoInput(share.replace('plshatre', 'home'))).toBe(id)
  expect(videoInput('https://www.yinyuetai.com/watch/' + id + '?listType=playlist')).toBe(id)
  for (const value of [
    share + '&id=1',
    share.replace('share.', 'x.'),
    share.replace('share.', 'user@share.'),
    share.replace(id, '0'),
    share.replace('share.', 'share.yinyuetai.com.invalid/'),
    share.replace('plshatre', 'home')
  ])
    expect(playlistInput(value, 'YY')).toBeUndefined()
  for (const u of [
    'https://evil.test/watch/1',
    'https://www.yinyuetai.com:444/watch/3',
    'https://a@www.yinyuetai.com/watch/1',
    'https://share.yinyuetai.com/#/home?id=1&id=2'
  ])
    expect(videoInput(u)).toBe('')
})
it('reads direct links without forwarding share parameters and keeps long numbers exact', async () => {
  const calls = stub(
    () =>
      new Response('{"code":0,"data":{"id":' + id + ',"title":"Demo","fullClip":{"videoId":' + id + '}}}')
  )
  const q = 'https://share.yinyuetai.com/#/home?id=' + id + '&ignored=not-for-api'
  expect(await api.search(q, 1, signal)).toMatchObject([{ source: 'YY', video: true, remote: { id } }])
  expect(await api.search(q, 2, signal)).toEqual([])
  expect(calls.map((u) => u.pathname + u.search)).toEqual(['/video/get?id=' + id])
  await expect(api.search('https://evil.test/watch/9', 1, signal)).rejects.toThrow('id')
  await expect(api.search('https://www.yinyuetai.com/watch/9', 1, signal)).rejects.toThrow('schema id')
})
it('loads one public bookmark at a time, excluding liked videos, duplicates and bad IDs', async () => {
  const calls = stub((u) =>
    reply({
      id: u.searchParams.get('playlistId'),
      privacy: 1,
      title: 'Public',
      videos: [song('1'), song('2'), song('2')]
    })
  )
  const saved = videos([song('1')])
  expect(await api.favoriteVideos!(saved, 1, signal, [])).toMatchObject({ songs: [], more: false })
  const ids = ['../', id, id, '8']
  expect(await api.favoriteVideos!(saved, 1, signal, ids)).toMatchObject({
    songs: [{ remote: { id: '2' } }],
    more: true
  })
  expect(await api.favoriteVideos!(saved, 2, signal, ids)).toMatchObject({ more: false })
  expect(calls.map((u) => u.searchParams.get('playlistId'))).toEqual([id, '8'])
})
it('derives related and local selections only from matching credits and omits saved videos', async () => {
  const [a, b, c] = videos([song('1'), song('2'), song('3', '9')])
  const calls = stub((u) =>
    u.pathname === '/video/get'
      ? reply(song('1'))
      : reply([song('1'), song('2'), song('4'), song('5', '9')])
  )
  expect(recommendationTags('YY', 'mvTop')).toContain(favoriteVideoTag)
  expect(recommendationTags('ALL', 'mvTop')).not.toContain(favoriteVideoTag)
  expect(await api.favoriteVideos!([], 1, signal)).toEqual({ items: [], songs: [], more: false })
  expect(calls).toHaveLength(0)
  const saved = [a, b, c, { ...a, source: 'NC' }]
  expect(await api.favoriteVideos!(saved, 1, signal)).toMatchObject({
    songs: [{ remote: { id: '4' } }],
    more: true
  })
  expect(await api.favoriteVideos!(saved, 2, signal)).toMatchObject({
    songs: [{ remote: { id: '5' } }],
    more: false
  })
  expect(calls.map((u) => u.searchParams.get('artistId'))).toEqual(['8', '9'])
  expect(calls.every((u) => [...u.searchParams.keys()].join(',') === 'artistId,sinceId,size')).toBe(true)
  expect(relatedTerm({ ...a, resourceId: '1' })).toBe('video.1')
  expect((await discover('related', 'video.1', 1, signal, 'YY')).songs.map((s) => s.remote?.id)).toEqual([
    '2',
    '4'
  ])
  await expect(discover('related', 'video.1/1', 1, signal, 'YY')).rejects.toThrow('id')
})
it('offers the next artist when the first page is already saved and deduplicates that artist’s results', async () => {
  const saved = videos([song('1'), song('2', '9')])
  const calls = stub((u) =>
    u.searchParams.get('artistId') === '8'
      ? reply([song('1')])
      : reply([song('2', '9'), song('3', '9'), song('3', '9')])
  )
  expect(await api.favoriteVideos!(saved, 1, signal)).toMatchObject({ songs: [], more: true })
  expect(await api.favoriteVideos!(saved, 2, signal)).toMatchObject({
    songs: [{ remote: { id: '3' } }],
    more: false
  })
  expect(calls).toHaveLength(2)
})
it('uses only public channel routes for ranking and respects paging, empty responses and cancellation', async () => {
  const calls = stub(() => reply([]))
  for (const tag of ['', '韩语', '音悦人'])
    expect(await discover('mvTop', tag, 2, signal, 'YY')).toMatchObject({ songs: [], more: false })
  expect(calls.map((x) => x.searchParams.get('detailType'))).toEqual(['1', '2', '2'])
  expect(
    calls.every(
      (x) => x.pathname === '/video/explore/channelVideos' && x.searchParams.get('offset') === '20'
    )
  ).toBe(true)
  await expect(api.recommendation!('hot', 1, AbortSignal.abort())).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(calls).toHaveLength(3)
})
it('pages a public playlist by occurrence, without dropping repeats or treating a protocol failure as an empty response', async () => {
  const tracks = Array.from({ length: 33 }, (_, i) => song(String(i + 1)))
  tracks[30] = tracks[29]
  const calls = stub((url) =>
    reply({ id, title: 'List', privacy: 1, videos: tracks.slice(0, Number(url.searchParams.get('size'))) })
  )
  const one = await discover('playlistId', id, 1, signal, 'YY')
  const two = await discover('playlistId', id, 2, signal, 'YY')
  expect(one.more).toBe(true)
  expect(two.more).toBe(false)
  expect([...one.songs, ...two.songs].map((t) => t.remote?.id)).toEqual(tracks.map((t) => t.id))
  expect((await api.playlistInfo!(id, signal))?.tracks).toBe(33)
  expect(calls.map((u) => u.searchParams.get('size'))).toEqual(['31', '61', '100'])
  for (const invalid of [
    { id: '2', privacy: 1 },
    { id, privacy: 0 },
    { id, privacy: 2 },
    { id, privacy: 1, videos: null }
  ]) {
    stub(() => reply({ title: 'Bad', videos: [], ...invalid }))
    await expect(discover('playlistId', id, 1, signal, 'YY')).rejects.toThrow()
  }
  stub(() => reply({ id, title: 'Empty', privacy: 1, videos: [] }))
  expect((await discover('playlistId', id, 1, signal, 'YY')).songs).toEqual([])
})
it('labels 1102 and DNS failures separately in the search path and preserves cancellation', async () => {
  const search = () =>
    lookup({ kind: 'mv', source: 'YY', term: 'Sample', page: 1 }, signal, {
      songs: () => [],
      item: (r) => r
    })
  vi.stubGlobal('fetch', async () => Response.json({ code: 1102, data: null }))
  expect((await search()).issues).toEqual({ YY: 'yyProtocol' })
  const e = new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } })
  vi.stubGlobal('fetch', async () => {
    throw e
  })
  expect((await search()).issues).toEqual({ YY: 'yyDns' })
  expect(catalogueIssue('YY', e, true)).toBe('timeout')
  expect(catalogueIssue('QQ', e)).toBe('network')
})
it('rejects wrong clip IDs and paid or preview-only media before accepting a rendition', async () => {
  const row = song('81')
  expect(videos([{ ...row, fullClip: { videoId: '82' } }])).toEqual([])
  expect(videos([{ ...row, requirePayment: true }])[0].restricted).toBe(true)
  for (const [payment, fullVersion] of [
    [true, true],
    [false, false]
  ]) {
    stub(() =>
      reply({
        ...row,
        requirePayment: payment,
        fullClip: {
          ...row.fullClip,
          fullVersion,
          urls: [{ streamType: 1, url: 'https://cdn.yinyuetai.com/example.mp4' }]
        }
      })
    )
    const req = {
      song: videos([row])[0],
      id: '81',
      purpose: 'play',
      quality: 1080,
      signal
    } as PlaybackRequest
    await expect(media(req)).rejects.toThrow()
  }
})

it('distinguishes full video from audio and cut versions even with MP4 filenames', () => {
  const url = 'https://cdn.yinyuetai.com/example.mp4'
  const full = { streamType: 1, display: '完整版2500码流', url }
  const others = [
    { streamType: 5, display: 'MP3播放地址', url },
    { streamType: '5', url },
    { streamType: 3, display: '剪辑版窄带1H265动态码流', url },
    { streamType: 2, display: '纯音频', url },
    { streamType: 2, url: url.replace('.mp4', '.mp3?x=1') }
  ]
  const low = { streamType: '2', url }
  expect(videoChoices([full, ...others], 1080)).toEqual([full])
  expect(videoChoices([full, ...others, low], 480)).toEqual([low])
  expect(() => videoChoices(others, 1080)).toThrow(expect.objectContaining({ detail: 'video-address' }))
  for (const limit of [480, 720]) {
    expect(() => videoChoices([full, ...others], limit)).toThrow(
      expect.objectContaining({ detail: 'yy-quality' })
    )
  }
})

it.each(['backup', 'refresh', 'same', 'denied', 'range', 'changed', 'certificate'])(
  'selects only verified full video URLs for %s',
  async (mode) => {
    const row = song('81')
    const t = videos([row])[0]
    const cdn = 'https://cdn.yinyuetai.com/'
    const attempts: string[] = []
    let reads = 0
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const url = new URL(input)
      if (url.hostname === 'video-api.yinyuetai.com') {
        reads++
        const other = mode === 'changed' && reads > 1
        const url = cdn + (reads > 1 && ['refresh', 'certificate'].includes(mode) ? 'fresh.mp4' : 'old.mp4')
        return reply({
          ...row,
          requirePayment: false,
          fullClip: {
            ...row.fullClip,
            videoId: other ? '82' : row.id,
            urls: [
              { streamType: 1, url },
              { streamType: 1, url },
              { streamType: 5, url: cdn + 'audio.mp4' },
              { streamType: 2, isPreview: true, url: cdn + 'preview.mp4' },
              { streamType: 2, videoId: '82', url: cdn + 'other.mp4' },
              { streamType: 2, requirePayment: true, url: cdn + 'paid.mp4' },
              ...(['backup', 'denied', 'range'].includes(mode)
                ? [{ streamType: 2, url: cdn + 'backup.mp4' }]
                : [])
            ]
          }
        })
      }
      attempts.push(url.pathname)
      if (mode === 'certificate')
        throw Object.assign(new TypeError('fetch failed'), {
          cause: { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }
        })
      if (url.pathname === '/old.mp4') return new Response(null, { status: mode === 'denied' ? 403 : 404 })
      return new Response('video', { headers: { 'content-type': 'video/mp4', 'content-length': '5' } })
    })
    const opened = stream(t, mode === 'range' ? 'bytes=16-' : null, signal, 1080)
    if (mode === 'backup' || mode === 'refresh') {
      expect(await (await opened).text()).toBe('video')
      expect(attempts).toEqual(['/old.mp4', mode === 'backup' ? '/backup.mp4' : '/fresh.mp4'])
    } else {
      await expect(opened).rejects.toThrow()
      expect(attempts).toEqual(['/old.mp4'])
    }
    expect(reads).toBe(['refresh', 'same', 'changed', 'certificate'].includes(mode) ? 2 : 1)
  }
)
