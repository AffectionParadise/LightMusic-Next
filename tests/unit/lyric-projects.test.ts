import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, describe, expect } from 'vitest'
import { parseLyric } from '../../src/core/lyrics'
import {
  readLyrics,
  decodeLyrics,
  sidecar,
  songFileExtensions
} from '../../src/services/lyrics/localLyrics'
import { lyricExtensions, songExtensions } from '../../src/shared/lyricFiles'

const rowData = async (ext: string, bytes: string | Buffer) => {
  const d = await decodeLyrics(typeof bytes === 'string' ? Buffer.from(bytes) : bytes, ext)
  return parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((l) => !l.kind)
}
function u32(n: number) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n)
  return b
}
const bytes = (...parts: (number | string | Buffer)[]) =>
  Buffer.concat(
    parts.map((p) => (typeof p === 'number' ? u32(p) : typeof p === 'string' ? Buffer.from(p) : p))
  )

function pkChar(ch: string, stamp?: number, end = false, auto = false, event = false) {
  const t = Buffer.alloc(8)
  if (stamp != null) t.writeDoubleLE(stamp)
  return bytes(
    event ? 288 : 32,
    Buffer.alloc(1),
    stamp == null ? 0 : bytes(1, t, end ? 1 : 0),
    event ? bytes(1, Buffer.alloc(1044)) : 0,
    ch.charCodeAt(0),
    Number(auto),
    Buffer.alloc(1),
    3
  )
}
const pk2 = (...rows: Buffer[]) => bytes(11, rows.length, ...rows)
describe('PowerKaraoke v11', () => {
  it('joins soft wraps, preserves authored lines and accepts a timed presentation boundary', async () => {
    const file = pk2(
      pkChar('海', 1.2345),
      pkChar('\n', undefined, false, true),
      pkChar('风'),
      pkChar(' ', 1.8, true),
      pkChar('声', 1.8),
      pkChar('\n'),
      pkChar(' ', 2.255, true, false, true),
      pkChar('光', 4),
      pkChar('\n', 5, true)
    )
    expect(await rowData('pk2', file)).toMatchObject([
      {
        text: '海风 声',
        time: 1.235,
        endTime: 2.255,
        words: [
          { text: '海风 ', startTime: 1.235, endTime: 1.8 },
          { text: '声', startTime: 1.8, endTime: 2.255 }
        ]
      },
      { text: '光', time: 4, endTime: 5 }
    ])
  })
  it('reads the ANSI record variant without parsing an attached media path', async () => {
    const a = pkChar('A', 0)
    const file = bytes(
      11,
      2,
      a.subarray(0, -5),
      Buffer.from([1, 65]),
      3,
      pkChar('\n', 2, true),
      'unrelated/audio.mp3'
    )
    expect(await rowData('pk2', file)).toMatchObject([{ text: 'A', time: 0, endTime: 2 }])
  })
  it.each([
    pk2(pkChar('海', 2), pkChar('\n', 1, true)),
    pk2(pkChar('海', NaN)),
    pk2(pkChar('海', 1)).subarray(0, -1),
    bytes(11, 999999),
    pk2(pkChar('海')),
    bytes(10, 1, pkChar('风', 1)),
    bytes('PK3 ', 1, Buffer.alloc(48))
  ])('rejects an unsupported or corrupt record %#', async (b) => {
    await expect(rowData('pk2', b)).rejects.toThrow()
  })
})

