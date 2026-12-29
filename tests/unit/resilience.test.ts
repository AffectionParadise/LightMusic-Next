import { expect, it, vi } from 'vitest'
import { defaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'
import { tiles, tracks, kwSong } from '../../src/services/catalogue/catalogue'
import { remoteTrack } from '../../src/services/media/remote'
import { spacedRomaji } from '../../src/core/mora'
import { artworkCandidates, largeCover, picture, rasterMime } from '../../src/shared/picture'
import { localizedCount, providerPlays, playCount } from '../../src/shared/playCount'
import { outputPreference } from '../../src/shared/output'
import { audioList, meHls, releaseAudioLists } from '../../src/services/media/meAudio'
import { resourceFavorites } from '../../src/core/legacy'
vi.mock('electron', () => ({ dialog: {}, shell: {} }))
it('separates beats, retaining contracted kana, long vowels, nasal n and geminates', () => {
  expect(spacedRomaji('アリガトー')).toBe('a ri ga to o')
  expect(spacedRomaji('トーキョー')).toBe('to o kyo o')
  expect(spacedRomaji('がっこう')).toBe('ga kko u')
  expect(spacedRomaji('きょうしつ')).toBe('kyo u shi tsu')
  expect(spacedRomaji('ｼﾝｶﾝｾﾝ')).toBe('shi n ka n se n')
})
it('fixes TLS for Kuwo chart artwork, including cached aliases', () => {
  for (const n of [1, 2, 3, 4]) {
    const path = '/star/listpic/123.jpg'
    const old = 'img' + n + '.kwcdn.kuwo.cn' + path
    const img = 'https://img' + n + '.kuwo.cn' + path
    expect(picture('http://' + old)).toBe(img)
    expect(artworkCandidates('https://' + old, false)).toEqual([img])
  }
  expect(picture('https://img2.kwcdn.kuwo.cn.invalid/star/1.png')).toBeUndefined()
})
it('recognizes generic downloads only by supported raster signatures', () => {
  expect(rasterMime(Buffer.from('89504e470d0a1a0a', 'hex'))).toBe('image/png')
  expect(rasterMime(Buffer.from('ffd8ffe0', 'hex'))).toBe('image/jpeg')
  expect(rasterMime(Buffer.from('RIFF....WEBP'))).toBe('image/webp')
  for (const invalid of ['<html>', '<svg>', 'RIFF....WAVE', ''])
    expect(rasterMime(Buffer.from(invalid))).toBeUndefined()
})
it('only upgrades known Kuwo album and singer artwork and keeps the exact fallback', () => {
  const url = 'https://img4.kuwo.cn/star/albumcover/120/a/b.jpeg'
  expect(artworkCandidates(url, true)).toEqual([url.replace('120', '1000'), url.replace('120', '500'), url])
  expect(artworkCandidates(url, false)).toEqual([url])
  const portrait = url.replace('albumcover', 'starheads')
  expect(artworkCandidates(portrait, true)).toEqual([
    portrait.replace('120', '1000'), portrait.replace('120', '500'), portrait
  ])
  expect(artworkCandidates(portrait, false)).toEqual([portrait])
  for (const other of [
    url.replace('albumcover', 'unknown'),
    url + '?signed=1',
    url.replace('.cn', '.cn.invalid'),
    url.replace('120', '1200')
  ])
    expect(artworkCandidates(other, true)).toEqual([other])
  expect(largeCover('light://art/KW-123')).toBe('light://art/KW-123?large')
  expect(largeCover('light://cover/record.png')).toBe('light://cover/record.png')
  const [t] = kwSong({
    id: 1,
    name: 'Song',
    web_albumpic_short: '/star/albumcover/120/a/b.jpeg',
    hts_MVPIC: 'https://img4.kuwo.cn/wmvpic/abc.jpg'
  })
  expect(t.remote?.albumThumbUrl).toBe(url)
})
it('preserves zero and distinguishes plays from generic counts, dates and permissions', () => {
  expect(providerPlays({ playCount: 0, playcnt: 20 })).toBe(0)
  expect(
    providerPlays({ play: 1, playTime: 3600, score: 5, trackCount: 100, hot: 10, likes: 123 })
  ).toBeUndefined()
  for (const v of [
    null,
    undefined,
    true,
    -1,
    NaN,
    Infinity,
    '',
    [],
    {},
    '123 people',
    '3.5',
    '1,42',
    'N/A'
  ])
    expect(playCount(v)).toBeUndefined()
  expect(playCount('1.2亿')).toBe(120000000)
  expect(playCount('1,000 次播放')).toBe(1000)
  expect(localizedCount(123456789, false)).toBe('1.2亿')
  expect(localizedCount(34567, false)).toBe('3.5万')
  expect(localizedCount(34567, true)).toBe('34.6K')
  expect(localizedCount(999, false)).toBe('999')
})
it('normalizes nested catalogue plays and the Java collection field', () => {
  const data = [{ id: '2', title: 'List', opNumItem: { playNum: 1000 } }]
  expect(tiles('MG', 'playlist', data, (r) => [r.id, r.title]).items[0].plays).toBe(1000)
  expect(
    tracks([{ stat: { view: 4200 } }], () => remoteTrack('BI', 3, 'Title', 'Artist', '', 30, true)).songs[0]
      .remote?.playCount
  ).toBe(4200)
  expect(
    resourceFavorites({ playlistCollection: [{ source: 0, id: '25', name: 'Name', playCount: 3000 }] })[0]
      .plays
  ).toBe(3000)
})
it('bounds preload, keeps endpoint namespaces separate and validates restore preference', () => {
  const p = { ...defaults }
  update(p, { device: 'headset', restoreOutput: false, preloadSeconds: 45 })
  update(p, { restoreOutput: 1, preloadSeconds: 2.1 })
  expect(p.restoreOutput).toBe(false)
  expect(p.preloadSeconds).toBe(45)
  expect(outputPreference(p)).toBe('browser:headset')
  expect(outputPreference({ ...p, output: 'shared' })).toBe('shared:')
})
it('accepts high precision bitrate-tagged segments and retries only transient responses', async () => {
  const url = 'https://www.missevan.com/demo.m3u8'
  const manifest = '#EXTM3U\n#EXTINF:1.1234567890123456,\n#EXT-X-BITRATE:163\npart.aac\n#EXT-X-ENDLIST'
  expect(audioList(manifest, url, 1).parts).toHaveLength(1)
  const t = remoteTrack('ME', 7, 'Demo', 'Artist', '', 1)[0]
  const signal = AbortSignal.timeout(5000)
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ success: true, info: { sound: { id: 7, soundurl: url } } }))
    .mockResolvedValueOnce(new Response(manifest))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(Uint8Array.of(255, 241, 10, 22)))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', request)
  try {
    const list = await (await meHls(t, 'index.m3u8', 128000, signal, 2)).text()
    const token = list
      .split('\n')
      .find((s) => s.startsWith('light://'))!
      .split('/')
      .pop()!
    expect((await meHls(t, token, 128000, signal, 2)).status).toBe(200)
    await expect(meHls(t, token, 128000, signal, 2)).rejects.toThrow('403')
    expect(request).toHaveBeenCalledTimes(5)
  } finally {
    releaseAudioLists()
    vi.unstubAllGlobals()
  }
})

