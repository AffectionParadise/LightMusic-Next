import { describe, it, expect } from 'vitest'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { deflateSync, zstdCompressSync } from 'node:zlib'
import { zipSync } from 'fflate'
import { encode } from 'cbor2'
import { parseBuffer } from 'music-metadata'
import { fileLyrics } from '../../src/services/lyrics/embeddedLyrics'
import { parseLyric } from '../../src/core/lyrics'
import {
  readLyrics,
  decodeLyrics,
  sidecar,
  songFileExtensions
} from '../../src/services/lyrics/localLyrics'
import { lyricExtensions } from '../../src/shared/lyricFiles'
import type { LyricsData } from '../../src/services/lyrics/lyricFormats'

const b = (s: string) => Buffer.from(s)
const le = (n: number) => {
  const t = Buffer.alloc(4)
  t.writeInt32LE(n)
  return t
}
const be = (n: number) => {
  const t = Buffer.alloc(4)
  t.writeUInt32BE(n)
  return t
}
const byte = (...ns: number[]) => Buffer.from(ns)
const seq = (...items: (number | string | Buffer)[]) =>
  Buffer.concat(items.map((x) => (typeof x === 'number' ? le(x) : typeof x === 'string' ? b(x) : x)))
const pad = Buffer.alloc
const json = (a: unknown) => Buffer.from(JSON.stringify(a))
const zip = (name: string, a: unknown) => Buffer.from(zipSync({ [name]: json(a) }))
const lines = (d: LyricsData) =>
  parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((l) => !l.kind)
function varint(n: number): Buffer {
  return n < 128 ? byte(n) : seq(byte((n & 127) | 128), varint(n >>> 7))
}
const scalar = (k: number, val: number) => seq(varint(k * 8), varint(val))
const msg = (k: number, v: Buffer) => seq(varint(k * 8 + 2), varint(v.length), v)
const str = (s: string) => seq(varint(b(s).length), s)
const item = (k: string, v: number | string) => {
  const value = typeof v === 'number' ? seq(byte(1), v) : seq(byte(5), v, '\0')
  return seq(k, '\0', byte(1, value.length), value)
}
const node = (name: string, props: Buffer[], ...kids: Buffer[]) =>
  seq(name, '\0', byte(1, props.length), ...props, byte(1, kids.length), ...kids)
const voice = node(
  'StateInformation',
  [],
  node(
    'Song',
    [],
    node('Tempo', [], node('Sound', [item('Clock', 0), item('Tempo', 120)])),
    node('Score', [], node('Note', [item('Clock', 1920), item('Duration', 960), item('Lyric', '海')]))
  )
)
const svip = seq(
  str('SVIP'),
  str('7.0.0'),
  byte(0),
  1,
  -1,
  1,
  0,
  byte(5),
  1,
  str('SingingTool.Model.Note'),
  3,
  str('_startPos'),
  str('_widthPos'),
  str('_lyric'),
  byte(0, 0, 1, 8, 8),
  1,
  960,
  480,
  byte(6),
  2,
  str('海'),
  byte(11)
)
const svip3 = msg(
  6,
  seq(
    msg(1, b('type.googleapis.com/xstudio.proto.SingingTrack')),
    msg(
      2,
      msg(
        8,
        seq(scalar(3, 480), scalar(6, 1440), msg(8, seq(scalar(1, 480), scalar(2, 480), msg(4, b('海')))))
      )
    )
  )
)
const vxf = seq(
  'SMF2CLIP',
  be(0x3001e0),
  be(0xf0200000),
  pad(12),
  be(0x400000),
  be(0xd0100150),
  pad(2),
  '海',
  pad(7),
  be(0x4003c0),
  be(0x40903c01),
  pad(4),
  be(0x4001e0),
  be(0x40803c01),
  pad(4),
  be(0xf0210000),
  pad(12)
)
const marker = byte(10)
const mtp = seq(
  1,
  0,
  0,
  1,
  marker,
  2,
  1,
  marker,
  pad(80),
  marker,
  480,
  960,
  pad(520),
  1,
  marker,
  480,
  480,
  60,
  Buffer.from('海', 'utf16le'),
  pad(70),
  pad(32),
  marker
)
const chunk = (name: string, data: Buffer) => seq(name, data.length, data)
const vshp = chunk(
  'VSPD',
  seq(
    chunk('PRJP', pad(48)),
    chunk('ITMP', pad(292)),
    chunk(
      'ITMD',
      seq(chunk('Itmp', seq(0, 44100, pad(56))), chunk('Labl', seq(200, 300, pad(24), '海', pad(61))))
    )
  )
)
const tlp = {
  tempos: [{ pos: 0, bpm: 120 }],
  tracks: [{ parts: [{ pos: 480, notes: [{ pos: 480, dur: 480, lyric: '海' }] }] }]
}
const ace = {
  tempos: [{ position: 0, bpm: 120 }],
  tracks: [
    { patterns: [{ pos: 480, clipPos: 0, clipDur: 960, notes: [{ pos: 480, dur: 480, lyric: '海' }] }] }
  ]
}
const packed = zstdCompressSync(encode(ace))
const ccst =
  '<Track><Song><Tempo><Sound Clock="0" Tempo="120"/></Tempo><Score><Note Clock="1920" Duration="960" Lyric="海"/></Score></Song></Track>'
