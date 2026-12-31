import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { parseLyric, currentLine, wordProgress } from '../../src/core/lyrics'
import { sourceFurigana } from '../../src/core/furigana'
import {
  decodeLyrics,
  readLyrics,
  sidecar,
  songFileExtensions
} from '../../src/services/lyrics/localLyrics'
import { isLyricFormat } from '../../src/shared/lyricFiles'
import type { LyricsData } from '../../src/services/lyrics/lyricFormats'

function play(s: LyricsData) {
  return parseLyric(s.lyric, s.translation, s.roman, s.voices, s.kana).filter((l) => !l.kind)
}
const decode = async (raw: unknown, ext = 'json') =>
  play(await decodeLyrics(Buffer.from(typeof raw === 'string' ? raw : JSON.stringify(raw)), ext))
const part = (text: string, startTime: number, endTime: number) => ({ text, startTime, endTime })
const aligned = [
  { word: '[Verse 1]\n南', startS: 1.015, endS: 1.17 },
  { word: '風\n', startS: 1.19, endS: 2.36 },
  { word: '\n[Chorus]\n A ', startS: 4, endS: 4.41 },
  { word: 'B', startS: 4.42, endS: 4.73 }
]
const letters = {
  characters: ['そ', 'ら'],
  character_start_times_seconds: [1, 2],
  character_end_times_seconds: [2, 5]
}
function layer(dimensions: number, subtype: string, points: string, rate = 48000) {
  return (
    '<sv><data><model id="1" type="sparse" dimensions="' +
    dimensions +
    '" subtype="' +
    subtype +
    '" dataset="3" sampleRate="' +
    rate +
    '"/><dataset id="2"><point frame="0" label="无关"/></dataset><dataset id="3">' +
    points +
    '</dataset></data></sv>'
  )
}
it('按对齐词的秒数、行内换行和空格分句，跳过段名，优先于简化的逐行文本', async () => {
  for (const doc of [
    { data: { alignedWords: aligned, lrcText: '[00:01]备用' } },
    { alignedWords: aligned },
    aligned
  ]) {
    const lines = await decode(doc)
    expect(lines).toMatchObject([
      {
        time: 1.015,
        endTime: 2.36,
        text: '南風',
        words: [part('南', 1.015, 1.17), part('風', 1.19, 2.36)]
      },
      { time: 4, text: 'A B', words: [part('A ', 4, 4.41), part('B', 4.42, 4.73)] }
    ])
    expect(currentLine(lines, 4.2)).toBe(1)
    expect(currentLine(lines, 1.19)).toBe(0)
  }
  expect(await decode({ data: { alignedWords: [], lrcText: '[00:02]备用' } })).toMatchObject([
    { time: 2, text: '备用' }
  ])
})

it('字符时钟不合并换行两侧，也不拼接原文和规范化文本的数组', async () => {
  const original = {
    characters: ['海', '\n', 'A', ' ', 'B'],
    character_start_times_seconds: [1, 1.1, 2, 2.5, 3],
    character_end_times_seconds: [1.1, 1.9, 2.5, 3, 3.5]
  }
  expect(await decode({ alignment: original, normalized_alignment: letters })).toMatchObject([
    { time: 1, text: '海', words: [part('海', 1, 1.1)] },
    { time: 2, text: 'A B', words: [part('A ', 2, 2.5), part('B', 3, 3.5)] }
  ])
  expect((await decode({ alignment: null, normalized_alignment: letters }))[0].words).toEqual([
    part('そ', 1, 2),
    part('ら', 2, 5)
  ])
})

it('按 aeneas 的段、句、词层级读取，子级不能重复显示或删除原句的标点', async () => {
  const fragment = (begin: string, end: string, ...lines: string[]) => ({ begin, end, lines, children: [] })
  const a = {
    ...fragment('1.0', '2.0', 'A, B!'),
    children: [fragment('1.0', '1.26', 'A'), fragment('1.5', '2.0', 'B')]
  }
  const b = fragment('3.0', '4.0', '丙')
  const rows = await decode({ fragments: [{ ...fragment('1', '4', 'A, B!', '丙'), children: [a, b] }] })
  expect(rows).toMatchObject([
    { text: 'A, B!', time: 1, endTime: 2, words: [part('A, ', 1, 1.26), part('B!', 1.5, 2)] },
    { text: '丙', time: 3, endTime: 4 }
  ])
})

