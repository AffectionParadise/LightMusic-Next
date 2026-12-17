import { afterEach, expect, it, vi } from 'vitest'
import { parseLyric } from '../../src/core/lyrics'
import { decodeLyrics } from '../../src/services/lyrics/localLyrics'
import { resolveLyrics } from '../../src/services/lyrics/songLyrics'
import { requireSource } from '../../src/services/sources/registry'
import { lyricSources } from '../../src/shared/sources'
import type { Local } from '../../src/shared/model'

const track: Local = {
  id: 'ME-local-key',
  source: 'ME',
  format: 'ME',
  title: '节目',
  artist: '主播',
  duration: 0,
  album: '',
  remote: { id: '12345678901234567890' }
}
const signal = new AbortController().signal
const lyrics = requireSource('ME').lyrics!
function serve(xml: string) {
  const fetch = vi.fn(
    async () => new Response(xml, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } })
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}
afterEach(() => vi.unstubAllGlobals())

it('matches the Java ME time format and uses the remote sound id for playback and saved LRC', async () => {
  const fetch = serve(
    '<?xml version="1.0"?><i>' +
      '<d p="61.1250,1,25"> 晚 &amp; 早 </d><d p="0,1">开场</d>' +
      '<d p="1.5,4">  好 \n  听 </d><d p="1.50">同一时刻</d>' +
      '<d p="6003.0004,3"><![CDATA[末尾]]></d></i>'
  )
  expect(lyricSources).toContain('ME')
  const data = await lyrics(track, signal)
  expect(fetch).toHaveBeenCalledWith(
    'https://www.missevan.com/sound/getdm?soundid=12345678901234567890',
    expect.objectContaining({ signal })
  )
  const expected =
    '[01:01.125]晚 & 早\n[00:00.00]开场\n[00:01.50]好 听\n[00:01.50]同一时刻\n[100:03.0004]末尾\n'
  expect(data?.native.format).toBe('lrc')
  expect(data?.native.bytes.toString()).toBe(expected)
  expect(data?.sourceText).toBe(expected)
  expect(data?.tracks).toEqual({})
  expect(data?.translation).toBeUndefined()
  expect(data?.roman).toBeUndefined()
  const online = await resolveLyrics(track, false, signal, { lyrics, search: vi.fn() })
  const local = await decodeLyrics(data!.native.bytes, 'lrc')
  expect(online?.lyric).toBe(local.lyric)
  expect(parseLyric(local.lyric).map(({ time, text }) => [time, text])).toEqual([
    [0, '开场'],
    [1.5, '好 听'],
    [1.5, '同一时刻'],
    [61.125, '晚 & 早'],
    [6003.0004, '末尾']
  ])
})

it('takes only the first 300 comments before time sorting, even if some are malformed', async () => {
  const rows = Array.from({ length: 302 }, (_, i) => '<d p="' + (301 - i) + ',1">row' + i + '</d>')
  rows[1] = '<d p="oops">bad</d>'
  serve('<i>' + rows.join('') + '</i>')
  const data = await lyrics(track, signal)
  expect(data?.lyric.split('\n')).toHaveLength(299)
  expect(data?.lyric).toContain('[05:01.00]row0')
  expect(data?.lyric).toContain('[00:02.00]row299')
  expect(data?.lyric).not.toContain('row300')
})

it('skips empty or invalid entries and never downloads a web page as lyrics', async () => {
  for (const raw of [
    '<i/>',
    '<i><d>缺时间</d><d p=",1">空时间</d><d p="1"> </d><d p="NaN">无效</d></i>',
    '{"success":false}',
    '<html><body><d p="1">请登录</d></body></html>'
  ]) {
    serve(raw)
    expect(await lyrics(track, signal)).toBeUndefined()
  }
})

it('keeps existing lyric text and translation without requesting comments', async () => {
  const fetch = serve('<i/>')
  const original = { ...track, lyric: '[00:01.00]风', translation: '[00:01.00]Wind' }
  const result = await lyrics(original, signal)
  expect(result?.lyric).toBe(original.lyric)
  expect(result?.translation).toBe(original.translation)
  expect(fetch).not.toHaveBeenCalled()
})

it('does not request an invalid sound ID, a video or an aborted session', async () => {
  const fetch = serve('<i/>')
  for (const id of [undefined, 0, '1&other=2', '../1', '1234567890123456789012345'])
    expect(await lyrics({ ...track, remote: { id } }, signal)).toBeUndefined()
  expect(await lyrics({ ...track, video: true }, signal)).toBeUndefined()
  await expect(lyrics(track, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetch).not.toHaveBeenCalled()
})
