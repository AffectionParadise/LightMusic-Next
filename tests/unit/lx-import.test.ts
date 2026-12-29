import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  downloadLxScript,
  lxMaxBytes,
  lxScriptUrl,
  lxAudio,
  lxRequest,
  musicQuery
} from '../../src/services/integrations/lx'
import { lxRendition } from '../../src/main/integrations/lxRendition'
import { qualityLabel } from '../../src/services/media/mediaInspection'
import { remoteTrack } from '../../src/services/media/remote'
import { commandSchema } from '../../src/main/commands'

const { lookup, request, httpRequest } = vi.hoisted(() => ({
  lookup: vi.fn(),
  request: vi.fn(),
  httpRequest: vi.fn()
}))
vi.mock('node:http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:http')>()),
  request: httpRequest
}))
vi.mock('node:dns/promises', () => ({ lookup }))
vi.mock('node:https', () => ({ request }))

function respond(
  statusCode: number,
  headers: Record<string, string>,
  chunks: Buffer[] = [],
  transport = request
) {
  transport.mockImplementationOnce(() => {
    const req = new EventEmitter()
    const stream = Object.assign(Readable.from(chunks), { headers, statusCode })
    return Object.assign(req, { end: () => req.emit('response', stream) })
  })
}
const link = 'https://example.org/latest.js'
const download = () => downloadLxScript(link, AbortSignal.timeout(1000))