const cases: [string, Buffer][] = [
  ['ace', json({ tracks: [{ notes: [{ start_time: 1, end_time: 1.5, lyric: '海' }] }] })],
  ['acep', json({ version: 1000, content: zstdCompressSync(json(ace)).toString('base64') })],
  ['acet', seq('ACEP2', byte(1, 56, 0), 56, 0, packed.length, 0, pad(32), Buffer.from(packed))],
  [
    'aisp',
    seq(
      json({ tempo: [{ start_128: 0, tempo_float: 120 }] }),
      '\n',
      json({ tracks: [{ im: [{ s: 32, n: [{ s: 32, l: 32, ly: '海' }] }] }] })
    )
  ],
  ['ccst', b(ccst)],
  ['ds', json([{ offset: 1, text: '海', note_seq: 'C4 C4', note_slur: '0 1', note_dur: '0.25 0.25' }])],
  [
    'dspx',
    json({
      content: {
        timeline: { tempos: [{ pos: 0, value: 120 }] },
        tracks: [
          {
            clips: [
              {
                time: { pos: 960, clipStart: 240, clipLen: 900 },
                notes: [{ pos: 240, length: 480, lyric: '海' }]
              }
            ]
          }
        ]
      }
    })
  ],
  [
    'json',
    json({
      TrackList: [{ Type: 'Singing', NoteList: [{ StartPos: 960, Length: 480, Lyric: '海' }] }],
      SongTempoList: [{ Position: 0, BPM: 120 }]
    })
  ],
  ['mtp', mtp],
  ['nn', b('120 4 4 2 19 0 0 0 0 0\n1\n 海 hai 16 8 40 0 0 0 0 0 0 1,0 1,0')],
  [
    'ps_project',
    zip('config.json', {
      tracks: [
        {
          notes: [
            { word: '海', start_time: 1, end_time: 1.25 },
            { word: '海', start_time: 1.25, end_time: 1.5, grapheme_index: 1 }
          ]
        }
      ]
    })
  ],
  ['svip', svip],
  ['svip3', svip3],
  ['tlp', json(tlp)],
  ['tlpx', Buffer.from(encode(tlp))],
  ['tsmsln', node('MobileSongEditor', [], node('MobileSinger', [], node('ModileSingerData', [], voice)))],
  ['tssprj', voice],
  [
    'vfp',
    zip('project.json', {
      tempo: 120,
      trackBank: {
        a: {
          clipBank: {
            a: { startQuarter: 1, noteBank: { a: { ticks: 480, durationTicks: 480, name: '海' } } }
          }
        }
      }
    })
  ],
  ['vog', zip('chart.json', { bpm0: 120, utts: [{ notes: [{ on: 960, dur: 480, lyric: '海' }] }] })],
  [
    'vprx',
    zip('Project/sequence.json', {
      masterTrack: { tempo: { events: [{ pos: 0, value: 12000 }] } },
      tracks: [{ parts: [{ pos: 480, notes: [{ pos: 480, duration: 480, lyric: '海' }] }] }]
    })
  ],
  ['vshp', vshp],
  [
    'vspx',
    b(
      '<VocalSharpProject><Resolution>480</Resolution><NoteTrack><Note><pos>960</pos><duration>480</duration><lyric>海</lyric></Note></NoteTrack></VocalSharpProject>'
    )
  ],
  [
    'vvproj',
    json({ song: { tpqn: 480, tracks: { s: { notes: [{ position: 960, duration: 480, lyric: '海' }] } } } })
  ],
  ['vxf', vxf],
  [
    'xvsq',
    b(
      '<VsqFileEx><VsqTrack><VsqEvent><Clock>960</Clock><ID><Length>480</Length><LyricHandle><L0><Phrase>海</Phrase></L0></LyricHandle></ID></VsqEvent></VsqTrack></VsqFileEx>'
    )
  ],
  ['y77', json({ bpm: 120, notes: [{ start: 32, len: 16, lyric: '海' }] })]
]
describe('song project imports', () => {
  it.each(cases)('%s maps absolute lyric start and end', async (ext, data) => {
    expect(songFileExtensions).toContain(ext)
    const row = lines(await decodeLyrics(data, ext))
    expect(row).toMatchObject([{ text: '海', time: 1, words: [{ startTime: 1, endTime: 1.5 }] }])
  })
  it.each([
    'vxf',
    'mtp',
    'svip',
    'svip3',
    'vshp',
    'tsmsln',
    'tssprj',
    'tlpx',
    'vprx',
    'ps_project',
    'acep'
  ])('rejects truncated %s', async (ext) => {
    const buf = cases.find((r) => r[0] === ext)![1]
    await expect(decodeLyrics(buf.subarray(0, Math.floor(buf.length / 2)), ext)).rejects.toThrow()
  })
  it('keeps each sustained syllable across tempo changes', async () => {
    const data = await decodeLyrics(
      json({
        ...tlp,
        tempos: [
          { pos: 0, bpm: 120 },
          { pos: 1200, bpm: 60 }
        ]
      }),
      'tlp'
    )
    expect(lines(data)[0].words[0].endTime).toBe(1.75)
  })
})

