import { deflateSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import {
  currentLine,
  introCountdown,
  lineEnd,
  lyricWords,
  parseLyric,
  timeline,
  wordProgress
} from '../../src/core/lyrics'
import { readBehavior } from '../../src/core/behavior'
import { empty } from '../../src/shared/model'
import { kugouLyrics, kuwoLyrics, miguLyrics, normalizeTimed, qqLyrics } from '../../src/services/lyrics/lyricFormats'
import { lyrics } from '../../src/services/online'
import { remoteTrack } from '../../src/services/media/remote'

it('keeps a prefix, repeated lines and whole graphemes around timing tags', () => {
  const lines = parseLyric('[00:01][00:02]前<200,300>缀<500,0>，<500,500>尾')
  expect(lines[0].words).toEqual([
    { text: '前', startTime: 1, endTime: 1.2 },
    { text: '缀', startTime: 1.2, endTime: 1.5 },
    { text: '，', startTime: 1.5, endTime: 1.5 },
    { text: '尾', startTime: 1.5, endTime: 2 }
  ])
  expect(lines[1].words[1].endTime).toBe(2.5)
  const split = parseLyric('[00:00]e<100,200>\u0301👩<300,200>‍🎤星')[0]
  expect(split.words.map((w) => w.text)).toEqual(['é', '👩‍🎤', '星'])
  expect(split.words.map((w) => w.text).join('')).toBe(split.text)
})

it('clamps reversed starts, ignores invalid tags and sweeps overlapping words only once', () => {
  const line = parseLyric('[00:01]<-200,700>甲<250,500>乙<100,-30>。<9999999999999999999,1>')[0]
  expect(line.words.map((w) => w.startTime)).toEqual([0.8, 1.25, 1.25])
  expect(wordProgress(line.words, 0, 1.25)).toBe(1)
  expect(wordProgress(line.words, 2, 1.24)).toBe(0)
  expect(wordProgress(line.words, 2, 1.25)).toBe(1)
  expect(lyricWords(line, 5, () => 10)).toBe(line.words)
  const lines = parseLyric('[offset:1200]\n[00:01]<0,400>甲\n[00:02]乙')
  expect(currentLine(lines, 0)).toBe(0)
  expect(wordProgress(lines[0].words, 0, 0)).toBeCloseTo(0.5)
})

it('measures simulated lyrics by glyph width, respecting stops, the next line and the final offset', () => {
  const lines = parseLyric('[00:01]Wi\n[00:05]\n[00:07]一\n[00:09]二')
  expect(lineEnd(lines, 0, 11, 0.5)).toBe(5)
  expect(lineEnd(lines, 1, 11, 0.5)).toBe(9)
  expect(lineEnd(lines, 2, 11, 0.5)).toBe(11.5)
  const words = lyricWords(lines[0], 5, (c) => (c === 'W' ? 30 : 10))
  expect(words.map((w) => w.endTime)).toEqual([4, 5])
  expect(wordProgress(words, 1, 4.5)).toBe(0.5)
})

it('counts down only in the last three seconds before the first sung line', () => {
  const lines = parseLyric('[00:06]一')
  expect([0, 3, 4, 5, 6].map((t) => introCountdown(lines, t))).toEqual([
    undefined,
    '• • •',
    '• •',
    '•',
    undefined
  ])
  expect(introCountdown(parseLyric('[00:01]二'), 0)).toBe('•')
  expect(introCountdown(parseLyric('无时间轴'), 0)).toBeUndefined()
})

it('imports the Java secondary track and download preference without changing the main script', () => {
  const p = empty().prefs
  for (const lyricType of [2, 0, 1]) {
    readBehavior({ lyricType, verbatimTimeline: false }, p)
    expect(p).toMatchObject({
      translation: lyricType === 0,
      romaji: lyricType === 1,
      traditionalLyric: lyricType === 2
    })
    expect(p.lyricLrcCopy).toBe(true)
    expect(p.script).toBe('original')
  }
})

it('exports natural word boundaries and a dedicated romanization track for lyric styles', () => {
  const lines = parseLyric('[00:01]Blue light\n[00:03]', '[00:01]蓝光', '[00:01]<0,400>roman')
  const view = timeline(lines, 10, false, true)
  expect(view.lines[0]).toMatchObject({ endTime: 3, romanization: 'roman', translation: undefined })
  expect(view.lines[0].words.map((w) => w.text)).toEqual(['Blue', ' ', 'light'])
  expect(view.lines[0].words.at(-1)?.endTime).toBe(3)
})

const timedText = '[00:01.000]<0,250>星<250,350>光'
const raw = '[1000,600]星(1000,250)光(1250,350)'
const lrc = '[00:01.000]星光'
it('keeps independent word clocks for aligned secondary tracks', () => {
  const [line] = parseLyric(lrc, '[00:01]<0,300>Light', '[00:01]<10,250>xing <260,300>guang')
  expect(line.subWords?.[0]).toMatchObject({ text: 'Light', startTime: 1, endTime: 1.3 })
  expect(line.romanWords?.[1].startTime).toBeCloseTo(1.26)
})

// Short original fixture encoded with the Java QrcDecodeHelper.
const qrc =
  'c90db2e3f6940a43f7471bcb5fa5516ed668524b1f38b70ef9715b28f251d6b1acdf6879a67568aa3ba2b15445fddd94b443eff5a3847fd4382b910e341d804d'
const mrc =
  '2e65ad686e013683239e117f21b24fcb2a869c8bf72f074308d831e0dff18b7141f0bbd579e8f2d14c663c433d3ff4efbbd8e8bf3bcb86f5bb7de2ae802b5635'
const qq = '<root><content><![CDATA[' + qrc + ']]></content><contentts>[00:01]Light</contentts></root>'
it('converts QQ, Migu and Luna timing to the same millisecond offsets', async () => {
  expect(await qqLyrics(qq)).toMatchObject({ lyric: timedText, translation: '[00:01]Light' })
  expect(miguLyrics(mrc)).toBe(timedText)
  expect(miguLyrics(raw)).toBe(timedText)
  expect(normalizeTimed('[1000,600]<0,250,0>星<250,350,0>光')).toBe(timedText)
  await expect(qqLyrics('<content>broken</content>')).rejects.toThrow()
  expect(() => miguLyrics('broken')).toThrow()
})

function encoded(input: string, key: Buffer) {
  const bytes = deflateSync(input)
  return Buffer.from(bytes.map((b, i) => b ^ key[i % key.length]))
}
it('loads KRC word timing with translations and phonetics, including gaps', async () => {
  const lang = Buffer.from(
    JSON.stringify({
      content: [
        { type: 1, lyricContent: [['Light'], [], ['Sea']] },
        { type: 0, lyricContent: [['xing', ' guang'], ['tian'], ['hai']] }
      ]
    })
  ).toString('base64')
  const input =
    '[language:' + lang + ']\r\n[1000,600]<0,250,0>星<250,350,0>光\r\n[2500,500]天\r\n[3200,500]海'
  const file = Buffer.concat([
    Buffer.from('krc1'),
    encoded(input, Buffer.from('404761775e3274475136312dced26e69', 'hex'))
  ])
  const { lyric, translation, roman } = await kugouLyrics(file.toString('base64'))
  expect(lyric.trim().split('\n')[0]).toBe(timedText)
  const result = parseLyric(lyric, translation, roman)
  expect(result.map((l) => l.sub || '')).toEqual(['Light', '', 'Sea'])
  expect(result.map((l) => l.roman)).toEqual(['xing guang', 'tian', 'hai'])
})

it('keeps Kugou header fields out of the reading view without dropping untimed lyrics', async () => {
  const raw = '[qq:]\r\n[total:242000]\r\n[offset:0]\r\n[manualoffset:0]\r\n[1000,600]<0,250,0>星<250,350,0>光'
  const data = await kugouLyrics(Buffer.from(raw).toString('base64'))
  expect(data.sourceText).toBe(raw)
  const lines = parseLyric(data.lyric)
  expect(lines).toHaveLength(1)
  expect(lines[0].before).toBeUndefined()
  expect(lines[0].words).toEqual([
    { text: '星', startTime: 1, endTime: 1.25 },
    { text: '光', startTime: 1.25, endTime: 1.6 }
  ])
  const [mixed] = parseLyric('[QQ:123]\n[Verse]\n[00:01]星光\n[manualOffset:-100]\n尾声')
  expect(mixed).toMatchObject({ time: 1, before: ['[Verse]'], after: ['尾声'] })
})

it('recognizes the track total used as the final KRC end time', () => {
  const raw = '[total:242000]\r\n[234773,1675]<0,1000,0>风\r\n[237459,242000]<0,2535,0>光\r\n'
  const lines = parseLyric(normalizeTimed(raw)).filter((line) => line.kind !== 'instrumental')
  expect(lines).toMatchObject([
    { time: 234.773, endTime: 236.448 },
    { time: 237.459, endTime: 242 }
  ])
  expect(lines[1].words[0].endTime).toBeCloseTo(239.994)
  expect(normalizeTimed('[1000,3000]<0,500,0>风')).toContain('[00:04.000]')
  expect(normalizeTimed('[total:3000]\n[1000,3000]风(1000,500)', true)).toContain('[00:04.000]')
})

it('decodes Kuwo timing and shifts interleaved translations back to their original rows', async () => {
  const data = Buffer.concat([
    Buffer.from('tp=content\r\n\r\n'),
    deflateSync('[00:01]<250,-250>星<600,-100>光\n[00:02]Light\n[00:02]海\n[00:03]Sea')
  ])
  expect(await kuwoLyrics(data)).toMatchObject({
    lyric: '[00:01]<0,250>星<250,350>光\n[00:02]海',
    translation: '[00:01]Light\n[00:02]Sea'
  })
})

afterEach(() => vi.unstubAllGlobals())
it('tries the provider’s timed format first, falling back to line timing when damaged', async () => {
  const song = remoteTrack('KG', '123', '星光', '测试')[0]
  song.remote!.hash = 'a'.repeat(32)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ candidates: [{ id: 1, accesskey: 'key' }] }))
    .mockResolvedValueOnce(Response.json({ content: Buffer.from('krc1bad').toString('base64') }))
    .mockResolvedValueOnce(Response.json({ content: Buffer.from(lrc).toString('base64') }))
  vi.stubGlobal('fetch', fetch)
  expect((await lyrics(song))?.lyric).toBe(lrc)
  expect(fetch.mock.calls.slice(1).map(([url]) => new URL(url).searchParams.get('fmt'))).toEqual([
    'krc',
    'lrc'
  ])
})

