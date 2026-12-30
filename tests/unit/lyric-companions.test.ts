import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parseBuffer } from 'music-metadata'
import { unzipSync } from 'fflate'
import { lyricArchive } from '../../src/services/lyrics/offlineLibrary'
import { fileLyricTracks } from '../../src/services/lyrics/embeddedLyrics'
import { selectedLocalLyrics } from '../../src/services/lyrics/songLyrics'
import { currentLine, parseLyric, wordProgress, type Line } from '../../src/core/lyrics'
import { serializeFia } from '../../src/core/foliaProject'
import { sourceFurigana } from '../../src/core/furigana'
import { stamp } from '../../src/core/neteaseLyrics'
import { calibrate } from '../../src/core/lyricCalibration'
import {
  decodeLyrics,
  readLyrics,
  sidecar,
  songFileExtensions
} from '../../src/services/lyrics/localLyrics'
import { sourceLyrics, textFormat } from '../../src/services/lyrics/sourceLyrics'
import type { LyricsData } from '../../src/services/lyrics/lyricFormats'

function play(data: LyricsData) {
  return parseLyric(data.lyric, data.translation, data.roman, data.voices, data.kana).filter((l) => !l.kind)
}
async function decode(raw: string, ext: string = textFormat(raw)) {
  return play(await decodeLyrics(Buffer.from(raw), ext))
}
async function files(entries: Record<string, string>, test: (root: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'light-companion-'))
  try {
    const root = join(dir, 'Signal')
    for (const [suffix, text] of Object.entries(entries)) await writeFile(root + suffix, text)
    await test(root)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
}
const word = (text: string, startTime: number, endTime: number) => ({ text, startTime, endTime })

it('只补缺失的副轨，保留同刻声部、嵌入译文及外置逐字时钟', () => {
  const lead: Line[] = [
    { time: 1, text: 'a', words: [], sub: '原译', roman: 'a' },
    { time: 1, text: 'b', words: [] },
    { time: 2, text: 'c', words: [] }
  ]
  const rows = parseLyric('', '[00:01]替换\n[00:01]乙\n[00:02]<30,300>丙', '[00:02]c', lead)
  expect(rows.map((l) => l.sub)).toEqual(['原译', '乙', '丙'])
  expect(rows.map((l) => l.roman)).toEqual(['a', undefined, 'c'])
  expect(rows[2].subWords).toEqual([word('丙', 2.03, 2.33)])
  expect(lead[1].sub).toBeUndefined()
})

it('偏移使第一句早于零点时仍按时间对齐，纯文本末行留空不吞掉前面的译文', () => {
  const lines = parseLyric('[offset:1500]\n[00:01]前\n[00:02]中\n[00:04]后', '[00:01]甲\n[00:04]丙')
  expect(lines.map((l) => [l.time, l.sub])).toEqual([
    [0, '甲'],
    [0.5, undefined],
    [2.5, '丙']
  ])
  expect(parseLyric('前\n后', '一\n').map((l) => l.sub)).toEqual(['一', undefined])
})

it('长文件漏行保持后续精确锚点，不把相邻副轨吸到空缺处', () => {
  const rows = Array.from({ length: 3000 }, (_, i) => stamp(i * 370) + 's' + i)
  const subs = rows.filter((_, i) => i !== 2 && i !== 2873).join('\n')
  const lines = parseLyric(rows.join('\n'), subs, subs, undefined, subs)
  for (const key of ['sub', 'roman', 'kana'] as const) {
    expect(lines[2][key]).toBeUndefined()
    expect(lines[3][key]).toBe('s3')
    expect(lines[2873][key]).toBeUndefined()
    expect(lines[2999][key]).toBe('s2999')
  }
})