function editor(key: number, value: string) {
  const field = (key: number, s: string) =>
    seq(be(key), be(s.length * 2), Buffer.from(s, 'utf16le').swap16())
  return seq(be(2), field(0, 'BONIFACI'), field(key, value))
}
const utf16 = (s: string) => Buffer.from(s + '\0', 'utf16le')
const vlText = seq(pad(16), utf16('海'))
const vl = seq('TEXT', vlText.length, vlText, 'SYNC', 16, 0, byte(0, 0, 255, 255), 100, 150)
const clj = {
  type: 'song-data',
  resolution: 480,
  frames: [{ offset: 900, events: [{ offset: 100, text: '海' }] }]
}
const more: [string, Buffer][] = [
  ['vl', seq('VL2\0', vl.length, vl)],
  ['kleproj', editor(8, '[00:01.00]海[00:01.50]')],
  ['kleproj', editor(3, '<1000>海<1500>')],
  ['jb', b('C4:海 1.00\nENDFILE 1.50')],
  ['xml', b('<vocals><vocal time="1" length="0.5" lyric="海+"/></vocals>')],
  ['json', json({ annotations: { annot: { lines: [{ time: [1, 1.5], text: '海' }] } } })],
  [
    'json',
    json({
      Content: [{ Type: 'Vocal', Lead: { Syllables: [{ StartTime: 1, EndTime: 1.5, Text: '海' }] } }]
    })
  ],
  ['json', json(clj)],
  [
    'edn',
    b('{:type "song-data" :resolution 480 :frames [{:offset 900 :events [{:text "海" :offset 100}]}]}')
  ],
  ['toml', b('sync_offset = 10\n[[lyrics]]\nsync = [90]\ntext = "海"')],
  ...['hum', 'krn'].map((ext): [string, Buffer] => [
    ext,
    b('**kern\t**text\n*MM120\t*\n2r\t.\n4c\t海\n*-\t*-')
  ])
]
describe('local timing and speaker information', () => {
  it.each(more)('%s #%# imports a one-second cue', async (ext, raw) => {
    const rows = lines(await decodeLyrics(raw, ext))
    expect(rows).toMatchObject([{ text: '海', time: 1 }])
    if (!['toml', 'edn'].includes(ext) && !raw.equals(json(clj))) expect(rows[0].endTime).toBe(1.5)
  })
  it('retains a translation, pronunciation and backing line by LRCN ID', async () => {
    const raw =
      '[Lyrics Next]\n[1,2,v1,L1]<1,2>海\n[x-bg]<1.2,1.6>啊\n[translate:format@LRCN Trans]\n[L1]Sea\n[transliteration:format@LRCN Trans]\n[L1]hai'
    const d = await decodeLyrics(b(raw), 'lrcn')
    expect(lines(d)[0]).toMatchObject({
      time: 1,
      endTime: 2,
      agent: 'v1',
      sub: 'Sea',
      roman: 'hai',
      backing: [{ text: '啊', time: 1.2 }]
    })
  })
  it('keeps ordinary pipes and repeated timestamps independent of StepMania', async () => {
    const d = await decodeLyrics(b('[00:01.00][00:03.00]A|B'), 'lrc')
    expect(lines(d).map((l) => [l.time, l.text])).toEqual([
      [1, 'A|B'],
      [3, 'A|B']
    ])
    expect(lines(await decodeLyrics(b('[COLOR:0xffffff]\n[00:01.00]A|B'), 'lrc'))[0].text).toBe('A\nB')
  })
  it('reads a WM/Lyrics_Synchronised binary descriptor through the ASF reader', async () => {
    const hex = (s: string) => Buffer.from(s, 'hex')
    const body = seq(utf16('海'), 1000, utf16('风'), 1500)
    const name = utf16('WM/Lyrics_Synchronised'),
      val = seq(byte(2, 1, 0, 0), body.length, pad(2), body)
    const payload = seq(byte(1, 0, name.length, 0), name, byte(1, 0, val.length, 0), val)
    const ext = seq(hex('40a4d0d207e3d21197f000a0c95ea850'), payload.length + 24, 0, payload)
    const header = seq(hex('3026b2758e66cf11a6d900aa0062ce6c'), ext.length + 30, 0, 1, byte(1, 2), ext)
    const meta = await parseBuffer(header, 'audio/x-ms-wma')
    const lyric = await fileLyrics('test.wma', meta)
    expect(parseLyric(lyric ?? '')[0]).toMatchObject({
      time: 1,
      text: '海风',
      words: [{ startTime: 1, endTime: 1.5 }, { startTime: 1.5 }]
    })
  })
  it.each([
    ['edn', '#=(print 1)'],
    ['toml', '[[lyrics]]\nsync = [1]\ntext = "a b"'],
    ['jams', '{"annotations":[]}'],
    ['kleproj', 'bad'],
    ['gp4', 'invalid'],
    ['gpx', 'BCFZ']
  ])('rejects unsupported %s content', async (ext, raw) => {
    await expect(decodeLyrics(b(raw), ext)).rejects.toThrow()
  })
})