it('SVL 使用模型采样率和关联数据集，区间终点按绝对帧取整，仅用于本地', async () => {
  expect(songFileExtensions).toContain('svl')
  expect(isLyricFormat('svl')).toBe(false)
  for (const [dim, kind] of [
    [1, ''],
    [2, 'text']
  ] as const)
    expect(
      await decode(layer(dim, kind, '<point frame="44100" label="甲&amp;乙"/>', 44100), 'svl')
    ).toMatchObject([{ time: 1, text: '甲&乙' }])
  expect(
    await decode(layer(3, 'region', '<point frame="48023" duration="24023" label="例"/>'), 'svl')
  ).toMatchObject([{ time: 1, endTime: 1.501, text: '例' }])
})

it.each([
  ['json', { alignedWords: [{ word: '坏', startS: 2, endS: 1 }] }],
  [
    'json',
    {
      alignedWords: [
        { word: '坏', startS: 0, endS: 1 },
        { word: '坏', startS: -1, endS: 1 }
      ]
    }
  ],
  ['json', { alignment: { ...letters, characters: ['坏'] } }],
  ['json', { ...letters, character_start_times_seconds: [2, 1] }],
  ['json', { fragments: [{ begin: '1', end: '2', lines: [null] }] }],
  ['svl', layer(1, '', '<point frame="2" label="坏"/>', 0)],
  ['svl', layer(2, 'curve', '<point frame="2" label="坏"/>')],
  ['svl', layer(3, 'region', '<point frame="1" duration="-1" label="坏"/>')]
] as const)('拒绝失配数组、非法时钟和无关模型 %s %#', async (ext, input) => {
  await expect(decode(input, ext)).rejects.toThrow()
})

it('OpenLyrics 按同名段落与 translit 分轨，和弦内文字、反复、缺译和空行不能使后段错位', async () => {
  const rows = await decode(
    '<song xml:lang="ja"><properties><verseOrder>v1 c v1</verseOrder></properties><lyrics>' +
      '<verse name="v1" lang="ja" translit="en"><lines>umi<br/>kaze</lines></verse>' +
      '<verse name="v1" lang="ja"><lines><chord root="D">海</chord><br/>風</lines></verse>' +
      '<verse name="v1" lang="ja" translit="ja-Hira"><lines>うみ<br/>かぜ</lines></verse>' +
      '<verse name="v1" lang="zh"><lines>大海<br/>风</lines></verse>' +
      '<verse name="c" lang="ja"><lines repeat="2">雲</lines></verse>' +
      '</lyrics></song>',
    'xml'
  )
  expect(rows.map((l) => [l.time, l.text, l.sub, l.roman, l.kana])).toEqual([
    [-1, '海', '大海', 'umi', 'うみ'],
    [-1, '風', '风', 'kaze', 'かぜ'],
    [-1, '雲', undefined, undefined, undefined],
    [-1, '雲', undefined, undefined, undefined],
    [-1, '海', '大海', 'umi', 'うみ'],
    [-1, '風', '风', 'kaze', 'かぜ']
  ])
})

it('SXF 保留每种语言，假名和罗马字不覆盖中文翻译', async () => {
  const translations = [
    { lang: 'en', text: 'sky' },
    { lang: 'ja-Hira', text: 'そら' },
    { lang: 'ja-Latn', text: 'sora' },
    { lang: 'zh-Hans', text: '天空' }
  ]
  const [line] = await decode(
    { version: '1.0', lyrics: [{ start: 1000, end: 3200, text: '空', translations }] },
    'sxf'
  )
  expect(line).toMatchObject({ text: '空', kana: 'そら', roman: 'sora', sub: '天空' })
  expect(line.alternateTexts?.map((v) => v.text)).toEqual(translations.map((t) => t.text))
})