it('按时间区分相邻汉字的假名，校时和 FIA 回读保留每个音节', async () => {
  const lines = parseLyric(
    '[00:01]<0,300>日<300,500>光\n[00:02]',
    '',
    '',
    undefined,
    '[00:01]<0,300>にち<300,200>こ<500,300>う'
  )
  const line = lines[0]
  expect(sourceFurigana(line, false)).toEqual([
    { start: 0, end: 1, reading: 'にち' },
    { start: 1, end: 2, reading: 'こう' }
  ])
  expect(sourceFurigana(line, false, true)?.[1].words?.map((w) => [w.text, w.startTime])).toEqual([
    ['こ', 1.3],
    ['う', 1.5]
  ])
  expect(line.kanaWords?.map((w) => w.startTime)).toEqual([1, 1.3, 1.5])
  const shifted = calibrate({ lines, target: { index: 0 } }, { start: 2000, end: 4000, text: line.text }, 8)
  const [saved] = await decode(serializeFia(shifted.lines, 8), 'fia')
  expect(saved.kana).toBe('にちこう')
  expect(saved.kanaWords?.map((w) => w.startTime)).toEqual([2, 2.6, 3])
})

it('读取 LDDC 毫秒三轨，不把缺词和独立副轨时间等同于原文时间', async () => {
  const model = {
    version: 1,
    info: {},
    tags: {},
    lyrics: {
      orig: [
        [
          1000,
          2100,
          [
            [1000, 1500, '同'],
            [1500, 2050, '步']
          ]
        ],
        [3000, 3700, [[null, null, '末']]]
      ],
      ts: [[3090, 3600, [[null, null, 'end']]]],
      roma: [
        [
          990,
          2120,
          [
            [1010, 1510, 'tong '],
            [1510, 2120, 'bu']
          ]
        ]
      ]
    }
  }
  const lines = await decode(JSON.stringify(model))
  expect(lines.map((l) => l.text)).toEqual(['同步', '末'])
  expect(lines[0].words).toEqual([word('同', 1, 1.5), word('步', 1.5, 2.05)])
  expect(lines[0].sub).toBeUndefined()
  expect(lines[0].romanWords?.[1]).toEqual(word('bu', 1.51, 2.12))
  expect(lines[1]).toMatchObject({ time: 3, endTime: 3.7, sub: 'end', words: [] })
  expect(currentLine(lines, 3.12)).toBe(1)
  expect(wordProgress(lines[0].romanWords!, 0, 1.26)).toBeCloseTo(0.5)
  await expect(decode(JSON.stringify({ ...model, version: 2 }))).rejects.toThrow()
  await expect(decode(JSON.stringify({ ...model, lyrics: { orig: [[2000, 1000, []]] } }))).rejects.toThrow()
})

it('LDDC ASS 按样式分轨，普通 ASS 同时对唱保持独立', async () => {
  const text =
    '[Script Info]\n; Script generated by LDDC\n[Events]\n' +
    'Dialogue: 0,0:00:01.00,0:00:02.00,roma,,0,0,0,,{\\k35}ka{\\k65}ze\n' +
    'Dialogue: 0,0:00:01.00,0:00:02.00,orig,,0,0,0,,{\\k100}風\n' +
    'Dialogue: 0,0:00:01.00,0:00:02.00,ts,,0,0,0,,风'
  const list = await decode(text)
  expect(list).toHaveLength(1)
  expect(list[0]).toMatchObject({ text: '風', sub: '风', roman: 'kaze' })
  expect(list[0].romanWords?.[1]).toEqual(word('ze', 1.35, 2))
  expect(await decode(text.replace('LDDC', 'Studio'))).toHaveLength(3)
})

it('读取 Advanced LRC 标记、连续时间和多条伴唱，保留原 LRC A2 入口', async () => {
  const raw =
    '{@singer:A}\n[00:01][00:03]主{#vocal:和}{#vocal:声}\n' +
    '{@singer:B}\n[00:04]<00:04.10>次<00:05.00>\n[00:06]#INSTRUMENTAL\n[00:08]后'
  for (const ext of ['alrc', 'lrc', textFormat(raw)]) {
    const rows = await decode(raw, ext)
    expect(rows.map((r) => r.text)).toEqual(['主', '主', '次', '后'])
    expect(rows[1]).toMatchObject({ time: 3, agent: 'A', backing: [{ text: '和' }, { text: '声' }] })
    expect(rows[2]).toMatchObject({ agent: 'B', words: [word('次', 4.1, 5)] })
  }
})