function midi(track: string, sung: boolean) {
  const events = seq(
    byte(0, 255, 3, track.length),
    track,
    byte(0x87, 64, 144, 60, 64),
    sung ? seq(byte(0, 255, 5, 3), '海') : pad(0),
    byte(0x83, 96, 128, 60, 0, 0, 255, 47, 0)
  )
  return seq('MThd', be(6), byte(0, 0, 0, 1, 1, 224), 'MTrk', be(events.length), events)
}
const ncnFiles = {
  MIDI_DATA: midi('PART GUITAR', false),
  LYRIC_DATA: b('t\na\nk\nb\nกิ'),
  CURSOR_DATA: byte(0, 0, 48, 0, 48, 0, 72, 0)
}
function container() {
  const tag = (x: string | number) => (typeof x === 'string' ? seq(byte(6, x.length), x) : seq(byte(4), x))
  const header = seq('.SFDS', pad(45)),
    data = [header],
    table: Buffer[] = []
  let pos = header.length
  for (const [name, source] of Object.entries(ncnFiles)) {
    const buf = deflateSync(source)
    table.push(
      seq(
        'SFDS',
        tag(name),
        tag(source.length),
        tag(0),
        tag(pos),
        tag(pos + buf.length),
        tag(0),
        tag(0),
        pad(16),
        tag(0),
        tag(0)
      )
    )
    pos += buf.length
    data.push(buf)
  }
  header.writeBigUInt64LE(BigInt(pos), 34)
  header.writeBigUInt64LE(BigInt(pos + Buffer.concat(table).length), 42)
  return Buffer.concat([...data, ...table])
}
describe('companion files and local selection', () => {
  it('joins NCN, Thai combining marks and the EMK container on the MIDI clock', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-ncn-'))
    const path = join(dir.path, 'x.')
    writeFileSync(path + 'mid', ncnFiles.MIDI_DATA)
    writeFileSync(path + 'lyr', ncnFiles.LYRIC_DATA)
    await expect(readLyrics(path + 'lyr')).rejects.toThrow()
    writeFileSync(path + 'cur', ncnFiles.CURSOR_DATA)
    writeFileSync(path + 'emk', container())
    for (const ext of ['mid', 'lyr', 'cur', 'emk']) {
      expect(lines(await readLyrics(path + ext))).toMatchObject([
        { time: 1, text: 'กิ', words: [{ startTime: 1, endTime: 1.5 }] }
      ])
    }
  })
  it('pairs Vocal Rhythm notes exactly and groups game vocal lyrics', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-game-'))
    const path = join(dir.path, 'x.')
    writeFileSync(path + 'mid', ncnFiles.MIDI_DATA)
    writeFileSync(path + 'txt', 'midi = G1\n60 海')
    const expected = [{ time: 1, text: '海', words: [{ startTime: 1, endTime: 1.5 }] }]
    expect(lines(await readLyrics(path + 'txt'))).toMatchObject(expected)
    for (const tr of ['PART VOCALS', 'HARM1'])
      expect(lines(await decodeLyrics(midi(tr, true), 'mid'))).toMatchObject(expected)
    writeFileSync(path + 'txt', 'midi = G1\n60 海\n61 风')
    await expect(readLyrics(path + 'txt')).rejects.toThrow()
  })
  it('prefers word timing, ignores nearby databases and keeps download formats separate', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-track-'))
    const path = join(dir.path, 'x.')
    writeFileSync(path + 'toml', '[[lyrics]]\nsync=[100]\ntext="skip"')
    writeFileSync(path + 'sqlite', pad(80))
    expect(await sidecar(path + 'mp3')).toBeUndefined()
    writeFileSync(path + 'lrc', '[00:01]text')
    writeFileSync(path + 'lrcn', '[Lyrics Next]\n[1,2,v1,L1]<1,2>海')
    expect((await sidecar(path + 'mp3'))?.format).toBe('lrcn')
    for (const ext of ['toml', 'sqlite', 'vl', 'lrcn', 'sxf', 'mdb', 'pro4'])
      expect(lyricExtensions).not.toContain(ext)
  })
})

