import { expect, it } from 'vitest'
import { zipSync } from 'fflate'
import { deflateSync } from 'node:zlib'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseLyric } from '../../src/core/lyrics'
import { decodeLyrics, readLyrics, sidecar } from '../../src/services/lyrics/localLyrics'
import { lyricExtensions } from '../../src/shared/lyricFiles'

const b = (v: string) => Buffer.from(v)
const pack = (name: string, content: string) => Buffer.from(zipSync({ [name]: b(content) }))
const json = (obj: unknown) => JSON.stringify(obj)
const i32 = (n: number) => {
  const value = Buffer.alloc(4)
  value.writeInt32LE(n)
  return value
}
const cat = (...chunks: (number | string | Buffer)[]) =>
  Buffer.concat(chunks.map((v) => (typeof v === 'number' ? i32(v) : typeof v === 'string' ? b(v) : v)))
const block = (v: string | Buffer) => cat(Buffer.byteLength(v), v)
const word = '山'
const mscx =
  '<museScore><Score><Division>480</Division><Staff id="1"><Measure><voice><Tempo><tempo>2</tempo></Tempo><Rest><durationType>half</durationType></Rest><Chord><durationType>quarter</durationType><Lyrics><text>山</text></Lyrics></Chord></voice></Measure></Staff></Score></museScore>'
const svNote = { onset: 1411200000, duration: 705600000 }
const ccs =
  '<Scenario><Unit Category="SingerSong"><Song><Tempo><Sound Clock="0" Tempo="120"/></Tempo><Score><Note Clock="5760" Duration="960" Lyric="山"/></Score></Song></Unit></Scenario>'
const vsqText =
  'DM:0000:[Master]\nPreMeasure=0\n[EventList]\n960=ID#1\n[ID#1]\nType=Anote\nLength=480\nLyricHandle=h#1\n[h#1]\nL0="山","a"'
const track = cat(
  Buffer.from([0, 255, 1, Buffer.byteLength(vsqText)]),
  vsqText,
  Buffer.from([0, 255, 47, 0])
)
const vsq = cat(
  Buffer.from('4d546864000000060001000101e04d54726b000000', 'hex'),
  Buffer.from([track.length]),
  track
)
const score = cat(0, 480, 68, 0, block('shan'), block(word), Buffer.alloc(1 + 5 * 4 + 4 + 38 + 8))
const dv = cat(
  'SHARPKEY',
  5,
  Buffer.alloc(36),
  1,
  0,
  12000,
  0,
  1,
  -3,
  4,
  4,
  1,
  0,
  block('voice'),
  Buffer.alloc(14),
  1,
  8640,
  480,
  block('verse'),
  block('singer'),
  0,
  1,
  score,
  Buffer.alloc(28)
)
const compressed = (value: number) =>
  value < 256 ? Buffer.from([1, value]) : Buffer.from([2, value & 255, value >> 8])
function tree(name: string, props: Record<string, Buffer | string | number>, ...children: Buffer[]) {
  const pairs = Object.entries(props).map(([k, v]) => {
    const value =
      typeof v === 'string' ? cat('\x05', v, '\0') : typeof v === 'number' ? cat('\x01', v) : cat('\x08', v)
    return cat(k, '\0', compressed(value.length), value)
  })
  return cat(name, '\0', compressed(pairs.length), ...pairs, compressed(children.length), ...children)
}
const plugin = tree(
  'StateInformation',
  {},
  tree(
    'Song',
    {},
    tree('Tempo', {}, tree('Sound', { Clock: 0, Tempo: 120 })),
    tree('Score', {}, tree('Note', { Clock: 1920, Duration: 960, Lyric: word }))
  )
)
const tssln = tree('TSSolution', {}, tree('Tracks', {}, tree('Track', { Type: 0, PluginData: plugin })))
const kfn = (flag: number) => {
  const ini = b('[Eff1]\nSync0=100,150\nText0=山')
  return cat('KFNBENDH\x01', -1, 1, block('Song.ini'), 1, ini.length, 0, ini.length, flag, ini)
}