it('Advanced LRC 重复行沿用首个时间标签的相对字时，同刻双人声部共用下一时间边界', async () => {
  const raw =
    '[offset:200]\n{@singer:A}\n[00:01][00:04]<00:01.10>甲<00:01.40>乙{#vocal:<00:01.20>和}\n' +
    '{@singer:B}\n[00:01]<00:01.20>丙\n[00:02]#INSTRUMENTAL\n[00:05]#INSTRUMENTAL'
  const rows = await decode(raw, 'lrc')
  expect(rows).toHaveLength(3)
  expect(rows[0]).toMatchObject({ time: 0.8, endTime: 1.8, words: [word('甲', 0.9, 1.2), word('乙', 1.2, 1.8)] })
  expect(rows[1]).toMatchObject({ time: 0.8, words: [word('丙', 1, 1.8)] })
  expect(rows[2]).toMatchObject({
    time: 3.8, words: [word('甲', 3.9, 4.2), word('乙', 4.2, 4.8)],
    backing: [{ words: [word('和', 4, 4.8)] }]
  })
})

it('Advanced LRC 在识别命名标记前兼容缩进和全角时标', async () => {
  const rows = await decode('[ti:测试]\n  {@singer:甲}\n  ［00：01.50］甲\n  {@singer:乙}\n  ［00：02.50］乙', 'alrc')
  expect(rows).toMatchObject([{ time: 1.5, agent: '甲', text: '甲' }, { time: 2.5, agent: '乙', text: '乙' }])
})

it('LAB 区分 100 纳秒与秒，跳过静音，拒绝混合时基和倒序区间', async () => {
  expect(songFileExtensions).toContain('lab')
  const sec = '0.000 1.000 sil\n1.000 1.500 ka\n1.500 1.900 ze\n1.900 2.500 pau\n2.500 3.000 ho'
  const ticks =
    '0 10000000 sil\n10000000 15000000 ka\n15000000 19000000 ze\n19000000 25000000 pau\n25000000 30000000 ho'
  const a = await decode(sec, 'lab')
  expect(await decode(ticks, 'lab')).toEqual(a)
  expect(a.map((l) => [l.time, l.endTime, l.text])).toEqual([
    [1, 1.9, 'ka ze'],
    [2.5, 3, 'ho']
  ])
  expect(a[0].words[1].startTime).toBe(1.5)
  for (const bad of ['1 0 bad', '0.1 1.0 ok\n10000000 12000000 bad', 'not a label'])
    await expect(decode(bad, 'lab')).rejects.toThrow()
  await files({ '.lab': ticks }, async (root) => {
    expect(play((await sidecar(root + '.flac'))!)).toEqual(a)
  })
})

it('手动打开和同名匹配都能按语言标志补齐 TTML 漏行，读音轨不当作翻译', async () => {
  await files(
    {
      '.amll.ttml':
        '<tt><body><p begin="1s" end="2s">風<span role="x-translation">原译</span></p><p begin="3s" end="4s">空</p></body></tt>',
      '.zh-Hans.srt': '1\n00:00:01,000 --> 00:00:02,000\n替换\n\n2\n00:00:03,000 --> 00:00:04,000\n天空',
      '.ja-Latn.lrc': '[00:01.00]kaze\n[00:03.00]<00:03.10>so<00:03.40>ra<00:04.00>',
      '.ja-Hira.vtt': 'WEBVTT\n\n00:01.000 --> 00:02.000\nかぜ\n\n00:03.000 --> 00:04.000\nそら'
    },
    async (root) => {
      for (const d of [await readLyrics(root + '.amll.ttml'), (await sidecar(root + '.ogg'))!]) {
        const [a, b] = play(d)
        expect(a).toMatchObject({ text: '風', sub: '原译', kana: 'かぜ', roman: 'kaze' })
        expect(b).toMatchObject({ text: '空', sub: '天空', kana: 'そら', roman: 'sora' })
        expect(b.romanWords?.[1].startTime).toBeCloseTo(3.4)
      }
    }
  )
})