it('同文件内多语种副轨按源索引关联，保留空占位，缺行不能把后一句移到前面', async () => {
  const lyrics = {
    syncType: 'LINE_SYNCED',
    lines: ['海', '', '風', '月'].map((words, i) => ({ words, startTimeMs: String(i * 1000) })),
    alternatives: [
      { language: 'zh', lines: ['大海', '', '', '月亮'] },
      { language: 'ja-Latn', lines: ['umi', '', 'kaze', 'tsuki'] },
      { language: 'ja-Hira', lines: ['うみ', '', 'かぜ', 'つき'] },
      { language: 'en', lines: ['incomplete'] }
    ]
  }
  const rows = await decode({ lyrics })
  expect(rows.map((l) => [l.time, l.text, l.sub, l.roman, l.kana])).toEqual([
    [0, '海', '大海', 'umi', 'うみ'],
    [2, '風', undefined, 'kaze', 'かぜ'],
    [3, '月', '月亮', 'tsuki', 'つき']
  ])
})

it('兼容 ASS 明确样式分轨、独立扫字和偏移，普通同刻对白不合并', async () => {
  const row = (role: string, text: string, cs = '00') =>
    'Dialogue: 0,0:00:01.' + cs + ',0:00:05.00,' + role + ',,0,0,0,,' + text
  const rows = await decode(
    [
      row('Original', '{\\k400}空'),
      row('Translation', '{\\k300}天{\\k100}空'),
      row('Romaji', '{\\k200}so{\\k200}ra'),
      row('Kana', '{\\k100}そ{\\k285}ら', '15')
    ].join('\n'),
    'ass'
  )
  expect(rows).toMatchObject([
    {
      text: '空',
      sub: '天空',
      roman: 'sora',
      kana: 'そら',
      romanWords: [part('so', 1, 3), part('ra', 3, 5)],
      kanaWords: [part('そ', 1.15, 2.15), part('ら', 2.15, 5)]
    }
  ])
  expect(await decode([row('Default', 'A'), row('Translation', 'B')].join('\n'), 'ass')).toHaveLength(2)
})

it('音节按原文关联的 TTML 读音和完整翻译保留各自起止，正文不能被拆出多条主唱', async () => {
  const [line] = await decode(
    '<tt><body><p begin="1s" end="5s">' +
      '<span begin="1s" end="3s">青<span ttm:role="x-roman">ao</span><span ttm:role="x-kana">あお</span></span>' +
      '<span begin="3s" end="5s">空<span ttm:role="x-roman">zora</span><span ttm:role="x-kana">ぞら</span></span>' +
      '<span ttm:role="x-translation" xml:lang="zh">蓝天</span></p></body></tt>',
    'ttml'
  )
  expect(line).toMatchObject({
    text: '青空',
    roman: 'aozora',
    kana: 'あおぞら',
    sub: '蓝天',
    romanWords: [part('ao', 1, 3), part('zora', 3, 5)],
    kanaWords: [part('あお', 1, 3), part('ぞら', 3, 5)]
  })
})