const base64 = (v: string) => b(v).toString('base64')
const projects: [string, string | Buffer][] = [
  ['lrcwy', 'wy.dlrc(' + base64('[1000,500](0,500)山') + ')'],
  ['kdtx', '[00:01.000]<0,500>山'],
  ['ust', '[#SETTING]\nTempo=120\n[#0000]\nLength=960\nLyric=R\n[#0001]\nLength=480\nLyric=山'],
  [
    'ustx',
    'resolution: 480\ntempos: [{position: 0, bpm: 120}]\nvoice_parts:\n  - position: 960\n    notes:\n      - {position: 0, duration: 480, lyric: 山}'
  ],
  [
    'ufdata',
    json({
      formatVersion: 1,
      project: {
        tempos: [{ tickPosition: 0, bpm: 120 }],
        tracks: [{ notes: [{ tickOn: 960, tickOff: 1440, lyric: word }] }]
      }
    })
  ],
  ['vsq', vsq],
  [
    'vsqx',
    '<vsq4><masterTrack><preMeasure>1</preMeasure><tempo><t>0</t><v>12000</v></tempo></masterTrack><vsTrack><vsPart><t>1920</t><note><t>960</t><dur>480</dur><y>山</y></note></vsPart></vsTrack></vsq4>'
  ],
  [
    'vsqx',
    '<vsq3><masterTrack><tempo><posTick>0</posTick><bpm>12000</bpm></tempo></masterTrack><vsTrack><musicalPart><posTick>480</posTick><note><posTick>480</posTick><durTick>480</durTick><lyric>山</lyric></note></musicalPart></vsTrack></vsq3>'
  ],
  [
    'vpr',
    pack(
      'Project/sequence.json',
      json({
        masterTrack: { tempo: { events: [{ pos: 0, value: 12000 }] } },
        tracks: [{ parts: [{ pos: 480, notes: [{ pos: 480, duration: 480, lyric: word }] }] }]
      })
    )
  ],
  ['ccs', ccs],
  [
    'svp',
    json({
      time: { tempo: [{ position: 0, bpm: 120 }] },
      tracks: [{ mainGroup: { notes: [{ ...svNote, lyrics: word }] } }]
    }) + '\0'
  ],
  [
    's5p',
    json({
      tempo: [{ position: 0, beatPerMinute: 120 }],
      tracks: [{ notes: [{ ...svNote, lyric: word }] }]
    })
  ],
  [
    'ppsf',
    pack(
      'ppsf.json',
      json({
        ppsf: {
          project: {
            tempo: { const: 1200000 },
            dvl_track: [{ events: [{ pos: 960, length: 480, lyric: word }] }]
          }
        }
      })
    )
  ],
  ['mscx', mscx],
  ['mscz', pack('song.mscx', mscx)],
  ['dv', dv],
  ['tssln', tssln],
  ['hrc', deflateSync("haplayer.lrc('<1000,1500>','<山>','<500>');")],
  ['kbp', 'PAGEV2\nC/A/100/150/0/0/0\n山/          100/150/0\n'],
  ['kfn', kfn(0)]
]
it.each(projects)('imports the vocal clock of %s', async (ext, input) => {
  expect(lyricExtensions).not.toContain(ext)
  const data = await decodeLyrics(Buffer.from(input), ext)
  const rows = parseLyric(data.lyric)
  expect(rows).toMatchObject([{ time: 1, text: word, words: [{ text: word, startTime: 1, endTime: 1.5 }] }])
})

it('keeps repeated Happy Lyrics phrases and the matching translated track', async () => {
  const extra = base64(json({ content: [{ type: 1, lyricContent: [['up'], ['down']] }] }))
  const data = await decodeLyrics(
    b(
      "haplayer.lrc('<1000,1900><3000,3500>','山[风]','<400,500><200,300>');\nhaplayer.extra.lrc(" +
        extra +
        ');'
    ),
    'hrc'
  )
  expect(parseLyric(data.lyric, data.translation)).toMatchObject([
    { time: 1, text: '山风', sub: 'up' },
    { time: 3, text: '山风', sub: 'down' }
  ])
})

it('reads both tracks of line-synced WY files', async () => {
  const data = await decodeLyrics(
    b('wy.lrc(' + base64('[00:01]山') + ')\nwy.extra.lrc(' + base64('[00:01]Peak') + ')'),
    'lrcwy'
  )
  expect(parseLyric(data.lyric, data.translation)).toMatchObject([{ time: 1, text: '山', sub: 'Peak' }])
})

it('keeps a plain Lyricsfile and falls back if a richer optional track is invalid', async () => {
  const lyricsfile = 'version: "1.0"\nmetadata: {title: Test}\nplain: |\n  山\n  风'
  const data = await decodeLyrics(b(lyricsfile), 'yaml')
  expect(parseLyric(data.lyric).map((l) => l.text)).toEqual(['山', '风'])
  for (const optional of [lyricsfile, 'version: [broken']) {
    const payload = await decodeLyrics(
      b(json({ syncedLyrics: '[00:02]山风', lyricsfile: optional })),
      'json'
    )
    expect(parseLyric(payload.lyric)).toMatchObject([{ text: '山风', time: 2 }])
  }
})

it('does not collapse a duet, or change a repeated LRC start into an onset', async () => {
  const data = await decodeLyrics(b('[00:01]山\n[00:01]风\n[00:02][00:05]回声'), 'lrc')
  expect(parseLyric(data.lyric).map((l) => [l.time, l.text])).toEqual([
    [1, '山'],
    [1, '风'],
    [2, '回声'],
    [5, '回声']
  ])
})

