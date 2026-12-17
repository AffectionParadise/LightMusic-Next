import { flacPrefix } from '../helpers/media-header'
import { afterEach, expect, it, vi } from 'vitest'
import { stream, qualityLabel } from '../../src/services/online'
import { remoteTrack } from '../../src/services/media/remote'
import { deliveredLevel } from '../../src/shared/quality'

afterEach(() => vi.unstubAllGlobals())
const signal = () => AbortSignal.timeout(4000)
function fixture(bytes: Buffer, size: number) {
  vi.stubGlobal('fetch', async (url: string | URL) => {
    if (!new URL(url).pathname.endsWith('.flac')) return new Response('<audio src="/song.flac"></audio>')
    return new Response(new Uint8Array(bytes), {
      status: 206,
      headers: {
        'content-type': 'audio/flac',
        'content-range': 'bytes 0-' + (bytes.length - 1) + '/' + size
      }
    })
  })
}
it.each(['HF', 'GG'])(
  'does not report SQ for a %s MP3 marked audio/flac with no catalogue duration',
  async (source) => {
    const mp3 = Buffer.alloc(16384)
    for (let i = 0; i + 4 < mp3.length; i += 417) mp3.writeUInt32BE(0xfffb9064, i)
    fixture(mp3, 2880000)
    const [track] = remoteTrack(source, '21', '云', '夏至')
    const r = await stream(track, 'bytes=0-16383', signal(), 999000)
    expect(track.duration).toBeCloseTo(180)
    expect(qualityLabel(track, r)).toBe('MP3 · ≈128 kbps')
    expect(deliveredLevel(qualityLabel(track, r))).toBe(128000)
    await r.body?.cancel()
  }
)
it.each(['HF', 'GG'])('validates %s STREAMINFO and rejects a false FLAC signature', async (source) => {
  const [track] = remoteTrack(source, '21', '云', '夏至')
  const data = Buffer.alloc(512)
  data.write('fLaC')
  fixture(data, 19200000)
  await expect(stream(track, 'bytes=0-16383', signal(), 999000)).rejects.toThrow()
  data[7] = 34
  data.writeUInt32BE(44100 * 4096 + 512 + 15 * 16, 18)
  data.writeUInt32BE(44100 * 180, 22)
  const r = await stream(track, 'bytes=0-16383', signal(), 999000)
  expect(track.duration).toBe(180)
  expect(qualityLabel(track, r)).toBe('FLAC · ≈853 kbps')
  await r.body?.cancel()
})
it('retains a verified playback URL for each rendition independently', async () => {
  let calls = 0
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = new URL(input)
    if (url.hostname === 'mobi.kuwo.cn') {
      calls++
      const lossless = url.searchParams.get('br') === '2000kflac' && calls === 1
      return Response.json({
        code: 200,
        data: {
          duration: 180,
          bitrate: lossless ? 2000 : 128,
          url: 'https://cdn.kuwo.cn/test.' + (lossless ? 'flac' : 'mp3')
        }
      })
    }
    return url.pathname.endsWith('.flac')
      ? new Response(flacPrefix(180), { headers: { 'content-type': 'audio/flac' } })
      : new Response('ID3-test-fixture', { headers: { 'content-type': 'audio/mpeg' } })
  })
  const [track] = remoteTrack('KW', '21', '云', '夏至', '四季', 180)
  const play = async (level: number) => {
    const r = await stream(track, null, signal(), level, 'play', true)
    await r.body?.cancel()
    return qualityLabel(track, r)
  }
  expect(await play(999000)).toBe('FLAC')
  expect(await play(128000)).toBe('MP3')
  expect(await play(999000)).toBe('FLAC')
  expect(calls).toBe(2)
})