it('主文件和三种异构副轨经手选与自动查找能使用独立时钟，并忽略其他版本的同名文件', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'light-sync-'))
  const stem = join(dir, 'sample')
  try {
    await writeFile(
      stem + '.json',
      JSON.stringify({ data: { alignedWords: [{ word: '空', startS: 1, endS: 5 }] } })
    )
    await writeFile(
      stem + '.zh-Hans.lyricsfile.yaml',
      "version: '1.0'\nlines:\n  - text: 天空\n    start_ms: 1000\n    end_ms: 5000\n    words:\n      - {text: 天, start_ms: 1000, end_ms: 4000}\n      - {text: 空, start_ms: 4000, end_ms: 5000}"
    )
    await writeFile(
      stem + '.ja-Latn.sxf',
      JSON.stringify({
        lyrics: [
          {
            text: 'sora',
            start: 1000,
            end: 5000,
            segments: [
              { start: 1000, end: 3000, text: 'so' },
              { start: 3000, end: 5000, text: 'ra' }
            ]
          }
        ]
      })
    )
    await writeFile(stem + '.ja-Hira.json', JSON.stringify({ alignment: letters }))
    await writeFile(stem + '.Live.trans.lrc', '[00:01]不相干')
    for (const data of [await sidecar(stem + '.wav'), await readLyrics(stem + '.json')]) {
      const [row] = play(data!)
      expect(row).toMatchObject({ text: '空', sub: '天空', roman: 'sora', kana: 'そら' })
      expect(row.subWords?.[0].endTime).toBe(4)
      expect(row.romanWords?.[0].endTime).toBe(3)
      expect(row.kanaWords?.[0].endTime).toBe(2)
      expect(sourceFurigana(row, false, true)?.[0]).toMatchObject({
        reading: 'そら',
        words: [part('そ', 1, 2), part('ら', 2, 5)]
      })
      expect(wordProgress(row.romanWords!, 0, 2.5)).toBe(0.75)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('Aegisub 逐段假名、续音与样式分轨共享原句，保留每个注音音节的独立时间', async () => {
  const row = (role: string, text: string) =>
    'Dialogue: 0,0:00:01.00,0:00:05.00,' + role + ',,0,0,0,,' + text
  const main = row('Original', '{\\k100}空|!そ{\\kf75}#|ら{\\k25}へ{\\k50}空|<あ{\\k150}#|き')
  const [line] = await decode(
    [main, row('Translation', '{\\k400}译文'), row('Romaji', '{\\k400}读音')].join('\n'),
    'ass'
  )
  expect(line).toMatchObject({
    text: '空へ空',
    sub: '译文',
    roman: '读音',
    words: [part('空', 1, 2.75), part('へ', 2.75, 3), part('空', 3, 5)],
    furigana: [
      { start: 0, end: 1, reading: 'そら', words: [part('そ', 1, 2), part('ら', 2, 2.75)] },
      { start: 2, end: 3, reading: 'あき', words: [part('あ', 3, 3.5), part('き', 3.5, 5)] }
    ]
  })
  expect((await decode(row('Default', '{\\k100}A{\\k150}#{\\k150}B|C'), 'ssa'))[0].words).toEqual([
    part('A', 1, 3.5),
    part('B|C', 3.5, 5)
  ])
  expect((await decode(row('Default', 'A|B # 海|うみ'), 'ass'))[0].text).toBe('A|B # 海|うみ')
})

it('TTML 分组底文一一对应，重复字不能共用第一组读音', async () => {
  const [line] = await decode(
    '<tt><body><p begin="1s" end="5s"><span tts:ruby="container">' +
      '<span tts:ruby="baseContainer"><span tts:ruby="base">日</span><span tts:ruby="base">日</span></span>' +
      '<span tts:ruby="textContainer"><span tts:ruby="text" begin="1s" end="2s">ひ</span>' +
      '<span tts:ruby="text" begin="2s" end="5s">び</span></span></span></p></body></tt>',
    'ttml'
  )
  expect(line.furigana).toEqual([
    { start: 0, end: 1, reading: 'ひ', words: [part('ひ', 1, 2)] },
    { start: 1, end: 2, reading: 'び', words: [part('び', 2, 5)] }
  ])
})

it('没有逐字主轴时也能按假名全文匹配汉字和送假名，不把中间文字分给相邻汉字', () => {
  const [line] = parseLyric(
    '[00:01]雨の空',
    '',
    '',
    undefined,
    '[00:01]<0,300>あ<300,700>め<1000,500>の<1500,600>そ<2100,900>ら'
  )
  expect(sourceFurigana(line, false, true)).toEqual([
    { start: 0, end: 1, reading: 'あめ', words: [part('あ', 1, 1.3), part('め', 1.3, 2)] },
    { start: 2, end: 3, reading: 'そら', words: [part('そ', 2.5, 3.1), part('ら', 3.1, 4)] }
  ])
  const shifted = { ...line, kanaWords: [part('あめの', 1, 2.5), part('そら', 2.5, 4)] }
  expect(sourceFurigana(shifted, false, true)?.[0].words).toBeUndefined()
})

it('WebVTT 的原文可不标语言，中文、假名、罗马音各按自己的内联时间分词', async () => {
  const [line] = await decode(
    'WEBVTT\n\n00:01.000 --> 00:05.000\n空へ\n' +
      '<lang zh-Hans>天<00:04.000>空</lang>\n<lang ja-Latn>so<00:03.000>ra</lang>\n' +
      '<lang ja-Hira>そ<00:02.000>ら</lang>',
    'vtt'
  )
  expect(line).toMatchObject({
    text: '空へ',
    sub: '天空',
    roman: 'sora',
    kana: 'そら',
    subWords: [part('天', 1, 4), part('空', 4, 5)],
    romanWords: [part('so', 1, 3), part('ra', 3, 5)],
    kanaWords: [part('そ', 1, 2), part('ら', 2, 5)]
  })
})

it('同一份主轨包含原文与副轨时，补齐同文的独立时间而不改动另一声部', () => {
  const original = [
    { time: 1, text: '甲', words: [] },
    { time: 1, text: '乙', words: [], roman: 'yi' }
  ]
  const pair = parseLyric('', '', '[00:01]<200,600>yi', original)
  expect(pair[0].roman).toBeUndefined()
  expect(pair[1].romanWords).toEqual([part('yi', 1.2, 1.8)])
})

it('歌词版本和语言范围受限，复合后缀和标注层可作副轨，非歌词工程不自动匹配', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'light-roles-'))
  const root = join(dir, 'guide')
  try {
    await writeFile(root + '.lrc', '[00:01]空')
    await writeFile(
      root + '.jpn-Latn-hepburn.amll.ttml',
      '<tt><body><p begin="1s"><span begin="1s" end="3s">so</span><span begin="3s" end="5s">ra</span></p></body></tt>'
    )
    await writeFile(root + '.ja_Hira.svl', layer(1, '', '<point frame="48000" label="そら"/>'))
    await writeFile(root + '.live.zh.amll.ttml', '<tt><body><p begin="1s">错误版本</p></body></tt>')
    await writeFile(root + '.translation.yaml', "version: '1.0'\nplain: 错误后缀")
    const [line] = play((await sidecar(root + '.wav'))!)
    expect(line.sub).toBeUndefined()
    expect(line).toMatchObject({
      text: '空',
      roman: 'sora',
      kana: 'そら',
      romanWords: [part('so', 1, 3), part('ra', 3, 5)]
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('AMLL 的部分逐字罗马音不能覆盖完整读音，完整分词还原行内空格和大小写', async () => {
  const words = [
    { word: '風', startTime: 1000, endTime: 2000, romanWord: 'ka' },
    { word: 'が', startTime: 2000, endTime: 3000, romanWord: 'ze ga' }
  ]
  const [a, b] = await decode(
    [
      { words: [words[0], { ...words[1], romanWord: '' }], romanLyric: 'kaze ga' },
      { words: [{ ...words[0], romanWord: 'KA' }, words[1]], romanLyric: 'kaze ga' }
    ],
    'amll'
  )
  expect(a.roman).toBe('kaze ga')
  expect(a.romanWords).toBeUndefined()
  expect(b.roman).toBe('kaze ga')
  expect(b.romanWords).toEqual([part('ka', 1, 2), part('ze ga', 2, 3)])
})

it('FIA 主唱及伴唱优先中文，语言标记区分假名，不把残缺或倒序时钟交给逐字显示', async () => {
  const tracks = [
    { role: 'translation', language: 'en', text: 'Sky' },
    { role: 'translation', language: 'zh-Hans', text: '天空', syllables: [part('天', 1, 3)] },
    {
      role: 'romanization',
      language: 'ja-Hira',
      text: 'そら',
      syllables: [part('そ', 1, 2), part('ら', 2, 4)]
    },
    {
      role: 'romanization',
      language: 'ja-Latn',
      text: 'sora',
      syllables: [part('so', 2, 3), part('ra', 1, 2)]
    }
  ]
  const voice = { startTime: 1, endTime: 4, words: [], alternateTexts: tracks }
  const [line] = await decode(
    {
      format: 'folia-lyricdata',
      version: 1,
      lyrics: { lines: [{ ...voice, fullText: '空', backgroundVocals: [{ ...voice, text: '空' }] }] }
    },
    'fia'
  )
  for (const v of [line, line.backing![0]]) {
    expect(v).toMatchObject({
      sub: '天空',
      roman: 'sora',
      kana: 'そら',
      kanaWords: [part('そ', 1, 2), part('ら', 2, 4)]
    })
    expect(v.subWords).toBeUndefined()
    expect(v.romanWords).toBeUndefined()
    expect(v.alternateTexts?.[1].syllables).toBeUndefined()
  }
})

it('多语种逐字 JSON 按完整码点切分，不把后续音节留在代理对中间，空事件保留上一句尾点', async () => {
  const [line] = await decode({
    syncType: 'SYLLABLE_SYNCED',
    lines: [
      {
        words: '𠮷野',
        startTimeMs: '1000',
        syllables: [
          { numChars: 1, startTimeMs: '1000' },
          { numChars: 1, startTimeMs: '1400' }
        ]
      },
      { words: '', startTimeMs: '2000' }
    ],
    alternatives: [{ language: 'zh', lines: ['译文', ''] }]
  })
  expect(line).toMatchObject({
    text: '𠮷野',
    endTime: 2,
    sub: '译文',
    words: [part('𠮷', 1, 1.4), part('野', 1.4, 2)]
  })
})

it('不因纯文本配套格式的空行改变同刻副轨与原唱的对应关系', async () => {
  const rows = await decode({
    syncType: 'UNSYNCED',
    lines: [
      { words: '空', startTimeMs: '0' },
      { words: '山', startTimeMs: '0' }
    ],
    alternatives: [
      { language: 'zh', lines: ['', '山峰'] },
      { language: 'ja-Latn', lines: ['sora', 'yama'] }
    ]
  })
  expect(rows.map((l) => [l.time, l.text, l.sub, l.roman])).toEqual([
    [-1, '空', undefined, 'sora'],
    [-1, '山', '山峰', 'yama']
  ])
})

it('ElevenLabs 强制对齐按字符而非重复的词层分句，忽略置信度字段', async () => {
  const rows = await decode({
    loss: 0.1,
    words: [{ text: '冗余', start: 1, end: 4, loss: 0.1 }],
    characters: [
      { text: '山', start: 1, end: 1.5 },
      { text: '川', start: 1.7, end: 2 },
      { text: '\n', start: 2, end: 2 },
      { text: '雲', start: 3, end: 4 }
    ]
  })
  expect(rows).toMatchObject([
    { text: '山川', words: [part('山', 1, 1.5), part('川', 1.7, 2)] },
    { text: '雲', time: 3, endTime: 4 }
  ])
})

it('同时有整句 TTML 读音和缺词注解时不截短整句，也不套用残缺时钟', async () => {
  const [row] = await decode(
    '<tt><body><p begin="1s" end="4s"><span begin="1s" end="2s">山' +
      '<span ttm:role="x-roman">yama</span></span><span begin="2s" end="4s">川</span>' +
      '<span ttm:role="x-roman">yamakawa</span></p></body></tt>',
    'ttml'
  )
  expect(row.roman).toBe('yamakawa')
  expect(row.romanWords).toBeUndefined()
})

it('缺少时间的译文只在所在段落等行时配对，反复次数过大拒读', async () => {
  const body =
    '<song><lyrics><verse name="v1" lang="ja"><lines>海<br/>空</lines></verse>' +
    '<verse name="v1" lang="en"><lines>Ambiguous</lines></verse>' +
    '<verse name="c" lang="ja"><lines>雲</lines></verse><verse name="c" lang="zh"><lines>白云</lines></verse></lyrics></song>'
  expect((await decode(body, 'xml')).map((l) => l.sub)).toEqual([undefined, undefined, '白云'])
  await expect(decode(body.replace('<lines>', '<lines repeat="9999999">'), 'xml')).rejects.toThrow()
})