it('ignores an empty NetEase word timeline and uses the delivered line format', async () => {
  const song = remoteTrack('NC', '123', '星光', '测试')[0]
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        yrc: { lyric: '[1000,500](1000,500,0)' },
        lrc: { lyric: '[00:01]风' },
        tlyric: { lyric: '[00:01]Wind' }
      })
    )
    .mockResolvedValueOnce(Response.json({ yrc: { lyric: '[00:01]风' } }))
  vi.stubGlobal('fetch', fetch)
  expect(await lyrics(song)).toMatchObject({
    format: 'lrc',
    lyric: '[00:01]风',
    translation: '[00:01]Wind'
  })
  expect(await lyrics(song)).toMatchObject({ format: 'lrc', lyric: '[00:01]风' })
})
it('selects QRC, MRC and Luna from offline provider responses', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code: 0, req: { code: 0, data: { track_info: { id: 123 } } } }))
    .mockResolvedValueOnce(new Response(qq))
    .mockResolvedValueOnce(Response.json({ resource: [{ mrcUrl: 'https://music.migu.cn/test.mrc' }] }))
    .mockResolvedValueOnce(new Response(mrc))
    .mockResolvedValueOnce(Response.json({ lyric: { content: '[1000,600]<0,250,0>星<250,350,0>光' } }))
  vi.stubGlobal('fetch', fetch)
  for (const src of ['QQ', 'MG', 'QS'])
    expect((await lyrics(remoteTrack(src, '123', '星光', '测试')[0]))?.lyric).toBe(timedText)
})
