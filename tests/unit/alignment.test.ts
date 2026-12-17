import { it, expect } from 'vitest'
import { parseLyric, timeline } from '../../src/core/lyrics'
import { netEaseLyric } from '../../src/core/neteaseLyrics'
it('uses Java LyricDataChecks offset, blank end tag, multiple timestamps and one-to-one alignment', () => {
  const lines = parseLyric(
    '[offset:125]\n[00:01.251]test\n[00:02.005]\n[00:03.100][00:06.101]again',
    '[00:01.255]<0,50>甲\n[00:06.110]乙'
  )
  expect(lines).toHaveLength(3)
  expect(lines[0].time).toBeCloseTo(1.126)
  expect(lines[0].endTime).toBeCloseTo(1.88)
  expect(lines.map((l) => l.sub)).toEqual(['甲', undefined, '乙'])
  expect(timeline(lines, 9).lines[0].endTime).toBeCloseTo(1.88)
})
it('corrects copied timestamps only with evidence of a one-line delay', () => {
  const lines = parseLyric(
    '[00:05]hello there\n[00:08]sample phrase\n[00:11]last',
    '[00:05]\n[00:08]你好\n[00:11]这是 sample phrase'
  )
  expect(lines.map((l) => l.sub)).toEqual([undefined, '你好', '这是 sample phrase', undefined])
  const missing = parseLyric(
    '[00:01]first\n[00:03]second\n[00:05]third',
    '[00:01]\n[00:03]第二句\n[00:05]第三句'
  )
  expect(missing.map((l) => l.sub)).toEqual([undefined, '第二句', '第三句'])
})
it('matches repeated phrases, rejects conflicting pairs and tolerates missing plain lines', () => {
  const a = parseLyric(
    '[00:01]a\n[00:04]b\n[00:07]a\n[00:10]c\n[00:13]b\n[00:16]d',
    '[00:01]\n[00:04]甲\n[00:07]乙\n[00:10]甲\n[00:13]丙\n[00:16]乙'
  )
  expect(a.map((l) => l.sub)).toEqual(['甲', '乙', '甲', '丙', '乙', undefined])
  const b = parseLyric(
    '[00:01]start\n[00:03]red moon\n[00:05]dark sky',
    '[00:01]\n[00:03]red moon\n[00:05]red moon'
  )
  expect(b[0].sub).toBeUndefined()
  expect(parseLyric('one\ntwo', '一\n二')[1].sub).toBe('二')
  expect(parseLyric('one\ntwo', '一')[0].sub).toBeUndefined()
  expect(parseLyric('one\ntwo\nthree', '一\n\n三')[2].sub).toBe('三')
})
it('matches nearby translations monotonically and never duplicates a subtitle', () => {
  const lines = parseLyric(
    '[00:01]a\n[00:02]b\n[00:08]c',
    '[00:01.750]近\n[00:10.501]远',
    '[00:02.05]romaji'
  )
  expect(lines.map((l) => l.sub)).toEqual([undefined, '近', undefined])
  expect(timeline(lines, 11, false).lines[1].translation).toBe('romaji')
  expect(timeline(lines, 11).lines[1].translation).toBe('romaji\n近')
})
it('converts YRC word times and metadata, leaves normal LRC unchanged', () => {
  const timedText = netEaseLyric(
    '{"t":10,"c":[{"tx":"作曲"},{"tx":"者"}]}\n[61234,700](61234,200,0)甲(61434,500,0)乙'
  )
  expect(timedText).toBe('[00:00.010]作曲者\n[01:01.234]<0,200>甲<200,500>乙')
  expect(parseLyric(timedText)[1].words[1].endTime).toBeCloseTo(61.934)
  expect(netEaseLyric('[00:01]原文')).toBe('[00:01]原文')
})
