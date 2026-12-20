import { afterEach, expect, it, vi } from 'vitest'
import { broadcastSlot, parseAacList, validateAdts } from '../../src/services/sources/xm/aac'
import { publicEpisode } from '../../src/services/sources/xm/podcast'
import { liveResponse } from '../../src/services/sources/xm/live'
import { remoteTrack } from '../../src/services/media/remote'
import { isXmLive, replayId } from '../../src/shared/ximalaya'

afterEach(() => vi.unstubAllGlobals())

it('only offers a provider player for identified free full episodes without an enclosure', async () => {
  const track = remoteTrack('XM', '451293', 'sound', 'host', 'album', 240)[0]
  const signal = AbortSignal.timeout(5000)
  async function play(flags = {}, album = {}) {
    vi.stubGlobal('fetch', async (url: string) =>
      String(url).endsWith('.xml')
        ? new Response(null, { status: 204 })
        : Response.json({
            ret: 200,
            data: {
              trackInfo: { trackId: 451293, duration: 240, isPaid: false, isAuthorized: true, ...flags },
              albumInfo: { albumId: 951271, isPaid: false, ...album }
            }
          })
    )
    return publicEpisode(track, '451293', signal).catch((e) => e.detail)
  }
  expect(await play()).toBe('xm-player')
  for (const flag of [
    { isPaid: true },
    { isAuthorized: false },
    { isAuthorized: undefined },
    { trackId: 123 },
    { trial: true },
    { duration: 42 },
    { vipType: 1 },
    { duration: 0 }
  ]) {
    expect(await play(flag)).not.toBe('xm-player')
  }
  expect(await play({}, { albumId: 'bad' })).not.toBe('xm-player')
  expect(await play({}, { isPaid: true })).not.toBe('xm-player')
})

it('binds provider replay times to the correct station and Beijing day including midnight', () => {
  const end = Date.parse('2026-01-04T00:00:00+08:00')
  const url =
    'https://live.ximalaya.com/radio-first-page-app/history/1011/24.m3u8?start=' +
    (end - 3600000) +
    '&end=' +
    end
  const check = (value: string, day = 0, now = end) =>
    broadcastSlot(value, '1011', day, '23:00', '00:00', now)
  const slot = check(url)!
  expect(replayId.test(slot.id)).toBe(true)
  expect(isXmLive({ source: 'XM', resourceId: slot.id })).toBe(false)
  expect(check(url, 1, end - 1)).toBeUndefined()
  expect(check(url, 2)).toBeUndefined()
  expect(check(url, 1)).toBeUndefined()
  expect(check(url.replace('1011', '966'))).toBeUndefined()
  expect(check(url.replace('live.ximalaya.com', 'invalid.example'))).toBeUndefined()
  expect(check(url + '&start=0')).toBeUndefined()
})

it('refuses keys, nested addresses, incomplete replay and segments from other radios', () => {
  const uri = 'https://broadcast.tx.xmcdn.com/live/1011_24_sample.aac'
  const list = '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:7,\n' + uri + '\n#EXT-X-ENDLIST'
  const parse = (value: string) => parseAacList(value, '1011', true)
  expect(parse(list).parts).toEqual([{ seconds: 7, url: uri }])
  for (const bad of [
    list.replace('1011', '966'),
    list.replace('https:', 'http:'),
    list.replace(uri, 'child.m3u8'),
    list.replace('#EXTINF', '#EXT-X-KEY:METHOD=AES-128\n#EXTINF'),
    list.replace('#EXT-X-ENDLIST', ''),
    list.replace('.aac', '.ts')
  ]) {
    expect(() => parse(bad)).toThrow()
  }
  expect(() => parseAacList(list, '1011', false)).toThrow()
  const live = list
    .replace('#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-MEDIA-SEQUENCE:123')
    .replace('#EXT-X-ENDLIST', '')
  expect(parseAacList(live, '1011', false).sequence).toBe(123)
})

it('only records complete ADTS frames, including the final frame', () => {
  const frame = Buffer.from([255, 241, 92, 64, 1, 31, 252, 42])
  expect(validateAdts(Buffer.concat([frame, frame]))).toHaveLength(16)
  for (const bad of [
    Buffer.alloc(0),
    Buffer.from('invalid'),
    frame.subarray(0, 7),
    Buffer.concat([frame, frame.subarray(0, 5)])
  ])
    expect(() => validateAdts(bad)).toThrow()
})

it('rejects forged replay tokens before any request', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const song = remoteTrack('XM', 'fm_back_1011_1797634800000_1797642000000', 'show', 'FM')[0]
  await expect(liveResponse(song, '../index.m3u8', '123', AbortSignal.timeout(2000))).rejects.toThrow()
  await expect(liveResponse(song, '0.aac', '123?', AbortSignal.timeout(2000))).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})
