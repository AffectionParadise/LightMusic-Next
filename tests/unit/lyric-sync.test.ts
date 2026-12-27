import { expect, it } from 'vitest'
import { canPlaceLyric, lyricGaps, placeLyric, readLyricClock } from '../../src/core/lyricSync'
import { parseLyric, type Line } from '../../src/core/lyrics'
import { commandSchema } from '../../src/main/commands'
import { foliaContent } from '../../src/shared/folia'

it('numbers visible rows in reading order with real anchors on either side of consecutive gaps', () => {
  const lines = parseLyric('[ti:样本]\n[Verse 2]\n[00:06]甲\n甲\n甲\n[副歌]\n[00:10]乙\n[custom:末尾]')
  const { timed, gaps } = lyricGaps(lines)
  expect(lines[0].kind).toBe('instrumental')
  expect(timed).toBe(2)
  expect(gaps.map((g) => [g.number, g.kind, g.previous?.time, g.next?.time])).toEqual([
    [1, 'section', undefined, 6],
    [3, 'text', 6, 10],
    [4, 'text', 6, 10],
    [5, 'section', 6, 10],
    [7, 'tag', 10, undefined]
  ])
  expect(foliaContent(lines)).toBe('mixed')
  const single = [{ time: 1, text: '乙', words: [], before: [' '], after: [''] }]
  expect(foliaContent(single)).toBe('timed')
  expect(lyricGaps(single).gaps).toEqual([])
  expect(placeLyric(single, 0, 5000, 10, 0)).toBeUndefined()
})

it('moves just the chosen duplicate, preserving word clocks, translations and other voices', () => {
  const lyrics = parseLyric('[00:06]<0,200>甲\n甲\n甲\n备注\n[00:10]乙', '[00:06]A')
  lyrics[1].backing = [{ time: 6.4, words: [], text: '伴唱', side: 'end' }]
  const original = structuredClone(lyrics)
  const next = placeLyric(lyrics, 1, 7300, 12, 0)!
  expect(lyrics).toEqual(original)
  expect(next[1]).toEqual({ ...lyrics[1], after: ['甲'] })
  expect(next[2]).toEqual({ time: 7.3, words: [], text: '甲', after: ['备注'] })
  expect(next[3]).toEqual(lyrics[2])
  expect(lyricGaps(next).gaps.map((g) => g.number)).toEqual([2, 4])
  expect(lyricGaps(next).gaps[1].previous).toBe(next[2])
})

it('updates the prelude and header when inserting at the beginning and handles the tail and last correction', () => {
  const lyrics = parseLyric('引子\n中间\n旁白\n[00:10]正文\n尾声')
  const meta: Line['documentMeta'] = { song: { title: '测试' }, source: 'local' }
  lyrics[1].documentMeta = meta
  const next = placeLyric(lyrics, 1, 5000, 20, 0)!
  expect(next[0]).toMatchObject({ kind: 'instrumental', endTime: 5 })
  expect(next[1]).toMatchObject({ before: ['引子'], text: '中间', after: ['旁白'], documentMeta: meta })
  expect(next[2].documentMeta).toBeUndefined()
  expect(lyrics[1].documentMeta).toEqual(meta)
  const start = placeLyric(next, 0, 0, 20, 0)!
  const end = placeLyric(start, 1, 19000, 20, 0)!
  const finished = placeLyric(end, 0, 8000, 20, 0)!
  expect(finished.map((l) => l.time)).toEqual([0, 5, 8, 10, 19])
  expect(foliaContent(finished)).toBe('timed')
})

it('checks the playable interval including the user offset and refuses conflicting anchors', () => {
  const lyrics = parseLyric('开头\n[00:04]甲\n中间\n[00:06]乙\n尾声')
  const [first, middle, last] = lyricGaps(lyrics).gaps
  expect(canPlaceLyric(first, 999, 10, 1)).toBe(false)
  expect(canPlaceLyric(first, 1000, 10, 1)).toBe(true)
  expect(canPlaceLyric(last, 7999, 10, -2)).toBe(true)
  expect(canPlaceLyric(last, 8000, 10, -2)).toBe(false)
  for (const ms of [-1, 4000, 5000.1, 6000, NaN, Infinity])
    expect(canPlaceLyric(middle, ms, 10, 0)).toBe(false)
  const simultaneous = parseLyric('[00:04]甲\n中间\n[00:04]乙')
  expect(placeLyric(simultaneous, 0, 4000, 0, 0)).toBeUndefined()
  expect(placeLyric(lyrics, 3, 5000, 10, 0)).toBeUndefined()
})

it('accepts explicit millisecond tags, rejecting malformed clocks and untrusted correction messages', () => {
  expect(readLyricClock('[01:02.3]')).toBe(62300)
  expect(readLyricClock(' 02:03,04 ')).toBe(123040)
  expect(readLyricClock('00:00')).toBe(0)
  for (const bad of ['[00:01', '00:02]', '1:2', '01:60', '-1:05', '12', '00:01.1234', '[Verse]', ''])
    expect(readLyricClock(bad)).toBeUndefined()
  const command = { type: 'placeLyric', session: 2, revision: 5, index: 1, ms: 1500 }
  expect(commandSchema.safeParse(command).success).toBe(true)
  for (const patch of [
    { text: 'injected' },
    { index: -1 },
    { index: 50000 },
    { ms: 0.5 },
    { revision: 0 },
    { session: -1 }
  ])
    expect(commandSchema.safeParse({ ...command, ...patch }).success).toBe(false)
})
