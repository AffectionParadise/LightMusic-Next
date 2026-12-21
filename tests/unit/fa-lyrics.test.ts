import { afterEach, expect, it, vi } from 'vitest'
import { parseLyric } from '../../src/core/lyrics'
import { decodeLyrics } from '../../src/services/lyrics/localLyrics'
import { resolveLyrics } from '../../src/services/lyrics/songLyrics'
import { remoteTrack } from '../../src/services/media/remote'
import { lyrics } from '../../src/services/online'
import { requireSource } from '../../src/services/sources/registry'
import { lyricSources } from '../../src/shared/sources'

const signal = new AbortController().signal
const [track] = remoteTrack('FA', '72', '示例', '歌手')
const endpoint = 'https://www.chatcyf.com/wp-admin/admin-ajax.php?action=hermit&scope=remote_lyric&id=72'
const lrc = '[ti:示例]\n[ar:歌手]\n[offset:0]\n[00:03.50]第一行\n[01:02.125]第二行\n'

afterEach(() => vi.unstubAllGlobals())

it('resolves the radio song id directly and keeps the same LRC timeline for playback and downloads', async () => {
  const request = vi.fn(
    async () => new Response(lrc, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } })
  )
  vi.stubGlobal('fetch', request)
  expect(lyricSources).toContain('FA')
  const data = await lyrics(track, signal)
  expect(request).toHaveBeenCalledExactlyOnceWith(endpoint, expect.objectContaining({ redirect: 'error' }))
  expect(data?.native.format).toBe('lrc')
  expect(data?.native.bytes.toString()).toBe(lrc)
  const saved = await decodeLyrics(data!.native.bytes, 'lrc')
  const online = await resolveLyrics(track, false, signal, { lyrics, search: vi.fn() })
  expect(online?.lyric).toBe(saved.lyric)
  expect(parseLyric(saved.lyric)).toMatchObject([
    { time: 0, endTime: 3.5, kind: 'instrumental' },
    { time: 3.5, text: '第一行' },
    { time: 62.125, text: '第二行' }
  ])
})

it('does not treat video post ids, URL hashes or invalid ids as Hermit song ids', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const adapter = requireSource('FA')
  for (const id of ['', '0', '-1', '72&scope=other', '1'.repeat(64), 'a'.repeat(64)]) {
    expect(await lyrics({ ...track, remote: { id } }, signal)).toBeUndefined()
  }
  expect(await adapter.lyrics!({ ...track, video: true }, signal)).toBeUndefined()
  expect(request).not.toHaveBeenCalled()
})

it('preserves a multiline transcript without inventing timestamps', async () => {
  const plain = '甲：\n这是第一句\n乙：\n这是第二句'
  vi.stubGlobal('fetch', async () => new Response(plain))
  const data = await lyrics(track, signal)
  expect(data?.native.format).toBe('txt')
  expect(data?.native.bytes.toString()).toBe(plain)
  expect(parseLyric(data!.lyric).map((line) => line.time)).toEqual([-1, -1, -1, -1])
})

it('rejects empty and error responses without replacing embedded lyrics', async () => {
  for (const raw of [
    '',
    '0',
    '-1',
    'Invalid song id',
    '[ti:示例]',
    '<html>\n[00:01]请登录\n</html>',
    '{"error":"[00:00]"}',
    '["[00:01]error"]',
    '[00:00]暂无歌词',
    '[01:61]无效时间',
    '[00:01]\uFFFD'
  ]) {
    vi.stubGlobal('fetch', async () => new Response(raw))
    expect(await lyrics(track, signal)).toBeUndefined()
  }
  const fallback = await resolveLyrics({ ...track, lyric: lrc }, false, signal, { lyrics, search: vi.fn() })
  expect(fallback?.sourceText).toBe(lrc)
})

it('does not accept a failed HTTP response or an oversized payload as LRC', async () => {
  vi.stubGlobal('fetch', async () => new Response(lrc, { status: 403 }))
  await expect(lyrics(track, signal)).rejects.toThrow('HTTP 403')
  vi.stubGlobal('fetch', async () => new Response(lrc + 'x'.repeat(1000000)))
  await expect(lyrics(track, signal)).rejects.toThrow('size')
})

it('honors cancellation even if the response arrives late', async () => {
  const controller = new AbortController()
  vi.stubGlobal('fetch', async () => {
    controller.abort()
    return new Response(lrc)
  })
  await expect(lyrics(track, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
})
