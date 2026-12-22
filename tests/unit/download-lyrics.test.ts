import { describe, expect, it } from 'vitest'
import { supplementLyrics } from '../../src/main/downloads/supplementLyrics'
import { sourceLyrics } from '../../src/services/lyrics/sourceLyrics'
import { parseLyric } from '../../src/core/lyrics'

describe('matched recording companion tracks', () => {
  it('keeps original timing, translation and raw bytes when adding a missing reading', async () => {
    const original = await sourceLyrics(
      '[1000,300](1000,300,0)風\n[5000,400](5000,400,0)空',
      'yrc',
      '[00:01]Wind\n[00:05]Sky'
    )
    const other = await sourceLyrics(
      '[00:01.40]風！\n[00:03]花\n[00:05.30]空',
      'lrc',
      '[00:01.40]风\n[00:03]花\n[00:05.30]天',
      '[00:01.40]kaze\n[00:03]hana\n[00:05.30]sora'
    )
    const result = supplementLyrics(original, other)
    expect(result.native).toBe(original.native)
    expect(result.tracks.trans).toBe(original.tracks.trans)
    expect(result.tracks.roma?.bytes.toString()).toBe('[00:01.000]kaze\n[00:05.000]sora')
    expect(original.tracks.roma).toBeUndefined()
  })
  it('fills only matching lines, using the original clock without a double offset', async () => {
    const original = await sourceLyrics('[offset:400]\n[00:02]Hello\n[00:04]Goodbye\n[00:06]Sky')
    const other = await sourceLyrics(
      '[00:02]Hello\n[00:04]Welcome\n[00:18]Sky',
      'lrc',
      '[00:02]你好\n[00:04]欢迎\n[00:18]天空'
    )
    const result = supplementLyrics(original, other)
    const text = result.tracks.trans?.bytes.toString()
    expect(text).toBe('[offset:0]\n[00:01.600]你好')
    expect(parseLyric(original.lyric, text).map(l => l.sub)).toEqual(['你好', undefined, undefined])
  })
  it('will not guess a clock for plain text or a different version', async () => {
    const original = await sourceLyrics('First\nLast')
    const other = await sourceLyrics('[00:01]First\n[00:02]Last', 'lrc', '[00:01]开头\n[00:02]结尾')
    expect(supplementLyrics(original, other).tracks).toEqual({})
  })
})
