import { expect, it } from 'vitest'
import { parseLyric } from '../../src/core/lyrics'
import { decodeLyrics } from '../../src/services/lyrics/localLyrics'

async function read(input: unknown, format = 'json') {
  const data = await decodeLyrics(Buffer.from(typeof input === 'string' ? input : JSON.stringify(input)), format)
  return parseLyric(data.lyric, data.translation, data.roman, data.voices, data.kana).filter(l => !l.kind)
}

it('OpenLyrics 的空行组保留位置，反复时不会让后一行译文消失或前移', async () => {
  const rows = await read(
    '<song xml:lang="ja"><properties><verseOrder>a a</verseOrder></properties><lyrics>' +
      '<verse name="a"><lines>空</lines><lines>山</lines></verse>' +
      '<verse name="a" lang="zh"><lines/><lines>高山</lines></verse></lyrics></song>',
    'xml'
  )
  expect(rows.map(l => [l.text, l.sub])).toEqual([
    ['空', undefined], ['山', '高山'], ['空', undefined], ['山', '高山']
  ])
})

it('分词长度合计相符但分界落在代理对中间时保留整行，不拆坏字符', async () => {
  const line = (a: number, b: number) => ({
    syncType: 'SYLLABLE_SYNCED',
    lines: [{
      words: '𠮷野', startTimeMs: '1000', endTimeMs: '3000',
      syllables: [{ numChars: a, startTimeMs: '1000' }, { numChars: b, startTimeMs: '2000' }]
    }],
    alternatives: [{ language: 'zh', lines: ['原文'] }]
  })
  expect((await read(line(2, 1)))[0].words.map(w => w.text)).toEqual(['𠮷', '野'])
  expect((await read(line(1, 2)))[0]).toMatchObject({ text: '𠮷野', sub: '原文', words: [] })
})

it('FIA 语言优先级与其他导入器一致，空白候选不遮蔽完整副轨', async () => {
  const voice = {
    startTime: 1, endTime: 3, words: [],
    alternateTexts: [
      { role: 'translation', language: 'en', text: 'Sky' },
      { role: 'translation', language: 'zho-Hans', text: '天空' },
      { role: 'romanization', language: 'ja-Hira', text: '  ' },
      { role: 'romanization', language: 'ja-Hira', text: 'そら' }
    ]
  }
  const [row] = await read({
    format: 'folia-lyricdata', version: 1,
    lyrics: { lines: [{ ...voice, fullText: '空', backgroundVocals: [{ ...voice, text: '空' }] }] }
  }, 'fia')
  for (const part of [row, row.backing![0]]) {
    expect(part.sub).toBe('天空')
    expect(part.kana).toBe('そら')
  }
})

it('TTML 语言标记大小写变化时不让残缺的逐字翻译取代完整译文', async () => {
  const [line] = await read(
    '<tt><body><p begin="1s" end="4s"><span begin="1s" end="2s">山' +
      '<span ttm:role="x-translation" xml:lang="zh-hans">大山</span></span>' +
      '<span begin="2s" end="4s">川</span>' +
      '<span ttm:role="x-translation" xml:lang="zh-Hans">大山河川</span></p></body></tt>',
    'ttml'
  )
  expect(line.sub).toBe('大山河川')
  expect(line.subWords).toBeUndefined()
})
