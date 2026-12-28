import { it, expect, vi, afterEach } from 'vitest'
import { remoteTrack } from '../../src/services/media/remote'
import { stream, qualityLabel } from '../../src/services/online'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { flacPrefix } from '../helpers/media-header'

afterEach(() => vi.unstubAllGlobals())
it.each(['better', 'same', 'denial'] as const)(
  'checks actual download headers when Java labels a low rate stream FLAC (%s)',
  async (variant) => {
    const [t] = remoteTrack('NC', '41', 'Test', 'Artist', 'Album', 4)
    t.remote!.canDownload = 1
    const requests: string[] = []
    const low = Buffer.alloc(64000)
    low.write('ID3')
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const u = new URL(input)
      requests.push(u.pathname)
      if (u.pathname === '/Song_V1')
        return Response.json({
          status: 200,
          data: [{ id: 41, duration: 4, canDownload: 1, url: 'https://a.music.126.net/java.flac' }]
        })
      if (u.pathname === '/java.flac')
        return new Response(low, {
          headers: { 'content-type': 'audio/flac', 'content-length': String(low.length) }
        })
      if (u.pathname.includes('player/url'))
        return Response.json({
          code: 200,
          data: [
            {
              id: 41,
              code: 200,
              type: 'flac',
              canDownload: variant === 'denial' ? 0 : 1,
              url: 'https://a.music.126.net/native.flac'
            }
          ]
        })
      if (u.pathname === '/native.flac')
        return new Response(variant === 'better' ? flacPrefix(4, 96000, 24) : low, {
          headers: {
            'content-type': 'audio/mpeg',
            'content-length': variant === 'better' ? '64' : String(low.length)
          }
        })
      throw Error('unexpected request')
    })
    const next = stream(t, null, AbortSignal.timeout(4000), 999000, 'download', false, true)
    if (variant === 'denial') await expect(next).rejects.toBeInstanceOf(NotAvailable)
    else {
      const response = await next
      expect(qualityLabel(t, response)).toContain(
        variant === 'better' ? 'FLAC · Hi-Res' : 'MP3 · ≈128 kbps'
      )
      expect((await response.bytes()).byteLength).toBe(variant === 'better' ? 64 : 64000)
    }
    expect(requests[1]).toBe('/java.flac')
    expect(requests[2]).toContain('player/url')
  }
)
it.each(['match', 'mismatch', 'refusal'] as const)(
  'uses current NetEase file identity and duration without refreshing cached access flags (%s)',
  async (variant) => {
    const [track] = remoteTrack('NC', '41', 'Test', 'Artist', 'Album', 180)
    const paths: string[] = []
    vi.stubGlobal('fetch', async (url: string | URL) => {
      const u = new URL(url)
      paths.push(u.pathname)
      if (u.pathname === '/Song_V1') {
        return Response.json({
          status: 200,
          data: [
            {
              id: 41,
              duration: variant === 'mismatch' ? 90000 : 180000,
              canDownload: variant === 'refusal' ? 0 : 1,
              url: 'https://a.music.126.net/verified.flac'
            }
          ]
        })
      }
      if (u.pathname === '/verified.flac')
        return new Response(flacPrefix(180), { headers: { 'content-type': 'audio/flac' } })
      if (u.pathname.includes('/player/url'))
        return Response.json({ code: 200, data: [{ code: -110, id: 41 }] })
      throw Error('unexpected request')
    })
    const pending = stream(track, null, AbortSignal.timeout(4000), 999000, 'download', false, true)
    if (variant === 'match') expect(qualityLabel(track, await pending)).toBe('FLAC')
    else await expect(pending).rejects.toBeInstanceOf(NotAvailable)
    expect(paths).not.toContain('/api/v3/song/detail')
    expect(paths.includes('/verified.flac')).toBe(variant === 'match')
    expect(track.remote!.fee).toBeUndefined()
  }
)