describe('LX link imports', () => {
  beforeEach(() => {
    request.mockReset()
    lookup.mockReset().mockResolvedValue({ address: '8.8.8.8', family: 4 })
  })
  it('accepts copied Markdown escapes and validates the IPC payload', () => {
    expect(lxScriptUrl(' https\\://example.org/raw\\.example.org/latest.js?v=1 ').href).toBe(
      'https://example.org/raw.example.org/latest.js?v=1'
    )
    expect(commandSchema.safeParse({ type: 'lxImportUrl', url: link }).success).toBe(true)
    for (const url of [undefined, ' ', 'a'.repeat(8193), false]) {
      expect(commandSchema.safeParse({ type: 'lxImportUrl', url }).success).toBe(false)
    }
    for (const bad of [
      'http://example.org/x',
      'file:///x',
      'https://a:b@example.org/x',
      'https://127.0.0.1/x',
      'https://example.org:8443/x',
      'https://example.org\\@other.org/x'
    ]) {
      expect(() => lxScriptUrl(bad)).toThrow('address')
    }
  })
  it('checks each redirect, preserves bytes and omits URL parameters from the fallback name', async () => {
    const bytes = Buffer.from('/** @name 🌾 */\r\nvoid 0\n')
    respond(301, { location: '/redirect' })
    respond(307, { location: 'https://cdn.example.org/track.js?token=private' })
    respond(200, { 'content-type': 'text/plain' }, [bytes.subarray(0, 11), bytes.subarray(11)])
    expect(await download()).toEqual({ bytes, name: 'track.js' })
    expect(lookup.mock.calls.map(([host]) => host)).toEqual([
      'example.org',
      'example.org',
      'cdn.example.org'
    ])
    expect(request.mock.calls[2][0].search).toBe('?token=private')
    const cb = vi.fn()
    request.mock.calls[2][1].lookup('cdn.example.org', {}, cb)
    expect(cb).toHaveBeenCalledWith(null, '8.8.8.8', 4)
  })
  it('blocks private DNS answers on later hops, protocol downgrades and redirect loops', async () => {
    lookup.mockResolvedValueOnce({ address: '8.8.8.8' }).mockResolvedValueOnce({ address: '192.168.1.1' })
    respond(302, { location: 'https://cdn.example.org/test.js' })
    await expect(download()).rejects.toThrow('address')
    respond(303, { location: 'http://example.org/file.js' })
    await expect(download()).rejects.toThrow('address')
    expect(request).toHaveBeenCalledTimes(2)
    for (let n = 0; n < 4; n++) respond(302, { location: '/loop' })
    await expect(download()).rejects.toThrow('download')
    expect(request).toHaveBeenCalledTimes(6)
  })
  it('rejects error pages and oversized or incomplete responses', async () => {
    respond(404, {})
    await expect(download()).rejects.toMatchObject({ code: 'download', status: 404 })
    respond(206, {})
    await expect(download()).rejects.toThrow('download')
    respond(200, { 'content-type': 'text/html; charset=utf-8' })
    await expect(download()).rejects.toThrow('html')
    respond(200, { 'content-length': String(lxMaxBytes + 1) })
    await expect(download()).rejects.toThrow('size')
    respond(200, {}, [Buffer.alloc(lxMaxBytes), Buffer.of(1)])
    await expect(download()).rejects.toThrow('size')
  })
  it('cancels pending DNS lookups without starting the connection', async () => {
    lookup.mockReturnValueOnce(new Promise(() => {}))
    const controller = new AbortController()
    const pending = downloadLxScript(link, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(request).not.toHaveBeenCalled()
  })
})

describe('LX playback transport', () => {
  const signal = () => AbortSignal.timeout(1000)
  beforeEach(() => {
    httpRequest.mockReset()
    request.mockReset()
    lookup.mockReset().mockResolvedValue({ address: '8.8.8.8', family: 4 })
  })
  it('accepts HTTP and public IPv4 only during playback, with source headers and no plaintext authorization', async () => {
    const url = 'http://8.8.8.8/resolve'
    await expect(lxRequest(url, {}, signal(), 'script')).rejects.toThrow()
    expect(() => lxScriptUrl('https://8.8.8.8/source.js')).toThrow()
    respond(200, {}, [Buffer.from('{"ok":true}')], httpRequest)
    const response = await lxRequest(
      url,
      {
        headers: {
          'User-Agent': 'lx-music/desktop',
          ver: '2.0.0',
          'Source-Ver': '1',
          tag: 'abc',
          Host: 'localhost',
          Cookie: 'private',
          Authorization: 'secret'
        }
      },
      signal(),
      'playback'
    )
    expect(response.body).toEqual({ ok: true })
    expect(httpRequest.mock.calls[0][1].headers).toEqual({
      accept: '*/*',
      'user-agent': 'lx-music/desktop',
      ver: '2.0.0',
      'source-ver': '1',
      tag: 'abc'
    })
    expect(lookup).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
    respond(200, {})
    await lxRequest('https://8.8.8.8/resolve', {}, signal(), 'playback')
    expect(request).toHaveBeenCalledOnce()
  })
  it('preserves signed HTTP audio URLs and byte ranges through redirects', async () => {
    respond(302, { location: 'http://8.8.8.8/audio?a=b%2Fc' }, [], httpRequest)
    respond(
      206,
      { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-2/500' },
      [Buffer.from('ID3')],
      httpRequest
    )
    const r = await lxAudio('http://media.example.org/a', 'bytes=0-2', signal())
    expect(r.status).toBe(206)
    expect(r.headers.get('content-range')).toBe('bytes 0-2/500')
    expect(await r.text()).toBe('ID3')
    expect(lookup).toHaveBeenCalledOnce()
    expect(httpRequest.mock.calls[1][0].href).toBe('http://8.8.8.8/audio?a=b%2Fc')
    expect(httpRequest.mock.calls[1][1].headers.Range).toBe('bytes=0-2')
    expect(request).not.toHaveBeenCalled()
  })
  it('rejects nonpublic hosts before connecting and rechecks all audio redirects', async () => {
    for (const host of [
      'localhost',
      '127.1',
      '2130706433',
      '0x7f000001',
      '[::ffff:127.0.0.1]',
      '168.63.129.16',
      '192.168.0.1',
      '169.254.169.254',
      '100.64.0.1',
      '10.0.0.2',
      '8.8.8.8:9090',
      'user@8.8.8.8'
    ]) {
      await expect(lxRequest('http://' + host + '/', {}, signal(), 'playback')).rejects.toThrow()
    }
    await expect(lxAudio('http://8.8.8.8/preview/music.mp3', null, signal())).rejects.toThrow()
    expect(httpRequest).not.toHaveBeenCalled()
    expect(lookup).not.toHaveBeenCalled()
    respond(302, { location: 'http://127.0.0.1/test' })
    await expect(lxAudio(link, null, signal())).rejects.toThrow()
    respond(302, { location: 'http://cdn.example.org/file.mp3' })
    lookup.mockResolvedValueOnce({ address: '192.168.0.1' })
    await expect(lxAudio('https://8.8.8.8/audio', null, signal())).rejects.toThrow()
    expect(httpRequest).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(2)
  })
  it.each(['hires', 'atmosphere', 'master'] as const)(
    'selects the best delivered LX file after a missing or downgraded %s request and preserves its ranges',
    async (quality) => {
      const track = remoteTrack('KG', '52', 'Test signal', 'Tester', 'Album', 4)[0]
      const script = {}
      const types: string[] = []
      const options = (range: string | null) =>
        lxRendition(
          track,
          range,
          signal(),
          quality,
          5000,
          false,
          script,
          () => true,
          (level) => {
            const type =
              typeof level === 'string'
                ? 'flac24bit'
                : level === 999000
                  ? 'flac'
                  : level === 320000
                    ? '320k'
                    : '128k'
            return {
              type,
              resolve: async () => {
                types.push(type)
                if (type === 'flac24bit' && quality === 'hires') return
                return 'https://fsandroid.tx.kugou.com/' + (type === '320k' ? 'hq' : 'lq')
              }
            }
          }
        )
      const headers = { 'content-type': 'application/octet-stream' }
      for (const rate of [128, 320]) {
        const bytes = Buffer.alloc(rate * 500)
        bytes.write('ID3')
        respond(200, { ...headers, 'content-length': String(bytes.length) }, [bytes])
      }
      const selected = await options(null)
      expect(qualityLabel(track, selected)).toContain('320 kbps')
      expect((await selected.arrayBuffer()).byteLength).toBe(160000)
      expect(types).toEqual(['flac24bit', 'flac', '320k'])
      expect(request).toHaveBeenCalledTimes(2)
      respond(206, { ...headers, 'content-range': 'bytes 20-22/160000' }, [Buffer.from('abc')])
      const part = await options('bytes=20-22')
      expect(part.headers.get('content-type')).toBe('audio/mpeg')
      expect(await part.text()).toBe('abc')
      expect(request.mock.calls.at(-1)?.[0].pathname).toBe('/hq')
      expect(types).toHaveLength(3)
      respond(206, { ...headers, 'content-range': 'bytes 23-25/180000' }, [Buffer.from('bad')])
      await expect(options('bytes=23-25')).rejects.toThrow('Invalid audio response')
    }
  )

  it('does not accept binary documents or retry an explicit LX denial as a missing tier', async () => {
    const t = remoteTrack('KG', '52', 'Test signal', 'A', 'B', 4)[0]
    const headers = { 'content-type': 'application/octet-stream' }
    for (const [status, host] of [
      [200, 'fsandroid.tx.kugou.com'],
      [200, 'cdn.example.org'],
      [403, 'fsandroid.tx.kugou.com']
    ] as const) {
      const resolve = vi.fn(async () => 'https://' + host + '/test')
      respond(status, headers, [
        Buffer.from(host === 'cdn.example.org' ? 'ID3          ' : '<html>denied</html>')
      ])
      await expect(
        lxRendition(
          t,
          null,
          signal(),
          'master',
          5000,
          false,
          {},
          () => true,
          (level) => ({ type: String(level), resolve })
        )
      ).rejects.toThrow()
      expect(resolve).toHaveBeenCalledTimes(1)
    }
  })
  it('selects LX tiers from the script capabilities despite old Kuwo masks', () => {
    const track = {
      id: 'KW-1',
      title: 'Demo',
      artist: 'A',
      album: 'B',
      format: 'KW',
      source: 'KW',
      duration: 120,
      remote: { id: '42', payPlay: '1110' }
    }
    const sources = { kw: ['128k', '320k', 'flac'] }
    expect(musicQuery(track, 320000, sources)?.info.type).toBe('320k')
    expect(musicQuery(track, 320000, { kw: ['320k'] })?.info.type).toBe('320k')
    track.remote.payPlay = '1111'
    expect(musicQuery(track, 999000, sources)?.info.type).toBe('flac')
  })
})