function rlf(ticks = [0, 125, 210, 0, 300, 0, 475, 0]) {
  const strings = (...values: string[]) =>
    Buffer.concat(
      values.map((s) => {
        const data = Buffer.from(s + '\0', 'ascii')
        return bytes(0x55aa0000, data.length, data)
      })
    )
  const entries: [string, number, number, number, Buffer][] = [
    ['mojitan', 2, 2, 3, strings('\x11$6D77', 'B', '\x11$98A8', 'C', '\n', '\n')],
    ['mojisu', 4, 2, 0, bytes(2, 2)],
    ['t_jikan', 4, 4, 2, bytes(...ticks)],
    ['sakura_yomi', 2, 4, 2, strings('kai', 'fuu', '', '', '', '', '', '')],
    ['sakura_script', 2, 1, 0, strings('should never display')]
  ]
  const dir = Buffer.alloc(64 * entries.length)
  const blocks: Buffer[] = []
  let offset = 0
  entries.forEach(([name, kind, cols, rows, data], i) => {
    const p = 64 * i
    dir.writeUInt32LE(offset, p)
    dir.writeUInt32LE(offset + name.length + 1, p + 4)
    dir.writeUInt16LE(kind, p + 16)
    dir.writeUInt32LE(cols, p + 24)
    dir.writeUInt32LE(rows, p + 28)
    dir.writeUInt32LE(cols * (rows || 1) * 4, p + 40)
    blocks.push(bytes(name + '\0', data))
    offset += blocks.at(-1)!.length
  })
  return bytes('hspv', 0x1000, entries.length, 16 + dir.length, dir, ...blocks)
}
describe('RhythmicaLyrics storage', () => {
  it('decodes the two different array orders, the zero sentinel and character annotations', async () => {
    expect(await rowData('rlf', rlf([1, 125, 210, 0, 300, 0, 475, 0]))).toMatchObject([
      {
        time: 0,
        endTime: 2.1,
        text: '海風',
        words: [
          { text: '海', startTime: 0, endTime: 1.25 },
          { text: '風', startTime: 1.25, endTime: 2.1 }
        ],
        furigana: [
          { start: 0, end: 1, reading: 'kai' },
          { start: 1, end: 2, reading: 'fuu' }
        ]
      },
      { time: 3, endTime: 4.75, text: 'BC' }
    ])
  })
  it('reads the raw SUB gap before Shift_JIS decoding, preserving the rest', async () => {
    const data = rlf([1, 125, 210, 0, 300, 0, 475, 0])
    const pos = data.indexOf('\x11$98A8')
    data.set([0x1a, 0], pos)
    const [line] = await rowData('rlf', data)
    expect(line).toMatchObject({ text: '海', time: 0, endTime: 1.25, words: [{ endTime: 1.25 }] })
    data[pos] = 0x1b
    await expect(rowData('rlf', data)).rejects.toThrow()
  })
  it('keeps unfinished lyrics untimed', async () => {
    expect(await rowData('rlf', rlf(Array(8).fill(0)))).toMatchObject([
      { text: '海風', time: -1 },
      { text: 'BC', time: -1 }
    ])
  })
  it.each([0, 4, 8, 12, 16, 20, 40, 56, 16 + 64 * 5 + 8])(
    'rejects malformed storage at byte %i',
    async (pos) => {
      const data = rlf()
      data.writeUInt32LE(0xffffffff, pos)
      await expect(rowData('rlf', data)).rejects.toThrow()
    }
  )
  it('never imports generic HSP variable dumps', async () => {
    const data = rlf()
    data.write('another', data.indexOf('mojitan'))
    await expect(rowData('rlf', data)).rejects.toThrow()
  })
})
describe('Sakura and checked time tags', () => {
  it.each([
    String.raw`[00:01:25]\__w[clear]\s[101]海\__w[250]\s[2]\__w[500]风\__w[1250]\e`,
    String.raw`[00:01:25]\s[1]海\_w[250]\![raise,ignored]\_w[250]风\_w[750]\e`,
    '[1|00:01:25]海[2|00:01:75]风[00:02:50]'
  ])('recovers independent words from variant %#', async (raw) => {
    expect(await rowData('txt', raw)).toMatchObject([
      {
        text: '海风',
        time: 1.25,
        endTime: 2.5,
        words: [
          { startTime: 1.25, endTime: 1.75 },
          { startTime: 1.75, endTime: 2.5 }
        ]
      }
    ])
  })
  it('rejects an absolute wait that goes backwards', async () => {
    await expect(rowData('txt', String.raw`[00:00:00]\__w[clear]海\__w[400]风\__w[10]`)).rejects.toThrow()
  })
})
describe('LRCv2', () => {
  it('pairs syllables on one or multiple physical lines and ignores chord labels', async () => {
    const raw =
      '[lrc version:2.0]\n<00:01.00><ch:G>海</ch></00:01.25><00:01.25>风</00:02.00><br><00:03.00>光<br></00:04.00>'
    const expected = [
      {
        time: 1,
        text: '海风',
        endTime: 2,
        words: [
          { text: '海', endTime: 1.25 },
          { text: '风', startTime: 1.25, endTime: 2 }
        ]
      },
      { time: 3, text: '光', endTime: 4 }
    ]
    for (const ext of ['lrc2', 'lrc', 'txt']) expect(await rowData(ext, raw)).toMatchObject(expected)
  })
  it('keeps duplicate onsets and drops explanations, links and inverted ends', async () => {
    const raw =
      '<00:01.00><s:A><m>海<br></m:explanation<br>more>\n<00:01.00><s:B>风<00:01.25></s:B>\n<00:03.00>光<br></00:02.00>\n<00:04.00><c:Outro>'
    expect(await rowData('lrc2', raw)).toMatchObject([
      { text: '海', agent: 'A', time: 1 },
      { text: '风', agent: 'B', time: 1, endTime: 1.25 },
      { text: '光', time: 3, endTime: undefined }
    ])
  })
  it('keeps text after an inline gloss and does not mark a line as one long word', async () => {
    const data = await rowData('lrc2', '<00:01.00><m>Blue</m:a color> sea<br></00:02.50>')
    expect(data).toMatchObject([{ time: 1, endTime: 2.5, text: 'Blue sea', words: [] }])
  })
  it('preserves inline translations and phonetic tracks', async () => {
    const data = await rowData('lrc2', '<00:02.00><t:zho:eng>海</t:Sea><tp:Hani:Latn>hai</tp>')
    expect(data).toMatchObject([{ time: 2, text: '海', sub: 'Sea', roman: 'hai' }])
  })
  it('does not treat standard enhanced LRC as draft syntax', async () => {
    expect(await rowData('lrc', '[00:01.00]<00:01.00>海<00:01.50>风<00:02.00>')).toMatchObject([
      { time: 1, text: '海风' }
    ])
  })
  it('rejects metadata without lyrics', async () => {
    await expect(rowData('lrc2', '[lrc:2.0]\n<c:Intro>\n<00:01.00></c>')).rejects.toThrow()
  })
  it('limits project access to manual selection and keeps download suffixes unchanged', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-project-'))
    const path = join(dir.path, 'song.')
    for (const ext of ['rlf', 'pk2', 'lrc2']) {
      expect(songFileExtensions).toContain(ext)
      expect(lyricExtensions).not.toContain(ext)
    }
    expect(songExtensions).not.toContain('rlf')
    expect(songExtensions).not.toContain('pk2')
    writeFileSync(path + 'pk2', pk2(pkChar('A', 1), pkChar('\n', 2, true)))
    writeFileSync(path + 'rlf', rlf())
    expect(await sidecar(path + 'flac')).toBeUndefined()
    for (const ext of ['pk2', 'rlf']) {
      const d = await readLyrics(path + ext)
      expect(d.sourceText).toBe(d.lyric)
    }
    writeFileSync(path + 'lrc2', '<00:01.00>海</00:01.25><00:01.25>风</00:02.00>')
    expect((await sidecar(path + 'flac'))?.format).toBe('lrc2')
  })
})