it('QQ 配套文件仅按完整曲名匹配，译文或读音不可单独成为原文', async () => {
  await files(
    {
      '_qm.qrc': '[1000,800]本(1000,800)',
      '_qmts.qrc': '[00:01]译',
      '_qmRoma.qrc': '[1000,800]ben(1000,800)',
      '2_qmts.qrc': '[00:01]错'
    },
    async (root) => {
      for (const d of [await readLyrics(root + '_qm.qrc'), (await sidecar(root + '.mp3'))!])
        expect(play(d)[0]).toMatchObject({ text: '本', sub: '译', roman: 'ben' })
      expect(await sidecar(root + '2.mp3')).toBeUndefined()
    }
  )
})

it('带偏移的外置原轨和逐词翻译共享时基，独立偏移优先，不串到相邻歌曲', async () => {
  await files(
    {
      '.lrc': '[offset:500]\n[00:02]空\n[00:03]海',
      '.translation.yrc': '[2000,500](2000,500,0)sky',
      '.romaji.lrc': '[offset:1000]\n[00:03.500]umi',
      'X.furigana.lrc': '[00:02]そら'
    },
    async (root) => {
      const [a, b] = play(await readLyrics(root + '.lrc'))
      expect(a).toMatchObject({ time: 1.5, sub: 'sky', subWords: [word('sky', 1.5, 2)] })
      expect(a.kana).toBeUndefined()
      expect(b).toMatchObject({ time: 2.5, roman: 'umi' })
    }
  )
})

it('TTML 按键选择中文并保留其他语言与读音，内联伴唱和主唱分开', async () => {
  const src =
    '<tt><head><iTunesMetadata><translations>' +
    '<translation xml:lang="en"><text for="A">sky</text></translation>' +
    '<translation xml:lang="zh-Hans"><text for="A"><span begin="1.1s" end="1.4s">天空</span></text></translation>' +
    '</translations><transliterations>' +
    '<transliteration xml:lang="ja-Latn"><text for="A"><span begin="1s" end="1.2s">so</span><span begin="1.2s" end="2s">ra</span></text></transliteration>' +
    '<transliteration xml:lang="ja-Hira"><text for="A"><span begin="1s" end="2s">そら</span></text></transliteration>' +
    '</transliterations></iTunesMetadata></head><body><p itunes:key="A" begin="1s" end="3s">空' +
    '<span ttm:role="x-bg" begin="1.6s" end="2.5s">雨<span ttm:role="x-kana"><span begin="1.7s" end="2s">あめ</span></span></span>' +
    '</p></body></tt>'
  const [row] = await decode(src)
  expect(row).toMatchObject({
    text: '空',
    sub: '天空',
    roman: 'sora',
    kana: 'そら',
    subWords: [word('天空', 1.1, 1.4)],
    kanaWords: [word('そら', 1, 2)],
    backing: [{ text: '雨', kanaWords: [word('あめ', 1.7, 2)] }]
  })
  expect(row.romanWords?.[1].startTime).toBe(1.2)
  expect(row.alternateTexts).toContainEqual(expect.objectContaining({ language: 'en', text: 'sky' }))
  const [roundtrip] = await decode(serializeFia([row], 8), 'fia')
  expect(roundtrip).toMatchObject({ sub: '天空', roman: 'sora', kana: 'そら' })
  expect(roundtrip.alternateTexts).toContainEqual(expect.objectContaining({ language: 'en', text: 'sky' }))
})

it('TTML 为同字的第二个位置保留注音时间，校准和导出不漂移', async () => {
  const [row] = await decode(
    '<tt><body><p begin="1s" end="3s"><span begin="1s" end="2s">日</span>' +
      '<span begin="2s" end="3s" tts:ruby="container"><span tts:ruby="base">日</span>' +
      '<span tts:ruby="textContainer"><span begin="2s" end="2.3s" tts:ruby="text">に</span>' +
      '<span begin="2.3s" end="3s" tts:ruby="text">ち</span></span></span></p></body></tt>'
  )
  expect(row.text).toBe('日日')
  expect(row.furigana).toEqual([
    { start: 1, end: 2, reading: 'にち', words: [word('に', 2, 2.3), word('ち', 2.3, 3)] }
  ])
  const changed = calibrate(
    { lines: [row], target: { index: 0 } },
    { start: 2000, end: 4000, text: row.text },
    6
  )
  const [stored] = await decode(serializeFia(changed.lines, 6), 'fia')
  expect(stored.furigana?.[0].words?.[1]).toEqual(word('ち', 3.3, 4))
})

