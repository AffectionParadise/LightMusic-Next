import { it, expect, describe } from 'vitest'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeLyrics, sidecar, songFileExtensions } from '../../src/services/lyrics/localLyrics'
import { lyricExtensions } from '../../src/shared/lyricFiles'
import { parseLyric } from '../../src/core/lyrics'

async function parse(ext: string, raw: string) {
  const d = await decodeLyrics(Buffer.from(raw), ext)
  return parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((x) => !x.kind)
}

describe('RhythmicaLyrics projects and exports', () => {
  it('applies a change of reading at the exact word onset, including within one line', async () => {
    const [line] = await parse(
      'lrc',
      '[00:01:00]日[00:01:50]日[00:02:00]\n@Ruby1=日,にち,[00:01:50]\n@Ruby2=日,ひ,,[00:01:50]'
    )
    expect(line.furigana).toEqual([
      { start: 0, end: 1, reading: 'ひ' },
      { start: 1, end: 2, reading: 'にち' }
    ])
  })
  it('keeps a small kana or quotation mark in front of the first clock', async () => {
    expect(
      await parse('lrc', 'っ[01:26:33]て[01:26:50]海[01:26:99]\n「[01:27:12]風[01:28:01]\n@Ruby1=風,かぜ')
    ).toMatchObject([
      {
        text: 'って海',
        time: 86.33,
        words: [{ text: 'って', startTime: 86.33, endTime: 86.5 }, { text: '海' }]
      },
      { text: '「風', furigana: [{ reading: 'かぜ', start: 1, end: 2 }] }
    ])
  })
  it('keeps an overlapping parenthetical response on its own clock with rebased readings', async () => {
    const [line] = await parse(
      'lrc',
      '[00:01:00]海[00:03:00] [00:02:00]([00:02:10]風[00:04:00])\n@Ruby1=風,かぜ'
    )
    expect(line).toMatchObject({
      text: '海',
      time: 1,
      endTime: 3,
      backing: [
        {
          text: '風',
          time: 2,
          endTime: 4,
          words: [{ text: '風', startTime: 2.1, endTime: 4 }],
          furigana: [{ start: 0, end: 1, reading: 'かぜ' }]
        }
      ]
    })
    expect(line.furigana).toBeUndefined()
  })
  it('rejects unrelated inverted clocks', async () => {
    await expect(parse('lrc', '[00:02:00]海[00:01:00]風[00:04:00]')).rejects.toThrow()
  })
  it('does not split ordinary lyrics in parentheses', async () => {
    expect(await parse('lrc', '[00:01:00]海[00:02:00]([00:02:10]風[00:04:00])')).toMatchObject([
      { text: '海(風)' }
    ])
  })
  it.each(['txt', 'xml'])('reads the unquoted coordinates in the RLDATA extension as %s', async (ext) => {
    const cell = (i: number, word: string, time: string, ruby = '') =>
      '<RETSU x=' +
      i +
      '><timetag>' +
      time +
      '</timetag><word>' +
      word +
      '</word><ruby>' +
      ruby +
      '</ruby><sakurascript>ignored</sakurascript></RETSU>'
    const raw =
      '<RLDATA><GYO y=1>' +
      cell(1, '海', '[00:01:25]', 'うみ＋') +
      cell(2, '風', '', 'かぜ') +
      cell(3, 'nil', '[00:01:75]') +
      cell(4, '光', '[00:02:00]') +
      cell(5, '\\n', '[00:02:50]') +
      '</GYO></RLDATA>'
    expect(await parse(ext, raw)).toMatchObject([
      {
        text: '海風光',
        time: 1.25,
        endTime: 2.5,
        furigana: [{ start: 0, end: 2, reading: 'うみかぜ' }],
        words: [
          { text: '海風', endTime: 1.75 },
          { text: '光', startTime: 2 }
        ]
      }
    ])
  })
  it.each(['json', 'txt'])('reads JSON with the exporter’s trailing commas as %s', async (ext) => {
    const raw =
      '[{"line":[{"start":1.25,"end":1.65,"text":"海","ruby":"うみ"},{"start":1.75,"end":2.50,"text":"風","ruby":"かぜ"},]},]'
    expect(await parse(ext, raw)).toMatchObject([
      {
        text: '海風',
        time: 1.25,
        endTime: 2.5,
        words: [{ endTime: 1.65 }, { startTime: 1.75 }],
        furigana: [
          { start: 0, end: 1, reading: 'うみ' },
          { start: 1, end: 2, reading: 'かぜ' }
        ]
      }
    ])
  })
  it('rejects numeric overflow or invalid JSON cells', async () => {
    await expect(
      parse('json', '[{"line":[{"start":1,"end":Infinity,"text":"海","ruby":"うみ"}]}]')
    ).rejects.toThrow()
  })
  it('keeps HTML readings separate, ignores scripts, and invents no times', async () => {
    const raw =
      '<!DOCTYPE html><html><body><div><p>青い<ruby>海<rt>うみ</rt></ruby><script>discard</script></p><p>風</p></div></body></html>'
    expect(await parse('html', raw)).toMatchObject([
      { text: '青い海', time: -1, words: [], furigana: [{ start: 2, end: 3, reading: 'うみ' }] },
      { text: '風', time: -1 }
    ])
  })
})

