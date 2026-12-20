import { afterEach, expect, it, vi } from 'vitest'
import { stream, deliveredSource, expectedDuration } from '../../src/services/online'
import { remoteTrack } from '../../src/services/media/remote'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { deniesTrackDownload } from '../../src/shared/access'

const audio = (length = 1000000) => {
  const data = new Uint8Array(length)
  data.set([73, 68, 51])
  return new Response(data, {
    headers: { 'content-type': 'audio/mpeg', 'content-length': String(length) }
  })
}
const track = (source: string) => remoteTrack(source, '52', '风', '海', '', 180)[0]
const signal = new AbortController().signal
afterEach(() => vi.unstubAllGlobals())

it.each(['HF', 'GG'])(
  'rechecks %s binding, reuses only a matching link and rejects a revoked post',
  async (source) => {
    const t = track(source)
    let id = '321',
      closed = false
    const opened: string[] = []
    let queries = 0
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const u = new URL(String(input))
      if (u.hostname.startsWith('www.'))
        return new Response(
          closed
            ? '<audio controlslist="nodownload"></audio>'
            : '<div class="abc-splayer-player" data-type="kuwo" data-href="' + id + '"></div>'
        )
      if (u.hostname === 'mobi.kuwo.cn') {
        queries++
        return Response.json({
          code: 200,
          data: { rid: id, duration: 180, url: 'https://cdn.kuwo.cn/' + id + '.mp3' }
        })
      }
      opened.push(u.pathname)
      return audio()
    })
    const save = () => stream(t, null, signal, 128000, 'download')
    await (await stream(t, 'bytes=0-', signal, 128000, 'play', true)).body?.cancel()
    const first = await save()
    expect(expectedDuration(first)).toBe(180)
    expect(deliveredSource(t, first)).toBe('KW')
    expect(queries).toBe(1)
    id = '456'
    await save()
    expect(queries).toBe(2)
    closed = true
    await expect(save()).rejects.toThrow(NotAvailable)
    expect(opened).toEqual(['/321.mp3', '/321.mp3', '/456.mp3'])
  }
)

it.each(['full', 'jingle', 'mismatch', 'foreign'])(
  'validates the GG player and falls back on %s',
  async (mode) => {
    const t = track('GG')
    const paths: string[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const u = new URL(String(input))
      if (u.pathname.endsWith('.htm'))
        return new Response('<script>var musicTags=[{type:"kuwo",id:"12"}];</script>')
      if (u.pathname.endsWith('.php')) {
        const url =
          mode === 'foreign' ? 'https://unrelated.example/audio' : 'https://cdn.kuwo.cn/player.mp3'
        const rot = url.replace(/[A-Za-z]/g, (c) =>
          String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13))
        )
        return Response.json({
          code: 0,
          data: [
            {
              title: '风',
              author: mode === 'mismatch' ? '其他' : '海',
              url: Buffer.from(rot).toString('base64')
            }
          ]
        })
      }
      if (u.hostname === 'mobi.kuwo.cn')
        return Response.json({
          code: 200,
          data: { rid: '12', duration: 180, url: 'https://cdn.kuwo.cn/native.mp3' }
        })
      paths.push(u.href)
      return audio(mode === 'jingle' && u.pathname === '/player.mp3' ? 76800 : undefined)
    })
    const r = await stream(t, null, signal, 128000, 'download')
    expect(expectedDuration(r)).toBe(180)
    expect(paths.at(-1)).toBe('https://cdn.kuwo.cn/' + (mode === 'full' ? 'player' : 'native') + '.mp3')
    expect(paths).toHaveLength(mode === 'jingle' ? 2 : 1)
  }
)

it.each(['full', 'trial', 'wrong-id', 'encrypted', 'unknown', 'member'])(
  'verifies Migu on same-ID PQ fallback (%s)',
  async (mode) => {
    const t = track('MG')
    const rates: string[] = []
    const ranges: (string | null)[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, opts: RequestInit) => {
      const u = new URL(String(input))
      if (u.pathname.includes('resourceinfo'))
        return Response.json({
          resource: [
            {
              copyrightId: '52',
              contentId: '123',
              isDownload: '0',
              vipDownload: 0,
              auditionsType: '00',
              needEncrypt: 0
            }
          ]
        })
      if (u.pathname.endsWith('/v1.0')) {
        const tone = u.searchParams.get('toneFlag')!
        rates.push(tone)
        expect(u.searchParams.get('copyrightId')).toBe('52')
        expect(u.searchParams.get('contentId')).toBe('123')
        if (tone === 'HQ') {
          // An empty success can fall back. Do not treat a tier name as a
          // documented business code, or retry an unknown refusal.
          const cannotCode = mode === 'unknown' ? 'HQ' : mode === 'member' ? '440013' : '440003'
          return Response.json({ code: '000000', data: { cannotCode, freeListenType: 0 } })
        }
        return Response.json({
          code: '000000',
          data: {
            song: { copyrightId: mode === 'wrong-id' ? '17' : '52', duration: 180 },
            freeListenType: mode === 'trial' ? 1 : 0,
            needEncrypt: mode === 'encrypted' ? 1 : 0,
            url: 'https://cdn.migu.cn/song.mp3'
          }
        })
      }
      ranges.push(new Headers(opts.headers).get('Range'))
      return audio()
    })
    const transfer = stream(t, null, signal, 320000, 'download')
    if (mode === 'full') {
      expect(expectedDuration(await transfer)).toBe(180)
      expect(ranges).toEqual(['bytes=0-'])
    } else {
      await expect(transfer).rejects.toThrow(NotAvailable)
      expect(ranges).toEqual([])
    }
    expect(rates).toEqual(mode === 'unknown' || mode === 'member' ? ['HQ'] : ['HQ', 'PQ'])
  }
)

