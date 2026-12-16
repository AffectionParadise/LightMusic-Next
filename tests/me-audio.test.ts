import { afterEach, expect, it, vi } from 'vitest'
import { audioList, audioFile, meHls, meAudio, releaseAudioLists } from '../src/services/meAudio'
import { NotAvailable } from '../src/services/mediaSources'
import type { Local } from '../src/shared/model'
import { missedPages, restoredPage } from '../src/core/appendPage'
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
  await expect(
    meAudio({ ...t, remote: { id: '25', download: 0 } }, 320000, 'download', signal)
  ).rejects.toThrow(NotAvailable)
  expect(request).not.toHaveBeenCalled()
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
  expect(request).toHaveBeenCalledTimes(6)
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
  const first = restoredPage(pending, 'ME', 1)
  expect(first.ME).toEqual([3])
  expect(restoredPage(first, 'ME', 3)).toEqual({ KG: [1] })
})