it('WebVTT 多组 ruby、译文和读音提示按独立时钟解析，不把同语换行拆成翻译', async () => {
  const raw =
    'WEBVTT\n\n00:01.000 --> 00:03.000\n<lang ja><ruby>日<rt>にち</rt>光<rt>こう</rt></ruby></lang>\n' +
    '<lang ja-Latn>nik<00:02.000>ko</lang>\n<lang zh-Hans>阳<00:02.100>光</lang>\n\n00:04.000 --> 00:06.000\nA\nB'
  const [row, next] = await decode(raw)
  expect(row).toMatchObject({ text: '日光', roman: 'nikko', sub: '阳光' })
  expect(row.furigana).toEqual([
    { start: 0, end: 1, reading: 'にち' },
    { start: 1, end: 2, reading: 'こう' }
  ])
  expect(row.subWords?.[1].startTime).toBeCloseTo(2.1)
  expect(row.romanWords?.[1].startTime).toBe(2)
  expect(next.text).toBe('A B')
  expect(next.sub).toBeUndefined()
})

it('AMLL JSON 读取逐字注音的实际毫秒，不改主字的时刻', async () => {
  const [row] = await decode(
    JSON.stringify([
      {
        startTime: 1000,
        endTime: 2000,
        words: [
          {
            word: '空',
            startTime: 1100,
            endTime: 1900,
            ruby: [
              { word: 'そ', startTime: 1110, endTime: 1400 },
              { word: 'ら', startTime: 1400, endTime: 1900 }
            ]
          }
        ]
      }
    ]),
    'amll'
  )
  expect(row.words[0].startTime).toBe(1.1)
  expect(row.furigana?.[0].words?.[0]).toEqual(word('そ', 1.11, 1.4))
})

it('同刻三行按文字体系和时钟归并，普通同语多声部不猜读音', async () => {
  const [a, b] = await decode(
    '[00:01]<00:01.00>ka<00:01.50>ze<00:02.00>\n[00:01]風が\n[00:01]风\n' +
      '[00:03]空へ\n[00:03]天空\n[00:03]sora'
  )
  expect(a).toMatchObject({ text: '風が', sub: '风', roman: 'kaze' })
  expect(a.romanWords?.[1].startTime).toBe(1.5)
  expect(b).toMatchObject({ text: '空へ', sub: '天空', roman: 'sora' })
  expect(await decode('[00:01]主\n[00:01]旁\n[00:01]和')).toHaveLength(3)
})

it('KRC 连续等长的读音单元与主词共用时间，空白段不向前移动', async () => {
  const lang = Buffer.from(
    JSON.stringify({
      content: [
        { type: 0, lyricContent: [['ri ', 'guang'], [], ['shan']] },
        { type: 1, lyricContent: [['sun'], ['空白'], []] }
      ]
    })
  ).toString('base64')
  const lines = await decode(
    '[language:' +
      lang +
      ']\n[1000,800]<0,300,0>日<300,500,0>光\n' +
      '[2200,500]<0,500,0>空\n[3500,600]<0,600,0>山',
    'krc'
  )
  expect(lines[0].romanWords).toEqual([word('ri ', 1, 1.3), word('guang', 1.3, 1.8)])
  expect(lines[1].roman).toBeUndefined()
  expect(lines[2].roman).toBe('shan')
  expect(lines[2].sub).toBeUndefined()
})