const powerField = (s: string) => seq(byte(b(s).length), s)
const slides = [13, 5, 23, 2, 1, 1, 1, 13, 5].reduceRight((p, k) => msg(k, p), b('{\\rtf1 Sea}'))
const books: [string, Buffer, string][] = [
  ['onsong', b('Title\nAuthor\n[C]海'), '海'],
  ['songpro', b('!title Demo\n# Verse\n[C]海'), '海'],
  ['tex', b('\\beginsong{T}\n\\beginverse\n\\[C]海\n\\endverse\n\\endsong'), '海'],
  ['usr', b('[File]\nWords=海/n风'), '海\n风'],
  ['bin', b('[File]\nWords=海'), '海'],
  ['sng', b('<song><verses><verse>海</verse></verses></song>'), '海'],
  ['sng', b('#Title=Song\n---\nVerse 1\n海'), '海'],
  ['song', b('<Song><Text>海</Text></Song>'), '海'],
  ['song', seq(...['TITLE', 'Demo', 'PART', '海'].map(powerField)), '海'],
  ['foil', b('<strophen><strophe><text_>海</text_></strophe></strophen>'), '海'],
  ['ppl', b('<songtext><part><slide><line>海</line></slide></part></songtext>'), '海'],
  ['xml', b('<SongLyrics><Verse>海</Verse></SongLyrics>'), '海'],
  ['xml', b('<Item><Title1>Song</Title1><Contents>海</Contents></Item>'), '海'],
  ['xml', b('<Text1><Text>海</Text></Text1>'), '海'],
  ['json', json({ Songs: [{ Text: 'Demo', Verses: [{ Text: '海' }] }] }), '海'],
  ['txt', b('#T\nDemo\n#1\n海\n#A\nAuthor'), '海'],
  ['rtf', b('{\\rtf1{\\info Songs of Fellowship}{\\fonttbl ignored}Sea\\par Wind}'), 'Sea\nWind'],
  ['pro', slides, 'Sea'],
  ['nwctxt', b('!NoteWorthyComposer(2.75)\n|Lyric1|Text:"Blue sky"'), 'Blue sky']
]
function db(sql: string) {
  const d = new DatabaseSync(':memory:')
  try {
    d.exec(sql)
    return Buffer.from(d.serialize())
  } finally {
    d.close()
  }
}
describe('songbooks, presentations and lyrics in scores', () => {
  it.each(books)('%s #%# reads song content only', async (ext, raw, text) => {
    expect(songFileExtensions).toContain(ext)
    const d = await decodeLyrics(raw, ext)
    expect(d.lyric).toBe(text)
  })
  it('aligns unambiguous NWC syllables after a rest', async () => {
    const raw =
      '!NoteWorthyComposer(2.75)\n|AddStaff|Name:"Song"\n|Lyric1|Text:"海"\n|Tempo|Tempo:120\n|Rest|Dur:Half\n|Note|Dur:4th|Pos:0'
    expect(lines(await decodeLyrics(b(raw), 'nwctxt'))).toMatchObject([
      { text: '海', time: 1, endTime: 1.5 }
    ])
  })
  it('selects exactly one song and only saves that song across book formats', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-book-'))
    const files: [string, Buffer][] = [
      [
        'sqlite',
        db(
          "CREATE TABLE songs(id INTEGER,title TEXT,lyrics TEXT);INSERT INTO songs VALUES(1,'A','<song><verse>甲</verse></song>'),(2,'B','<song><verse>乙</verse></song>')"
        )
      ],
      ['csv', b('TITLE,LYRICS\nA,甲\nB,乙')],
      [
        'json',
        json({
          Songs: [
            { Text: 'A', Verses: [{ Text: '甲' }] },
            { Text: 'B', Verses: [{ Text: '乙' }] }
          ]
        })
      ],
      [
        'xml',
        b(
          '<root><Item><Title1>A</Title1><Contents>甲</Contents></Item><Item><Title1>B</Title1><Contents>乙</Contents></Item></root>'
        )
      ],
      [
        'tex',
        b(
          '\\beginsong{A}\\beginverse 甲\\endverse\\endsong\n\\beginsong{B}\\beginverse 乙\\endverse\\endsong'
        )
      ]
    ]
    for (const [ext, bytes] of files) {
      const file = join(dir.path, 'songs.' + ext)
      writeFileSync(file, bytes)
      await expect(readLyrics(file)).rejects.toThrow()
      await expect(readLyrics(file, undefined, {}, 'C')).rejects.toThrow()
      expect(await readLyrics(file, undefined, {}, 'b')).toMatchObject({ lyric: '乙', sourceText: '乙' })
    }
  })
  it('pairs EasyWorship tables and rejects unsupported data sources', async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-ews-'))
    const file = join(dir.path, 'Songs.db')
    writeFileSync(file, db("CREATE TABLE song(title TEXT);INSERT INTO song VALUES('T')"))
    writeFileSync(
      join(dir.path, 'SongWords.db'),
      db("CREATE TABLE word(song_id INTEGER,words TEXT);INSERT INTO word VALUES(1,'海')")
    )
    expect((await readLyrics(file)).lyric).toBe('海')
    writeFileSync(file, db("CREATE VIEW songs AS SELECT 1 id, 'T' title,'<verse>海</verse>' lyrics"))
    await expect(readLyrics(file)).rejects.toThrow('Unsupported database schema')
  })
})

