import { afterEach, expect, it, vi } from 'vitest'
import { audioList, audioFile, meHls, meAudio, releaseAudioLists } from '../../src/services/media/meAudio'
import { NotAvailable } from '../../src/services/media/mediaSources'
import type { Local } from '../../src/shared/model'
import { missedPages, restoredPage } from '../../src/core/appendPage'
const signal = new AbortController().signal
const base = 'https://static.missevan.com/record/part.m3u8?signature=hidden'
const list = (body: string) => '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:7\n' + body + '\n#EXT-X-ENDLIST\n'
const clear = list('#EXTINF:4,\n1.aac?signature=hidden\n#EXTINF:4,\n2.aac')
const adts = () => new Response(Uint8Array.of(255, 241, 10, 22))
const track = (): Local => ({
  id: 'me-25',
  title: '节目',
  source: 'ME',
  remote: { id: '25' },
  duration: 8,
  artist: '主播',
  album: '',
  format: 'ME'
})
function metadata(fields: Record<string, unknown> = {}) {
  return Response.json({
    success: true,
    info: { sound: { id: 25, soundurl: base, download: 1, ...fields } }
  })
}
afterEach(() => {
  releaseAudioLists()
  vi.unstubAllGlobals()
})

it('rejects key changes including late encryption, incomplete, mixed and foreign lists before requesting a segment', () => {
  for (const directive of [
    '#EXT-X-KEY:METHOD=SAMPLE-AES,URI="key"',
    '#EXT-X-SESSION-KEY:METHOD=AES-128,URI="key"'
  ]) {
    expect(() => audioList(list('#EXTINF:8,\n1.aac\n' + directive), base, 8)).toThrow(
      expect.objectContaining({ detail: 'protected' })
    )
  }
  for (const bad of [
    clear.replace('#EXT-X-ENDLIST', ''),
    clear.replace('2.aac', '2.ts'),
    clear.replace('1.aac', 'https://missevan.com.invalid/1.aac'),
    clear.replace('1.aac', '/preview/1.aac'),
    clear.replace('1.aac', 'file:///a.aac'),
    list('#EXTINF:8,\n1.m4s'),
    list('#EXTINF:1,\n1.mp3'),
    list('#EXTINF:8,\n1.aac\n#EXTINF:1,'),
    list('#EXT-X-BYTERANGE:2\n#EXTINF:8,\n1.aac')
  ])
    expect(() => audioList(bad, base, 8)).toThrow(NotAvailable)
})
it('checks access and identity before loading any list, even for a public track', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const t = track()
  await expect(meAudio({ ...t, restricted: true }, 320000, 'play', signal)).rejects.toThrow(NotAvailable)
  expect(request).not.toHaveBeenCalled()
  request.mockResolvedValueOnce(metadata({ download: 0 }))
  await expect(
    meAudio({ ...t, remote: { id: '25', download: 0 } }, 320000, 'download', signal)
  ).rejects.toThrow(NotAvailable)
  expect(request).toHaveBeenCalledTimes(1)
  for (const data of [
    { download: 0 },
    { download: undefined },
    { sound_id: '8' },
    { vip: 1 },
    { need_pay: true },
    { canDownload: false }
  ]) {
    request.mockResolvedValueOnce(metadata(data))
    await expect(meAudio(t, 128000, 'download', signal)).rejects.toThrow(NotAvailable)
  }
  expect(request).toHaveBeenCalledTimes(7)
})
it('prefers the configured tier, falls back on missing content, and stops on explicit HTTP refusals', async () => {
  const low = 'https://static.missevan.com/audio.m4a'
  const request = vi
    .fn()
    .mockResolvedValueOnce(metadata({ soundurl_128: low }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', request)
  expect((await meAudio(track(), 320000, 'play', signal)).url).toBe(low)
  expect(request.mock.calls[1][0]).toBe(base)
  request
    .mockResolvedValueOnce(metadata({ soundurl_128: low }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  await expect(meAudio(track(), 320000, 'play', signal)).rejects.toThrow('HTTP 403')
  request.mockResolvedValueOnce(metadata({ soundurl_128: low }))
  expect((await meAudio(track(), 128000, 'play', signal)).url).toBe(low)
  expect(request).toHaveBeenCalledTimes(5)
})
it('binds opaque media parts to their owner, and retires them on release', async () => {
  const t = track()
  const request = vi
    .fn()
    .mockResolvedValueOnce(metadata())
    .mockResolvedValueOnce(new Response(clear))
    .mockResolvedValueOnce(adts())
  vi.stubGlobal('fetch', request)
  const output = await (await meHls(t, 'index.m3u8', 128000, signal)).text()
  expect(output).not.toMatch(/missevan|signature|hidden/)
  expect(output).toContain('#EXT-X-MEDIA-SEQUENCE:7')
  const urls = output.split('\n').filter((x) => x.startsWith('light://hls/me-25/'))
  expect(urls).toHaveLength(2)
  const token = urls[0].split('/').pop()!
  await expect(meHls(track(), token, 128000, signal)).rejects.toThrow(NotAvailable)
  const data = await meHls(t, token, 128000, signal)
  expect(data.headers.get('content-type')).toBe('audio/aac')
  expect((await data.arrayBuffer()).byteLength).toBe(4)
  releaseAudioLists()
  await expect(meHls(t, token, 128000, signal)).rejects.toThrow(NotAvailable)
  expect(request).toHaveBeenCalledTimes(3)
})
it('refuses incomplete tails, range appends, disguised HTML and protected init boxes', async () => {
  const parts = audioList(clear, base, 8)
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  await expect(audioFile(parts, 'bytes=4-', signal, true)).rejects.toThrow(NotAvailable)
  expect(request).not.toHaveBeenCalled()
  for (const bad of [
    new Response(null, { status: 206 }),
    new Response('short', { headers: { 'content-length': '500' } }),
    new Response('<html>error')
  ]) {
    request.mockResolvedValueOnce(adts()).mockResolvedValueOnce(bad)
    const data = await audioFile(parts, null, signal, true)
    await expect(data.arrayBuffer()).rejects.toThrow()
  }
  const fragmented = audioList(list('#EXT-X-MAP:URI="init.mp4"\n#EXTINF:8,\n1.m4s'), base, 8)
  request.mockResolvedValueOnce(new Response('0000ftyp0000moov0000pssh'))
  await expect(audioFile(fragmented, null, signal, true)).rejects.toMatchObject({ detail: 'protected' })
})
it('retains outstanding pages across successes and clears only the exact retry', () => {
  const original = missedPages(undefined, 1, ['KG', 'ME'])
  const pending = missedPages(missedPages(original, 2, []), 3, ['ME', 'ME'])
  expect(original).toEqual({ KG: [1], ME: [1] })
  expect(pending).toEqual({ KG: [1], ME: [1, 3] })
  expect(missedPages(pending, 1, ['KG'])).toEqual({ KG: [1], ME: [3] })
  expect(missedPages(pending, 3)).toEqual(original)
  expect(missedPages(original, 1)).toEqual({})
  const first = restoredPage(pending, 'ME', 1)
  expect(first.ME).toEqual([3])
  expect(restoredPage(first, 'ME', 3)).toEqual({ KG: [1] })
})

const byteList = list(
  '# Created with Bento4\n#\n#EXT-X-MAP:URI="all.mp4",BYTERANGE="12@0"\n#EXTINF:4,\n#EXT-X-BYTERANGE:12@12\nall.mp4\n#EXTINF:4,\n#EXT-X-BYTERANGE:12\nall.mp4'
)
it('validates explicit and implicit clear ranges and never exposes the origin to hls.js', async () => {
  const playlist = audioList(byteList, base, 8)
  expect(playlist.parts.map((p) => p.range)).toEqual([
    { start: 0, end: 11 },
    { start: 12, end: 23 },
    { start: 24, end: 35 }
  ])
  const requests: string[] = []
  const input = '0000ftypmoov0000moofmdat0000moofmdat'
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const range = new Headers(init.headers).get('range')!
    requests.push(range)
    const [a, b] = range.slice(6).split('-').map(Number)
    return new Response(input.slice(a, b + 1), {
      status: 206,
      headers: { 'content-range': 'bytes ' + a + '-' + b + '/36' }
    })
  })
  expect(await (await audioFile(playlist, null, signal, true)).text()).toBe(input)
  expect(requests).toEqual(['bytes=0-11', 'bytes=12-23', 'bytes=24-35'])
  for (const data of [
    byteList.replace('12@0', '12'),
    byteList.replace('12@12', '12'),
    byteList.replace('12@12', '16777217@0'),
    byteList.replace('12@12', '12@9007199254740991'),
    byteList.replace('12@12', '0@12'),
    byteList.replace('12@12', '12@12\n#EXT-X-BYTERANGE:12@12'),
    byteList.replace('12\nall.mp4', '12\nother.mp4'),
    byteList.replace('# Created with Bento4', '#EXT-X-UNKNOWN'),
    byteList.replace('# Created with Bento4', '#EXT-X-KEY:METHOD=SAMPLE-AES,URI="never"')
  ])
    expect(() => audioList(data, base, 8)).toThrow(NotAvailable)
})
it('rejects ignored, truncated, shifted or encrypted responses to range requests', async () => {
  const playlist = audioList(byteList, base, 8)
  for (const [status, range, text] of [
    [200, '', '0000ftypmoov'],
    [206, 'bytes 1-12/36', '0000ftypmoov'],
    [206, 'bytes 0-11/10', '0000ftypmoov'],
    [206, 'bytes 0-11/36', '0000ftypmoo']
  ] as const) {
    vi.stubGlobal('fetch', async () => new Response(text, { status, headers: { 'Content-Range': range } }))
    await expect(audioFile(playlist, null, signal, true)).rejects.toThrow('incomplete')
  }
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response('0000ftypmoovpssh', { status: 206, headers: { 'Content-Range': 'bytes 0-15/36' } })
  )
  await expect(
    audioFile(audioList(byteList.replace('12@0', '16@0'), base, 8), null, signal, true)
  ).rejects.toMatchObject({ detail: 'protected' })
})

it('stops on a split protection directive before the oversized tail and never requests any key', async () => {
  const cancel = vi.fn()
  let chunks = 0
  const fetcher = vi.fn(async (url: string) => {
    if (url.includes('getsound')) return metadata({ need_pay: 'false' })
    expect(url).toBe(base)
    return new Response(
      new ReadableStream(
        {
          pull(controller) {
            chunks++
            if (chunks === 1) controller.enqueue(new TextEncoder().encode('#EXTM3U\n#EXT-X-KE'))
            else if (chunks === 2)
              controller.enqueue(new TextEncoder().encode('Y:METHOD=SAMPLE-AES,URI="never"\n'))
            else controller.enqueue(new Uint8Array(1024 * 1024 + 1))
          },
          cancel
        },
        { highWaterMark: 0 }
      )
    )
  })
  vi.stubGlobal('fetch', fetcher)
  await expect(meAudio(track(), 128000, 'play', signal)).rejects.toMatchObject({ detail: 'protected' })
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(chunks).toBe(2)
  expect(cancel).toHaveBeenCalledOnce()
  vi.stubGlobal('fetch', async (url: string) =>
    url.includes('getsound') ? metadata() : new Response('z'.repeat(1024 * 1024 + 1))
  )
  await expect(meAudio(track(), 320000, 'play', signal)).rejects.toThrow('size')
})