it.each([
  'full',
  'range',
  'untyped',
  'changed',
  'forbidden',
  'document',
  'missing',
  'generic',
  'json',
  'digest',
  'weak-digest'
])('accepts a verified Qishui MP4 and requires the original ETag on a backup range (%s)', async (mode) => {
  const requests: string[] = []
  const full = ['full', 'missing', 'generic', 'json'].includes(mode)
  const digest = mode.endsWith('digest')
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input))
    if (u.hostname === 'beta-luna.douyin.com')
      return Response.json({
        seo_track: { track: { id: '52', duration: 180000 } },
        track_player: { url_player_info: 'https://vod-luna.douyin.com/music' }
      })
    if (u.hostname === 'vod-luna.douyin.com')
      return Response.json({
        Result: {
          Data: {
            PlayInfoList: [
              {
                Quality: 'medium',
                Duration: 180,
                MainPlayUrl: 'https://v.douyinvod.com/one',
                BackupPlayUrl: 'https://v.douyinvod.com/two',
                FileHash: digest ? 'a'.repeat(32) : undefined
              }
            ]
          }
        }
      })
    requests.push(u.pathname)
    if (!full) {
      const headers = new Headers(init?.headers)
      expect(headers.get('range')).toBe('bytes=512-')
      expect(headers.get('if-range')).toBe(digest ? null : '"song"')
    }
    if (mode === 'forbidden') return new Response(null, { status: 403 })
    if (u.pathname === '/one') {
      if (mode === 'json') return Response.json({ error: 'login' })
      if (mode === 'missing') return new Response(new Uint8Array(256))
      if (mode === 'generic')
        return new Response(new Uint8Array(256), { headers: { 'content-type': 'binary/octet-stream' } })
    }
    if (!full && (u.pathname === '/two' || mode === 'untyped'))
      return new Response(new Uint8Array(999488), {
        status: 206,
        headers: {
          'content-range': 'bytes 512-999999/1000000',
          'content-length': '999488',
          ...(u.pathname === '/two' ? { 'content-type': 'audio/mp4' } : {}),
          etag: mode === 'changed' ? '"new"' : mode === 'weak-digest' ? 'W/"weak"' : '"song"'
        }
      })
    const data = new Uint8Array(1000000)
    data.set(Buffer.from(mode === 'document' ? '<html>login' : '0000ftypM4A '))
    return new Response(data, {
      headers: { 'content-type': 'application/mp4', 'content-length': '1000000' }
    })
  })
  const save = stream(
    track('QS'),
    full ? null : 'bytes=512-',
    signal,
    128000,
    'download',
    false,
    false,
    full || digest ? undefined : '"song"'
  )
  if (mode === 'json') {
    await expect(save).rejects.toThrow('来源没有提供可用音频')
    expect(requests).toEqual(['/one'])
    return
  }
  if (mode === 'forbidden' || mode === 'document') {
    await expect(save).rejects.toThrow(NotAvailable)
    expect(requests).toEqual(['/one'])
    return
  }
  const response = await save
  expect(response.status).toBe(full || mode === 'changed' || mode === 'weak-digest' ? 200 : 206)
  expect(expectedDuration(response)).toBe(180)
  expect(response.headers.get('content-type')).toBe('audio/mp4')
  expect(requests).toEqual(mode === 'full' ? ['/one'] : ['/one', '/two'])
  await response.body?.cancel()
})

it.each(['full', 'short', 'vip', 'locked', 'denied'])(
  'requires a complete, playable Qishui rendition (%s)',
  async (mode) => {
    const t = track('QS')
    Object.assign(t.remote!, { onlyVipPlay: false, onlyVipDownload: true })
    expect(deniesTrackDownload(t)).toBe(false)
    const opened: string[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const u = new URL(String(input))
      if (u.hostname === 'beta-luna.douyin.com')
        return Response.json({
          seo_track: {
            track: {
              id: '52',
              duration: 180000,
              label_info: {
                only_vip_download: true,
                only_vip_playable: mode === 'vip',
                quality_map: {
                  medium: {
                    play_detail: { need_vip: false, need_purchase: false },
                    download_detail: { need_vip: true }
                  }
                }
              }
            }
          },
          track_player: { url_player_info: 'https://vod-luna.douyin.com/music' }
        })
      if (u.hostname === 'vod-luna.douyin.com')
        return Response.json({
          Result: {
            Data: {
              PlayInfoList: [
                {
                  Quality: 'medium',
                  canDownload: mode !== 'denied',
                  Duration: mode === 'short' ? 30 : 180,
                  EncryptionMethod: mode === 'locked' ? 'encrypted' : '',
                  MainPlayUrl: 'https://v.douyinvod.com/song.mp3'
                }
              ]
            }
          }
        })
      opened.push(u.pathname)
      return audio()
    })
    const save = stream(t, null, signal, 128000, 'download')
    if (mode === 'full' || mode === 'vip') {
      expect(expectedDuration(await save)).toBe(180)
      expect(opened).toEqual(['/song.mp3'])
    } else {
      await expect(save).rejects.toThrow(NotAvailable)
      expect(opened).toEqual([])
    }
  }
)