it('QRC 的假名音节跟随文件偏移，不能把头部署名计入下一句', async () => {
  const [credit, row] = await decode(
    '[offset:200]\n[kana:1し1そ(1200,220)ら(1420,380)]\n[200,200]词(200,200)\n[1200,600]空(1200,600)',
    'qrc'
  )
  expect(credit.kanaWords).toBeUndefined()
  expect(row.kanaWords).toEqual([word('そ', 1, 1.22), word('ら', 1.22, 1.6)])
})

it('LRCX 的注音位置使用未偏移行号，校正不重复扣偏移', async () => {
  const [row] = await decode(
    '[offset:350]\n[00:02]風\n[00:02][fu]<かぜ,0,1>\n[00:02][ro]<kaze,0,1>\n[00:02][tr:zh]风',
    'lrcx'
  )
  expect(row).toMatchObject({
    time: 1.65,
    text: '風',
    sub: '风',
    roman: 'kaze',
    furigana: [{ start: 0, end: 1, reading: 'かぜ' }]
  })
})

it('多帧 ID3 先出现译文时仍能识别原文，保留独立罗马音和假名', async () => {
  function frame(label: string, language: string, content: string) {
    const body = Buffer.from('\x03' + language + label + '\0' + content)
    const header = Buffer.alloc(10)
    header.write('USLT')
    header.writeUInt32BE(body.length, 4)
    return Buffer.concat([header, body])
  }
  const body = Buffer.concat([
    frame('translation', 'zho', '[00:01]测试'),
    frame('', 'jpn', '[00:01]空'),
    frame('romaji', 'jpn', '[00:01]<0,300>so<300,200>ra'),
    frame('假名', 'jpn', '[00:01]<0,100>そ<100,400>ら')
  ])
  const head = Buffer.alloc(10)
  head.write('ID3')
  head[3] = 4
  for (let i = 0; i < 4; i++) head[9 - i] = (body.length >>> (i * 7)) & 127
  const bytes = Buffer.concat([head, body, Buffer.alloc(2)])
  const metadata = await parseBuffer(bytes, { mimeType: 'audio/mpeg' })
  const data = await fileLyricTracks('sample.mp3', metadata)
  expect(data.lyric).toBe('[00:01]空')
  const local = await selectedLocalLyrics(
    {
      ...data,
      localLyricChoice: 'embedded',
      path: 'sample.mp3',
      format: 'MP3',
      id: 'x',
      title: 'test',
      artist: '',
      album: '',
      duration: 3
    },
    new AbortController().signal,
    undefined,
    false,
    { lyricPreference: '' }
  )
  const [line] = play(local!)
  expect(line).toMatchObject({ text: '空', sub: '测试', roman: 'sora', kana: 'そら' })
  expect(line.romanWords?.[1].startTime).toBe(1.3)
  expect(line.kanaWords?.[1].startTime).toBe(1.1)
})

it('独立假名与主词时钟略有错开时仍按完整注音组定位，损坏标记不向前错一字', () => {
  const [line] = parseLyric(
    '[kana:1そ(1100,400)ら(1500,400)1や(2200,300)ま(2500,400)]\n[00:01]<0,1000>空<1000,1000>山'
  )
  expect(sourceFurigana(line, false, true)?.map((n) => n.words?.[0].startTime)).toEqual([1.1, 2.2])
  expect(parseLyric('[kana:1(1000,50)1やま]\n[00:01]空山')[0].furigana?.[0].start).toBe(1)
})

it('同一译文已有正文但缺时间时可补词钟，不覆盖异文', () => {
  const voice = [{ time: 1, text: 'a', sub: '测试', words: [] }]
  const [filled] = parseLyric('', '[00:01]<0,200>测<200,100>试', '', voice)
  expect(filled.subWords?.[1].startTime).toBe(1.2)
  expect(parseLyric('', '[00:01]<0,200>另<200,100>外', '', voice)[0].subWords).toBeUndefined()
})

