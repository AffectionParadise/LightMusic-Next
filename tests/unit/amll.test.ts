import { expect, it } from 'vitest'
import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sourceLyrics } from '../../src/services/lyrics/sourceLyrics'
import { sidecar } from '../../src/services/lyrics/localLyrics'
import { StageInput } from '../../src/main/integrations/stage'
import { parseLyric } from '../../src/core/lyrics'

const rows = [
  {
    startTime: 1500,
    endTime: 3000,
    words: [
      { startTime: 1500, endTime: 1800, word: '月', romanWord: 'getsu', ruby: [{ word: 'げつ' }] },
      { startTime: 1800, endTime: 3000, word: '光', romanWord: 'kou' }
    ],
    translatedLyric: 'Moonlight',
    isDuet: true
  },
  { isBG: true, words: [{ startTime: 1200, endTime: 1900, word: 'Ah' }], romanLyric: 'ah' },
  { startTime: 2000, endTime: 3400, words: [{ word: 'Hello', startTime: 2000, endTime: 3400 }] }
]
it.each(
  [rows, { lines: rows }, { lyricLines: rows }, { data: { lines: rows } }].map((data) =>
    JSON.stringify(data)
  )
)('maps AMLL without losing the lead on an early backing entrance', async (raw) => {
  const data = await sourceLyrics(raw)
  expect(data.native.format).toBe('json')
  const lines = parseLyric(data.lyric, data.translation, data.roman, data.voices)
  expect(lines).toHaveLength(2)
  expect(lines[0]).toMatchObject({
    time: 1.5,
    endTime: 3,
    text: '月光',
    side: 'end',
    sub: 'Moonlight',
    roman: 'getsu kou',
    words: [
      { text: '月', endTime: 1.8 },
      { text: '光', startTime: 1.8 }
    ],
    romanWords: [{ startTime: 1.5 }, { endTime: 3 }],
    furigana: [{ start: 0, end: 1, reading: 'げつ' }],
    backing: [{ time: 1.2, endTime: 1.9, text: 'Ah', roman: 'ah', side: 'start' }]
  })
  expect(lines[1].time).toBe(2)
})
it('preserves AMLL timing on the external lyric clock and rejects damaged replacements', async () => {
  const input = new StageInput()
  for (const formatHint of [undefined, 'AMLL']) {
    await input.receive('/stage/lyrics', {
      title: 'Moonlight',
      lyricSource: { formatHint, textContent: JSON.stringify(rows) },
      positionMs: 1650,
      paused: true
    })
    expect(input.position).toBe(1.65)
    expect(input.song?.lines[0]).toMatchObject({ sub: 'Moonlight', backing: [{ time: 1.2 }] })
  }
  const before = input.song
  await expect(input.receive('/stage/lyrics', { lyricsText: '{}', lyricsFormat: 'amll' })).rejects.toThrow()
  expect(input.song).toBe(before)
})
it('reads AMLL XML with translations, romanization and independent vocal spans', async () => {
  const xml =
    '<tt xmlns:amll="http://www.example.com/ns/amll" xmlns:ttm="http://www.w3.org/ns/ttml#metadata"><body><div><p begin="00:01.100" end="00:03.100"><span begin="00:01.100" end="00:01.400">雨</span><span ttm:role="x-bg"><span begin="00:01.600" end="00:02.000">啊</span></span><span ttm:role="x-translation">Rain</span><span ttm:role="x-roman">yu</span></p></div></body></tt>'
  const data = await sourceLyrics(xml, 'amll')
  expect(data.voices?.[0]).toMatchObject({
    text: '雨',
    sub: 'Rain',
    roman: 'yu',
    backing: [{ text: '啊', time: 1.6 }]
  })
  expect(data.native.bytes.toString()).toBe(xml)
})
it('reads quick export annotations and keeps the backing singer on the right', async () => {
  const data = await sourceLyrics(
    '[Lyricify Quick Export]\n[version:1.0]\n\n[lyrics: format@Lyricify Syllable]\n[4]河(1000,500)岸(1500,500)\n[8]啊(1400,800)\n\n[translation: format@LRC]\n[00:01.000]Riverbank\n\n[pronunciation: format@LRC, language@romaji]\n[00:01.000]he an'
  )
  expect(data.voices?.[0]).toMatchObject({
    text: '河岸',
    sub: 'Riverbank',
    roman: 'he an',
    backing: [{ text: '啊', time: 1.4, side: 'end' }]
  })
})
it('reads square word timing in LRC without breaking repeated timestamps', async () => {
  const a = await sourceLyrics('[00:01.00]蓝[00:01.50]天[00:02.00]', 'lrc')
  expect(a.voices?.[0].words).toEqual([
    { text: '蓝', startTime: 1, endTime: 1.5 },
    { text: '天', startTime: 1.5, endTime: 2 }
  ])
  const spaced = await sourceLyrics('[00:01.00]Blue [00:01.50]sky')
  expect(spaced.voices?.[0].words.map((w) => w.text)).toEqual(['Blue ', 'sky'])
  const b = await sourceLyrics('[00:01.00][00:05.00]蓝天')
  expect(b.format).toBe('lrc')
  expect(parseLyric(b.lyric).map((l) => l.time)).toEqual([1, 5])
})
it('does not let malformed or empty files shadow real lyrics', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'light-amll-'))
  try {
    const song = join(dir, 'demo')
    await writeFile(song + '.amll', '{broken')
    await writeFile(song + '.lqe', 'No lyrics')
    await writeFile(song + '.amll.json', JSON.stringify([{ words: [], startTime: 0 }]))
    await writeFile(song + '.lrc', '[00:01]Fallback')
    expect((await sidecar(song + '.flac'))?.format).toBe('lrc')
    await writeFile(song + '.amll.json', JSON.stringify(rows))
    expect((await sidecar(song + '.flac'))?.voices?.[0].text).toBe('月光')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
