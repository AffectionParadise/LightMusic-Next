// Local, synthetic inputs for docs/reports/lyric-format-landscape.md.
// Run with --check to verify the expected lyric, timings and attachments.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { createServer } from 'vite'

const lrcn = [
  '[Lyrics Next]',
  '[version:2.3]',
  '[timing:word]',
  '[agent:person@v1]',
  '[lyrics: format@Lyrics Next]',
  '[1.250,2.500,v1,L1]<1.250,1.750>Blue <1.750,2.500>sky'
].join('\n')
const sxf = JSON.stringify({
  version: '1.0',
  meta: { title: 'Probe', artist: 'Sample', lang: 'en' },
  lyrics: [
    {
      start: 1250,
      end: 2500,
      text: 'Blue sky',
      segments: [
        { start: 1250, end: 1750, text: 'Blue ' },
        { start: 1750, end: 2500, text: 'sky' }
      ],
      translations: [{ lang: 'zh', text: '蓝天' }]
    }
  ]
})
const alrc = JSON.stringify({
  $schema: 'https://github.com/kengwang/ALRC/schemas/v1.json',
  l: [
    {
      f: 1250,
      t: 2500,
      w: [
        { f: 1250, t: 1750, w: 'Blue ' },
        { f: 1750, t: 2500, w: 'sky' }
      ]
    }
  ]
})
const transcriber = JSON.stringify({
  corrected_segments: [
    {
      id: 'line',
      text: 'Blue sky',
      start_time: 1.25,
      end_time: 2.5,
      words: [
        { id: 'a', start_time: 1.25, end_time: 1.75, text: 'Blue' },
        { id: 'b', start_time: 1.75, end_time: 2.5, text: 'sky' }
      ]
    }
  ]
})
const ruby = '[00:01:25]青空[00:02:50]\n\n@Ruby1=青空,あおぞら'
const kok = 'Blue ;1,250;sky;1,750'
const chart = `[Song]
{
  Name = "Probe"
  Offset = 0
  Resolution = 192
}
[SyncTrack]
{
  0 = B 120000
}
[Events]
{
  480 = E "phrase_start"
  480 = E "lyric Blue"
  672 = E "lyric sky"
  960 = E "phrase_end"
}`
const svip = JSON.stringify({
  Version: 'SVIP7.0.0',
  SongTempoList: [{ Position: 0, BPM: 120 }],
  TimeSignatureList: [{ BarIndex: 0, Numerator: 4, Denominator: 4 }],
  TrackList: [
    {
      Type: 'Singing',
      Title: 'Probe',
      NoteList: [
        { StartPos: 1200, Length: 480, KeyNumber: 60, Lyric: 'Blue' },
        { StartPos: 1680, Length: 720, KeyNumber: 62, Lyric: 'sky' }
      ]
    }
  ]
})
const jams = JSON.stringify({
  file_metadata: {
    title: 'Probe',
    duration: 3,
    artist: 'Sample',
    release: '',
    identifiers: {},
    jams_version: '0.3.5'
  },
  sandbox: {},
  annotations: [
    {
      namespace: 'lyrics',
      annotation_metadata: {
        curator: { name: '', email: '' },
        annotator: {},
        version: '1',
        corpus: '',
        annotation_tools: '',
        annotation_rules: '',
        validation: '',
        data_source: ''
      },
      sandbox: {},
      time: 0,
      duration: 3,
      data: [{ time: 1.25, duration: 1.25, value: 'Blue sky', confidence: 1 }]
    }
  ]
})
const vocals =
  '<vocals count="2"><vocal time="1.25" note="60" length="0.5" lyric="Blue "/><vocal time="1.75" note="62" length="0.75" lyric="sky"/></vocals>'