it('保留来源内已有译文，独立返回的另一条译文能补空和补齐时钟并导出工程', async () => {
  const data = await sourceLyrics(
    '<tt><body><p begin="1s" end="2s">A<span ttm:role="x-translation">甲</span></p>' +
      '<p begin="3s" end="4s">B</p></body></tt>',
    'ttml',
    '[00:01]<0,300>甲\n[00:03]<0,700>乙'
  )
  const lines = play(data)
  expect(lines.map((l) => l.sub)).toEqual(['甲', '乙'])
  expect(lines.map((l) => l.subWords?.[0].endTime)).toEqual([1.3, 3.7])
  const restored = await decode(serializeFia(lines, 5), 'fia')
  expect(restored.map((l) => l.subWords?.[0].endTime)).toEqual([1.3, 3.7])
})

it('副轨只允许角色名和语言标记组合，不匹配另一首以同名开头的歌曲', async () => {
  await files(
    { '.lrc': '[00:01]A', '.Live.trans.lrc': '[00:01]错版', '.roma.ja.lrc': '[00:01]a' },
    async (root) => {
      const [line] = play((await sidecar(root + '.wav'))!)
      expect(line.sub).toBeUndefined()
      expect(line.roman).toBe('a')
    }
  )
})

it('离线歌词包中的三种副轨重新匹配后仍按独立时间播放', async () => {
  await files(
    {
      '.lrc': '[00:01]<0,1000>空',
      '.trans.lrc': '[00:01]<0,700>天<700,300>空',
      '.roma.lrc': '[00:01]<0,500>so<500,500>ra',
      '.kana.lrc': '[00:01]<0,200>そ<200,800>ら'
    },
    async (root) => {
      const track = {
        path: root + '.wav',
        format: 'WAV',
        artist: 'Test',
        title: 'Clock',
        album: '',
        id: 'a',
        duration: 4
      }
      const { bytes } = await lyricArchive([track], () => undefined, new AbortController().signal)
      const bundle = unzipSync(bytes)
      const output = root + '.saved'
      for (const suffix of ['.lrc', '.trans.lrc', '.roma.lrc', '.kana.lrc']) {
        const body = bundle['local/Test - Clock' + suffix]
        expect(body).toBeDefined()
        await writeFile(output + suffix, body)
      }
      const [line] = play((await sidecar(output + '.wav'))!)
      expect([
        line.subWords?.[1].startTime,
        line.romanWords?.[1].startTime,
        line.kanaWords?.[1].startTime
      ]).toEqual([1.7, 1.5, 1.2])
    }
  )
})

it('单行转录稿中的时分秒各起新句，保留逐字 LRC 的小数时钟', async () => {
  const rows = await decode('[00:00:02] 第一段 [00:00:06] 第二段 [00:01:03] 第三段', 'txt')
  expect(rows.map((l) => [l.time, l.text])).toEqual([
    [2, '第一段'],
    [6, '第二段'],
    [63, '第三段']
  ])
  const words = await decode('[00:02.00]甲[00:02.40]乙[00:03.00]', 'lrc')
  expect(words[0].words.map((w) => w.startTime)).toEqual([2, 2.4])
})

it('FIA 内嵌 ruby 的音节可直接显示，校对单词只移动归属该词的注音', async () => {
  const ruby = [word('そ', 1, 1.3), word('ら', 1.3, 2)]
  const syllable = { ...word('空', 1, 2), ruby }
  const row = {
    fullText: '空',
    startTime: 1,
    endTime: 4,
    words: [{ ...word('空', 1, 2), syllables: [syllable] }]
  }
  const [line] = await decode(
    JSON.stringify({ format: 'folia-lyricdata', version: 1, lyrics: { lines: [row] } }),
    'fia'
  )
  expect(line.furigana?.[0]).toEqual({ start: 0, end: 1, reading: 'そら', words: ruby })
  line.kanaWords = ruby
  line.subWords = [word('天', 1.1, 1.4)]
  const changed = calibrate(
    { lines: [line], target: { index: 0, word: 0 } },
    { start: 1500, end: 3500, text: '空' },
    5
  )
  expect(changed.lines[0].furigana?.[0].words?.[1]).toEqual(word('ら', 2.1, 3.5))
  expect(changed.lines[0].kanaWords?.[1]).toEqual(word('ら', 2.1, 3.5))
  expect(changed.lines[0].subWords?.[0]).toEqual(word('天', 1.1, 1.4))
})