describe('JoyHack Rec', () => {
  const head = '<version>2.1.0\n<timeCodeFix>-00:00:15\n<clear>\t<time>00:00:00\t00:09:03\n'
  it('handles 60 fps, carry, offset, rests, ruby and untimed draft lines', async () => {
    const raw =
      head + '海<ruby>うみ<color>FFFFFF\t\t風\t<time>00:10:15\t00:10:30\t00:10:60\t00:11:15\n光\t<time>\t'
    expect(await parse('txt', raw)).toMatchObject([
      {
        text: '海風',
        time: 10,
        endTime: 11,
        words: [
          { text: '海', startTime: 10, endTime: 10.25 },
          { text: '風', startTime: 10.75, endTime: 11 }
        ],
        furigana: [{ start: 0, end: 1, reading: 'うみ' }],
        after: ['光']
      }
    ])
  })
  it('supports a completely untimed draft', async () => {
    expect(await parse('txt', head + '海\t風\t<time>\t\t')).toMatchObject([{ text: '海風', time: -1 }])
  })
  it.each(['00:61:02', '00:10:61', '00:05:00\t00:04:00', '00:05:00\t00:06:00\t00:07:00'])(
    'rejects malformed timing %s',
    async (clocks) => {
      await expect(parse('txt', head + '海\t<time>' + clocks)).rejects.toThrow()
    }
  )
})

describe('EnCore! plain ELYR', () => {
  // Both artificial examples were independently imported with CreatePRO.
  const first = '1250:1600=\\AB \r\n1750:2500=CD\r\n3000:3000=/E\r\n3500:3500=F\r\n4600:4900=\\G'
  it.each(['elyr', 'txt'])('preserves spaces, rests and coincident ends in %s', async (ext) => {
    expect(await parse(ext, first)).toMatchObject([
      {
        text: 'AB CD',
        time: 1.25,
        endTime: 2.5,
        words: [
          { text: 'AB ', startTime: 1.25, endTime: 1.6 },
          { text: 'CD', startTime: 1.75, endTime: 2.5 }
        ]
      },
      {
        text: 'EF',
        time: 3,
        words: [
          { text: 'E', startTime: 3, endTime: 3 },
          { text: 'F', startTime: 3.5, endTime: 3.5 }
        ]
      },
      { text: 'G', time: 4.6, endTime: 4.9 }
    ])
  })
  it('keeps literal equals, underscores and overlapping lines', async () => {
    const raw =
      '0:0=/甲\n500:500= 乙 \n740:900=丙=丁\n910:950= \n1100:1200=\\_\n1300:1600=/光\n1500:1800=/風'
    expect(await parse('elyr', raw)).toMatchObject([
      { text: '甲 乙 丙=丁 ', time: 0, endTime: 0.95 },
      { text: '_', time: 1.1, endTime: 1.2 },
      { text: '光', time: 1.3, endTime: 1.6 },
      { text: '風', time: 1.5, endTime: 1.8 }
    ])
  })
  it.each(['500:100=/x', '300:600=/a\n100:400=b', '1:2=/', '1:2=/a\0b', 'x', '1:604800001=/a'])(
    'rejects invalid input %#',
    async (raw) => {
      await expect(parse('elyr', raw)).rejects.toThrow()
    }
  )
  it('finds a local ELYR sidecar without adding a provider suffix', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-elyr-'))
    writeFileSync(join(dir.path, 'test.ELYR'), first)
    expect(await sidecar(join(dir.path, 'test.flac'))).toMatchObject({ format: 'elyr' })
    expect(lyricExtensions).not.toContain('elyr')
    expect(songFileExtensions).not.toContain('pk3')
    expect(songFileExtensions).not.toContain('lyric')
  })
})

describe('PowerKaraoke timed text', () => {
  it.each([
    '00:01.250 00:01.670 Sea-\n00:01.750 00:02.500 side\\n',
    '1250\t1670\tSea-\n1750\t2500\tside\\n',
    '1.250   1.670 Sea-\n1.750   2.500 side\\n'
  ])('accepts full timing %#', async (raw) => {
    const data = await parse('txt', raw)
    expect(data).toMatchObject([
      {
        text: 'Seaside',
        time: 1.25,
        endTime: 2.5,
        words: [
          { text: 'Sea', endTime: 1.67 },
          { text: 'side', startTime: 1.75 }
        ]
      }
    ])
  })
  it.each(['00:01.250 海\n00:01.750 風\\n', '1250\t海\n1750\t風\\n', '1.250 海\n1.750 風\\n'])(
    'supports starts only %#',
    async (raw) => {
      expect(await parse('txt', raw)).toMatchObject([
        {
          text: '海 風',
          time: 1.25,
          endTime: undefined,
          words: [
            { text: '海 ', endTime: 1.75 },
            { text: '風', startTime: 1.75 }
          ]
        }
      ])
    }
  )
  it('does not steal ordinary numbered text', async () => {
    const l = await parse('txt', '1250 Sea\n1750 Side')
    expect(l.every((x) => x.time === -1)).toBe(true)
  })
})