// Format 0, 480 ticks/beat, 120 BPM. The NCN text and cursor live outside the MIDI.
const mid = Buffer.from(
  '4d546864000000060000000101e04d54726b0000001500ff510307a1208930903c648960803c0000ff2f00',
  'hex'
)
const cur = Buffer.from([59, 60, 64, 68, 72, 76, 84, 90, 96].flatMap((tick) => [tick, 0]))
const cases = {
  'control.lrc': '[00:01.25]Blue sky',
  'next.lrcn': lrcn,
  'next.lrc': lrcn,
  'rich.sxf': sxf,
  'rich.json': sxf,
  'kengwang.alrc': alrc,
  'kengwang.json': alrc,
  'transcriber.json': transcriber,
  'tag.kra': ruby,
  'tag.lrc': ruby,
  'spivak.kok': kok,
  'spivak.txt': kok,
  'power.txt': '1.250 1.750 Blue\n1.750 2.500 sky\\n\n',
  'ncn.mid': mid,
  'ncn.lyr': 'Probe\r\nSample\r\nC\r\n\r\nBlue sky\r\n',
  'ncn.cur': cur,
  'rocksmith.xml': vocals,
  'praise.xml': '<lyrics>\n<show>1250</show>\n<text>Blue sky</text>\n<remove>2500</remove>\n</lyrics>',
  'script.txt': '1250\t1250\ttext\tBlue sky\n',
  'relative.txt': [
    '#TITLE:Probe',
    '#ARTIST:Sample',
    '#MP3:sample.mp3',
    '#BPM:120',
    '#GAP:0',
    '#RELATIVE:YES',
    ': 10 4 0 Blue',
    '- 15 16',
    ': 2 4 2 sky',
    'E'
  ].join('\n'),
  'clone.chart': chart,
  'clone.txt': chart,
  'opensvip.json': svip,
  'jamendo.csv': 'start_time,end_time,lyrics_line\n1.25,2.5,Blue sky\n',
  'words.csv': 'word_start,word_end,line_end\n1.25,1.75,nan\n1.75,2.5,2.5\n',
  'words.txt': 'Blue\nsky\n',
  'lyrics.jams': jams,
  'lyrics.json': jams,
  'stepmania.lrc': '[00:01.25]Blue|sky'
}

function check(name, lines) {
  const first = lines[0]
  if (name === 'words.txt') {
    assert.deepEqual(
      lines.map((l) => [l.time, l.text]),
      [
        [-1, 'Blue'],
        [-1, 'sky']
      ]
    )
    return
  }
  if (name === 'relative.txt') {
    assert.deepEqual(
      lines.map((l) => [l.text, l.time, l.endTime]),
      [
        ['Blue', 1.25, 1.75],
        ['sky', 2.25, 2.75]
      ]
    )
    return
  }
  assert.equal(lines.length, 1, name)
  assert.equal(first.time, 1.25, name)
  if (name.startsWith('tag.')) {
    assert.equal(first.text, '青空')
    assert.equal(first.endTime, 2.5)
    assert.deepEqual(first.furigana, [{ start: 0, end: 2, reading: 'あおぞら' }])
    return
  }
  if (name === 'stepmania.lrc') {
    assert.equal(first.text, 'Blue\nsky')
    return
  }
  assert.equal(first.text, 'Blue sky', name)
  if (name === 'control.lrc') return
  if (name.startsWith('ncn.')) {
    assert.equal(first.words.length, 8)
    assert.equal(first.words.at(-1).startTime, 2)
    return
  }
  if (!name.startsWith('spivak.')) assert.equal(first.endTime, 2.5, name)
  if (['jamendo.csv', 'praise.xml', 'script.txt', 'lyrics.jams', 'lyrics.json'].includes(name)) return
  assert.deepEqual(
    first.words.map((w) => w.startTime),
    [1.25, 1.75],
    name
  )
  assert.equal(first.words[0].endTime, 1.75, name)
  if (name.startsWith('rich.')) assert.equal(first.sub, '蓝天')
  if (name.startsWith('next.')) assert.equal(first.agent, 'v1')
}
const verify = process.argv.includes('--check')
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
try {
  const { songFileExtensions, readLyrics } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const { readableLyrics } = await dev.ssrLoadModule('/src/shared/lyricFiles.ts')
  const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  const { available } = await dev.ssrLoadModule('/src/services/lyrics/captionEngine.ts')
  const manual = new Set([...songFileExtensions, ...readableLyrics])
  console.log('caption engine', available())
  const dir = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-lyrics-probe-'))
  try {
    for (const [name, content] of Object.entries(cases)) writeFileSync(join(dir.path, name), content)
    writeFileSync(join(dir.path, 'stepmania.sm'), '#LYRICSPATH:stepmania.lrc;')
    for (const name of Object.keys(cases)) {
      if (!manual.has(extname(name).slice(1))) {
        if (verify) throw Error('Missing filter for ' + name)
        console.log(name, 'outside picker filter')
        continue
      }
      try {
        const d = await readLyrics(join(dir.path, name))
        const lines = parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((l) => !l.kind)
        const timed = lines.filter((l) => l.time >= 0)
        if (verify) {
          check(name, lines)
          console.log(name, 'OK')
          continue
        }
        console.log(
          name,
          lines.length,
          'timed',
          timed.length,
          JSON.stringify(lines.slice(0, 2)).slice(0, 240)
        )
        if (name === 'control.lrc' && (lines[0]?.text !== 'Blue sky' || lines[0].time !== 1.25)) {
          throw Error('Control mismatch')
        }
      } catch (e) {
        if (verify || name === 'control.lrc') throw e
        console.log(name, 'read failed', e.name)
      }
    }
  } finally {
    dir.remove()
  }
} finally {
  await dev.close()
}