describe('alternate dialects', () => {
  it.each([
    ['QRC', '[1000,800]'],
    ['Lyricify Syllable', '[4]']
  ])('reads %s duration tags as milliseconds in Lyrics Next', async (marker, label) => {
    const row = lines(
      await decodeLyrics(
        b(
          '[Lyrics Next]\n[lyrics: format@' +
            marker +
            ']\n' +
            label +
            '海(1000,500)风(1500,300)\n[translate: format@LRC]\n[00:01.000]Wind'
        ),
        'lrcn'
      )
    )
    expect(row).toMatchObject([
      {
        time: 1,
        endTime: 1.8,
        text: '海风',
        sub: 'Wind',
        words: [
          { startTime: 1, endTime: 1.5 },
          { startTime: 1.5, endTime: 1.8 }
        ]
      }
    ])
  })
  it.each([
    ['kra', '[00:01:00]海(うみ)[00:01:50]'],
    ['txt', '{海|[00:01:00]う[00:01:25]み}[00:01:50]'],
    ['lrc', '[00:01:00]\\s[4]海[00:01:50]\\e\n@Ruby1=海,うみ']
  ])('preserves readings and removes controls in %s', async (ext, raw) => {
    expect(lines(await decodeLyrics(b(raw), ext))).toMatchObject([
      { text: '海', time: 1, endTime: 1.5, furigana: [{ start: 0, end: 1, reading: 'うみ' }] }
    ])
  })
})