it('prefetches one long AAC successor, reuses it and aborts unused work on a track change', async () => {
  const t = remoteTrack('ME', 8, 'Demo', 'Artist', '', 18)[0]
  const base = 'https://www.missevan.com/'
  const manifest = [
    '#EXTM3U',
    ...['a', 'b', 'c'].map((v) => '#EXTINF:6,\n' + v + '.aac'),
    '#EXT-X-ENDLIST'
  ].join('\n')
  const signal = AbortSignal.timeout(5000)
  const requests: string[] = []
  let last: AbortSignal | undefined
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.includes('getsound'))
      return Response.json({ success: true, info: { sound: { id: 8, soundurl: base + 'demo.m3u8' } } })
    if (url.endsWith('.m3u8')) return new Response(manifest)
    const part = new URL(url).pathname
    requests.push(part)
    if (part === '/c.aac') last = options.signal ?? undefined
    return new Response(Uint8Array.of(255, 241, 10, 22))
  })
  try {
    const list = await (await meHls(t, 'index.m3u8', 128000, signal)).text()
    const names = list
      .split('\n')
      .filter((s) => s.startsWith('light://'))
      .map((s) => s.split('/').pop()!)
    const settings = { bufferSeconds: 8, bufferMiB: 1, mediaTimeout: 10 }
    await meHls(t, names[0], 128000, signal, 0, { ...settings, bufferSeconds: 1 })
    expect(requests).toEqual(['/a.aac'])
    requests.length = 0
    await meHls(t, names[0], 128000, signal, 0, settings)
    expect(requests).toEqual(['/a.aac', '/b.aac'])
    await meHls(t, names[1], 128000, signal, 0, settings)
    expect(requests).toEqual(['/a.aac', '/b.aac', '/c.aac'])
    releaseAudioLists(new Set([t.id]))
    expect(last?.aborted).toBe(false)
    releaseAudioLists()
    expect(last?.aborted).toBe(true)
    await expect(meHls(t, names[2], 128000, signal, 0, settings)).rejects.toThrow()
  } finally {
    releaseAudioLists()
    vi.unstubAllGlobals()
  }
})