it('retains absolute pickups and resolves nested sequential offsets', async () => {
  const xml =
    '<tt><body><div begin="3s" timeContainer="seq"><p dur="2s">山</p><p begin="1s" dur="2s">风</p></div></body></tt>'
  const data = await decodeLyrics(b(xml), 'ttml')
  expect(data.voices).toMatchObject([
    { time: 3, endTime: 5 },
    { time: 6, endTime: 8 }
  ])
})

it('does not change PJS tenths unless frame units are explicitly requested', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pjs-units-'))
  try {
    const file = join(dir, 'verse.pjs')
    await writeFile(file, '15,35,"hello"')
    expect(parseLyric((await readLyrics(file)).lyric)[0].time).toBe(1.5)
    expect(
      parseLyric((await readLyrics(file, undefined, { pjsFrames: true, fps: 25 })).lyric)[0].time
    ).toBe(0.6)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it.each([1, 1000])(
  'keeps JSON start_time and end_time in the same timebase (%i units/s)',
  async (scale) => {
    const data = await decodeLyrics(
      b(json([1, 4].map((t) => ({ start_time: t * scale, end_time: (t + 1.5) * scale, text: '风' })))),
      'json'
    )
    expect(parseLyric(data.lyric)).toMatchObject([
      { time: 1, endTime: 2.5 },
      { time: 4, endTime: 5.5 }
    ])
  }
)

it('reads the songbook in performance order including refrains', async () => {
  const data = await decodeLyrics(
    b(
      '<song><properties><verseOrder>v1 c1 c1</verseOrder></properties><lyrics><verse name="c1"><lines>风</lines></verse><verse name="v1"><lines>山</lines></verse></lyrics></song>'
    ),
    'xml'
  )
  expect(data.lyric).toBe('山\n风\n风')
})
it('keeps the Spotify syllable clock and line tail', async () => {
  const data = await decodeLyrics(
    b(
      json({
        lyrics: {
          syncType: 'SYLLABLE_SYNCED',
          lines: [
            {
              words: '山风',
              startTimeMs: '1000',
              endTimeMs: '2000',
              syllables: [
                { numChars: 1, startTimeMs: '1000' },
                { numChars: 1, startTimeMs: '1400' }
              ]
            }
          ]
        }
      })
    ),
    'json'
  )
  expect(parseLyric(data.lyric)[0]).toMatchObject({
    time: 1,
    endTime: 2,
    words: [
      { text: '山', endTime: 1.4 },
      { text: '风', startTime: 1.4, endTime: 2 }
    ]
  })
})

it('keeps native TTML syllables when a caption duration was set', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'rich-voice-'))
  try {
    const file = join(dir, 'song.ttml')
    await writeFile(
      file,
      '<tt><body><p begin="1s" end="3s"><span begin="1s" end="2s">风</span></p></body></tt>'
    )
    expect((await readLyrics(file, undefined, { holdSeconds: 5 })).voices).toMatchObject([
      { endTime: 3, words: [{ text: '风', endTime: 2 }] }
    ])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('integrates a tempo change during a note and keeps simultaneous parts', async () => {
  const data = await decodeLyrics(
    b(
      json({
        project: {
          tempos: [
            { tickPosition: 0, bpm: 120 },
            { tickPosition: 240, bpm: 60 }
          ],
          tracks: ['东', '西'].map((lyric) => ({ notes: [{ tickOn: 0, tickOff: 480, lyric }] }))
        }
      })
    ),
    'ufdata'
  )
  expect(parseLyric(data.lyric)).toMatchObject(
    ['东', '西'].map((text) => ({ text, time: 0, words: [{ endTime: 0.75 }] }))
  )
})

it.each([
  ['dv', dv.subarray(0, -2)],
  ['tssln', tssln.subarray(0, -3)],
  ['kfn', kfn(1)],
  ['mxl', pack('../x.txt', 'bad')],
  ['yaml', b('version: 1\nlines: &alias [*alias]')]
] as const)('rejects invalid or unavailable %s data', async (ext, buf) => {
  await expect(decodeLyrics(buf, ext)).rejects.toThrow()
})

it('reads a companion in the selected directory and refuses traversal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'song-import-'))
  try {
    const manifest = join(dir, 'test.kara.json')
    const save = (filename: string) => writeFile(manifest, json({ medias: [{ lyrics: [{ filename }] }] }))
    await writeFile(join(dir, 'verse.lrc'), '[00:01]山')
    await save('verse.lrc')
    expect((await sidecar(join(dir, 'test.flac')))?.lyric).toBe('[00:01]山')
    await save('../other.lrc')
    await expect(readLyrics(manifest)).rejects.toThrow('No local karaoke track')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