describe('vocal roles and pronunciations', () => {
  it('resolves simultaneous SXF singers, background roles and untimed text', async () => {
    const data = await decodeLyrics(
      json({
        meta: { singers: [{ id: 'c', role: 'background' }] },
        lyrics: [
          { text: 'Song' },
          { text: 'Sea', start: 1000, end: 2000, singer: ['a', 'b'] },
          { text: 'Wind', start: 1200, end: 1700, singer: 'c' }
        ]
      }),
      'sxf'
    )
    expect(lines(data)).toMatchObject([
      { time: 1, before: ['Song'], text: 'Sea', agent: 'a, b', backing: [{ text: 'Wind', time: 1.2 }] }
    ])
    const plain = await decodeLyrics(
      json({ meta: {}, lyrics: [{ text: 'Sea', translations: [{ lang: 'zh', text: '海' }] }] }),
      'sxf'
    )
    expect(lines(plain)).toMatchObject([{ time: -1, text: 'Sea', sub: '海' }])
  })
  it('preserves a reading while joining consecutive melisma notes', async () => {
    const doc = {
      tempos: [{ pos: 0, bpm: 120 }],
      tracks: [
        {
          parts: [
            {
              pos: 960,
              notes: [
                { pos: 0, dur: 240, lyric: '海', pronunciation: 'hai' },
                { pos: 240, dur: 240, lyric: '+' }
              ]
            }
          ]
        }
      ]
    }
    expect(lines(await decodeLyrics(json(doc), 'tlp'))).toMatchObject([
      { text: '海', time: 1, roman: 'hai', words: [{ startTime: 1, endTime: 1.5 }] }
    ])
  })
})

it('handles FoFiX text events, including a silent sustain, without stage commands', async () => {
  const tr = seq(
    byte(0, 255, 3, 11),
    'PART VOCALS',
    byte(0, 255, 1, 5),
    '[off]',
    byte(0, 255, 1, 3),
    '海',
    byte(0, 144, 60, 64, 0x83, 96, 128, 60, 0, 0, 255, 1, 1),
    '+',
    byte(0, 144, 62, 64, 0x83, 96, 128, 62, 0, 0, 255, 47, 0)
  )
  const file = seq('MThd', be(6), byte(0, 0, 0, 1, 1, 224), 'MTrk', be(tr.length), tr)
  expect(lines(await decodeLyrics(file, 'mid'))).toMatchObject([{ text: '海', time: 0, endTime: 1 }])
})
it('rejects partial and mismatched Jamendo sidecars before the caption fallback', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'lm-word-'))
  const path = join(dir.path, 'x.')
  writeFileSync(path + 'csv', 'word_start,word_end,line_end\n1,1.5,nan\n1.5,2,2')
  writeFileSync(path + 'words.txt', 'Sea')
  await expect(readLyrics(path + 'csv')).rejects.toThrow('Unpaired timestamps')
  writeFileSync(path + 'words.txt', 'Sea\nWind')
  writeFileSync(path + 'csv', 'word_start,word_end,line_end\n1,1.5,nan\n1.5,2,nan')
  await expect(readLyrics(path + 'csv')).rejects.toThrow('Incomplete final word group')
})
it('limits Ruby to the requested repetition', async () => {
  const d = await decodeLyrics(
    b('[00:01:00]海[00:02:00]\n[00:03:00]海[00:04:00]\n@Ruby1=海,うみ,[00:02:50],[00:04:50]'),
    'kra'
  )
  expect(lines(d)[0].furigana).toBeUndefined()
  expect(lines(d)[1].furigana?.[0].reading).toBe('うみ')
})
