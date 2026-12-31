import { fingerprint, relocationCandidates } from '../../src/services/library/fileMatch'
import { bufferGoal, vodBufferLimits } from '../../src/core/hlsBuffer'
import { readClock } from '../../src/services/lyrics/productionText'
import { podcastFeed, subscription } from '../../src/services/catalogue/podcast'
import { configuration, recognize, speechJob } from '../../src/services/library/offlineTools'
import { tagGain, discovery } from '../../src/core/discovery'
import { timedExport } from '../../src/core/timedExport'
import { subtitles } from '../../src/core/subtitles'
import { it, expect } from 'vitest'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { extraText, midiLyrics } from '../../src/services/lyrics/extraText'
import { convert } from '../../src/services/lyrics/captionEngine'
import { captionFile, matchingCaptions } from '../../src/services/lyrics/captionFile'
import { decodeLyrics, readLyrics, sidecar } from '../../src/services/lyrics/localLyrics'
import { cueChapters } from '../../src/services/media/chapters'
import { parseLyric } from '../../src/core/lyrics'
import { indexCaptions, resumePosition, chapterBoundary } from '../../src/shared/playbackTools'
import { isLyricFormat, readableLyrics } from '../../src/shared/lyricFiles'
import { readFileSync } from 'node:fs'
it('includes every indexed suffix for reading without opening new download suffixes', () => {
  const reference = ['subtitle-format-index', 'subtitle-format-index-special']
    .map((name) => readFileSync('docs/guides/' + name + '.md', 'utf8'))
    .join('\n')
  const entries = reference.split(/\r?\n/).filter((row) => row.startsWith('- '))
  const suffixes = new Set(
    [...entries.join('\n').matchAll(/\x60\.([a-z0-9_-]+)\x60/gi)].map((m) => m[1].toLowerCase())
  )
  const classes = entries.map((row) => row.match(/\x60(\w+)\x60$/)?.[1])
  expect(classes).not.toContain(undefined)
  expect(new Set(classes).size).toBe(entries.length)
  expect(reference).toContain('**' + entries.length + ' 个解析器条目**')
  expect(reference).toContain('**' + suffixes.size + ' 种扩展名**')
  expect(suffixes.size).toBeGreaterThanOrEqual(101)
  expect([...suffixes].filter((s) => !readableLyrics.includes(s))).toEqual([])
  expect(isLyricFormat('ini')).toBe(false)
})
it.each([
  ['sub', '{1}{1}23.976\n{24}{48}Hi|there', 24 / 23.976, 'Hi\nthere'],
  ['mpl2', '[15][27] /one|/two', 1.5, 'one\ntwo'],
  ['pjs', '15,35,"Hello"', 1.5, 'Hello'],
  ['mpsub', 'FORMAT=24\n36 48\nTest\n', 1.5, 'Test'],
  ['mpsub', 'FORMAT=TIME\n1.5 2\nTest\n', 1.5, 'Test'],
  [
    'dost',
    '$FORMAT=PAL\n$DROP=24000\nNO\tINTIME\tOUTTIME\tX\tY\tTEXT\tW\tH\n0001\t00:00:01:12\t00:00:02:00\t\t\tTest Sky\t200\t50',
    1.5,
    'Test Sky'
  ],
  ['json3', '{"events":[{"tStartMs":1500,"dDurationMs":1000,"segs":[{"utf8":"hi"}]}]}', 1.5, 'hi'],
  ['json', '{"segments":[{"start":1.5,"end":2,"text":"Hello"}]}', 1.5, 'Hello'],
  ['jsonl', '{"start":1.5,"end":2,"word":"Word"}', 1.5, 'Word'],
  ['srv1', '<transcript><text start="1.5" dur="2">hello</text></transcript>', 1.5, 'hello'],
  ['srv3', '<timedtext><body><p t="1500" d="1000"><s>Test</s></p></body></timedtext>', 1.5, 'Test'],
  ['ctm', 'rec 1 1.5 0.5 Word 1.0', 1.5, 'Word'],
  ['rttm', 'SPEAKER file 1 1.5 1.5 <NA> <NA> Spk1 <NA> <NA>', 1.5, 'Spk1'],
  ['stm', 'file 1 V 1.5 2.0 <NA> 文本', 1.5, '文本'],
  ['csv', '00:00:01.5,00:00:02.5,Test', 1.5, 'Test'],
  ['tsv', 'start\tend\ttext\n1500\t2000\tHi', 1.5, 'Hi'],
  [
    'eaf',
    '<T><TIME_SLOT TIME_SLOT_ID="x" TIME_VALUE="1500"/><TIME_SLOT TIME_SLOT_ID="y" TIME_VALUE="2000"/><ALIGNABLE_ANNOTATION TIME_SLOT_REF1="x" TIME_SLOT_REF2="y"><ANNOTATION_VALUE>甲</ANNOTATION_VALUE></ALIGNABLE_ANNOTATION></T>',
    1.5,
    '甲'
  ],
  ['textgrid', 'intervals [1]:\nxmin = 1.5\nxmax = 3\ntext = "ABC"', 1.5, 'ABC']
] as const)('reads %s units and text', async (ext, raw, start, text) => {
  const row = extraText(raw, ext)[0]
  expect(row.text).toBe(text)
  expect(row.start).toBeCloseTo(start)
  expect(row.end).toBeGreaterThan(row.start)
  const data = await decodeLyrics(Buffer.from(raw), ext)
  expect(parseLyric(data.lyric)[0].time).toBeCloseTo(start, 2)
})
it('keeps PJS time units identical for automatic lyrics, manual lyrics and video captions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-pjs-'))
  const file = join(dir, 'rain.pjs')
  const raw = '15,35,"First"\r\n  40,  70,  "Rain, again"  '
  const getLines = (lyric: string) => parseLyric(lyric).map((l) => [l.text, l.time, l.endTime])
  const tenths = [
    ['First', 1.5, 3.5],
    ['Rain, again', 4, 7]
  ]
  try {
    await writeFile(file, raw)
    expect(getLines((await decodeLyrics(Buffer.from(raw), 'pjs')).lyric)).toEqual(tenths)
    expect(getLines((await sidecar(join(dir, 'rain.mp3')))!.lyric)).toEqual(tenths)
    for (const [fps, pjsFrames, unit] of [
      [25, undefined, 10],
      [30, false, 10],
      [25, true, 25],
      [30, true, 30],
      [23.976, true, 23.976]
    ] as const) {
      const [track] = await captionFile(file, fps, 'auto', undefined, pjsFrames)
      const lyrics = getLines((await readLyrics(file, undefined, { fps, pjsFrames })).lyric)
      for (const [index, start, end] of [
        [0, 15, 35],
        [1, 40, 70]
      ]) {
        expect(track.cues[index].start).toBeCloseTo(start / unit, 6)
        expect(track.cues[index].end).toBeCloseTo(end / unit, 6)
        expect(lyrics[index][1]).toBeCloseTo(start / unit, 3)
        expect(lyrics[index][2]).toBeCloseTo(end / unit, 3)
      }
    }
    expect(getLines((await readLyrics(file)).lyric)).toEqual(tenths)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('keeps the selected PJS unit above the external converter threshold', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-large-pjs-'))
  const file = join(dir, 'long.pjs')
  try {
    const line = '15,35,"' + 'a'.repeat(20000) + '"\n'
    await writeFile(file, line.repeat(200))
    for (const frames of [true, false]) {
      const [track] = await captionFile(file, 30, 'auto', undefined, frames)
      expect(track.cues).toHaveLength(200)
      expect(track.cues.at(-1)?.start).toBeCloseTo(frames ? 0.5 : 1.5)
      expect(track.cues.at(-1)?.end).toBeCloseTo(35 / (frames ? 30 : 10))
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('uses the same explicit frame rate for PJS and bracket timestamps, even after a MicroDVD header', () => {
  expect(extraText('[15][35]Hello', 'mpl2', 30, true)[0].start).toBeCloseTo(0.5)
  expect(extraText('[15][35]Hello', 'mpl2', 30, false)[0].start).toBeCloseTo(1.5)
  expect(
    extraText('[15][15]empty\n[15][99999999]overflow\n [15][35]/Hello|/there', 'txt', 25, true)
  ).toEqual([{ start: 0.6, end: 1.4, text: 'Hello\nthere' }])
  expect(extraText('{1}{1}50\n15,35,"Hello"', 'pjs', 30, true)[0].start).toBeCloseTo(0.5)
  expect(extraText('15,35,"Hello"', 'pjs', NaN, true)[0].start).toBeCloseTo(0.6)
})
it('parses tick, subframe and NTSC frame multipliers', async () => {
  const xml =
    '<tt ttp:frameRate="30" ttp:frameRateMultiplier="1000 1001" ttp:subFrameRate="2" ttp:tickRate="100"><body><p begin="00:00:01:15.1" dur="30f">one</p><p begin="300t" end="500t">two</p></body></tt>'
  const data = await decodeLyrics(Buffer.from(xml), 'ttml')
  expect(parseLyric(data.lyric).map((x) => x.time)).toEqual([1.517, 3])
})
it.each(['vtt', 'srt'])('round trips shifted, overlapping %s cues without interpreting tags', (format) => {
  const out = timedExport(
    [
      { start: 2, end: 4, text: '<hi> &\nthere' },
      { start: 3, end: 7, text: '🎶' },
      { start: 1, end: 2, image: 'png', text: '' }
    ],
    format,
    1,
    2
  )
  expect(subtitles(out)).toEqual([
    { start: 0.5, end: 1.5, text: '<hi> &\nthere' },
    { start: 1, end: 3, text: '🎶' }
  ])
  expect(timedExport([{ start: 3601, end: 3603, text: 'song' }], 'lrc')).toBe('[60:01.000]song\n')
})
it('distinguishes public RSS and Atom enclosures and rejects private subscriptions', () => {
  const feed = 'https://example.org/feed'
  const a = podcastFeed(
    '<rss><channel><title>Show</title><item><title>One</title><enclosure type="audio/mpeg" url="/first.mp3"/></item><item><enclosure url="https://127.0.0.1/file.mp3"/></item></channel></rss>',
    feed
  )
  expect(a.episodes.size).toBe(1)
  expect([...a.episodes.values()][0].url).toBe('https://example.org/first.mp3')
  const b = podcastFeed(
    '<feed><title>Show</title><entry><link rel="enclosure" type="audio/mp4" href="episode?id=1"/></entry></feed>',
    feed
  )
  expect([...b.episodes.values()][0].ext).toBe('m4a')
  for (const url of [
    'https://127.0.0.1/feed',
    'http://example.org/feed',
    feed + '?token=X',
    'https://me:key@example.org/feed'
  ])
    expect(() => subscription(url)).toThrow()
})
it('isolates conversion outputs, keeps timestamps, and rejects relative executable paths', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'local-convert-'))
  try {
    const source = join(dir, 'source.wav')
    await writeFile(source, 'fixture')
    expect(configuration({ LIGHTMUSIC_WHISPER: 'relative.exe' }).speech).toBe('')
    const config = { ...configuration({}), speech: 'speech', model: 'model', ffmpeg: 'audio', ocr: 'ocr' }
    const run = async (bin: string, args: string[]) => {
      if (bin === 'audio') expect(args).toContain('file,pipe')
      if (bin === 'speech')
        await writeFile(args.at(-1) + '.srt', '1\n00:00:00,300 --> 00:00:02,000\nVoice\n')
      if (bin === 'ocr') await writeFile(args[1] + '.txt', 'Caption\n')
    }
    const c = new AbortController()
    const result = await speechJob(source, 2, c.signal, undefined, config, run)
    expect(result.cues?.[0]).toEqual({ start: 0.3, end: 2, text: 'Voice' })
    const rows = await recognize(
      [{ start: 1, end: 3, text: '', image: 'data:image/png;base64,AA==' }],
      c.signal,
      () => {},
      config,
      run
    )
    expect(rows).toEqual([{ start: 1, end: 3, text: 'Caption' }])
    c.abort()
    await expect(speechJob(source, 2, c.signal, undefined, config, run)).rejects.toThrow()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('handles SMPTE clocks, fractional project durations, and marker time bases', () => {
  expect(readClock('00:10:00;00', 29.97)).toBeCloseTo(599.9994, 3)
  expect(readClock('01:00:03:12', 24)).toBe(3603.5)
  expect(readClock('2500/1000s')).toBe(2.5)
  expect(extraText('1,"ON","00:00:02:00","00:00:02:13","Text"', 'csv')).toHaveLength(0)
  expect(
    extraText('# No, Position, Duration, Comment\n1,"ON","00:00:02:00","00:00:02:13","Text"', 'csv')[0]
  ).toEqual({ start: 2, end: 4.52, text: 'Text' })
  expect(extraText('00:00:02:00 00:00:04:13\nA\nB\n', 'txt')[0]).toEqual({
    start: 2,
    end: 4.52,
    text: 'A\nB'
  })
  expect(
    extraText('<fcpxml><title offset="5/2s" duration="50/25s" name="Text"/></fcpxml>', 'fcpxml')[0]
  ).toEqual({ start: 2.5, end: 4.5, text: 'Text' })
})
it.each([
  [
    'exb',
    '<basic-transcription><tli id="T1" time="1.5"/><tli id="T2" time="2.5"/><event start="T1" end="T2">text</event></basic-transcription>'
  ],
  ['chat', '*ABC:\ttext \x151500_2500\x15'],
  ['ffmeta', ';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=1500\nEND=2500\ntitle=text'],
  [
    'trs',
    '<!DOCTYPE Trans SYSTEM "trans-14.dtd"><Trans><Turn startTime="1" endTime="2.5"><Sync time="1.5"/>text</Turn></Trans>'
  ],
  [
    'tei',
    '<TEI><timeline unit="ms"><when xml:id="x" interval="1500"/><when xml:id="y" since="#x" interval="1000"/></timeline><u start="#x" end="#y">text</u></TEI>'
  ],
  ['html', '<p data-begin="0:01.500" data-end="0:02.500">text</p>']
])('resolves references for %s', (ext, input) => {
  const [row] = extraText(input, ext)
  expect(row.start).toBe(1.5)
  expect(row.end).toBe(2.5)
  expect(row.text).toContain('text')
})
it('handles trailing timecodes and start-only chapters', () => {
  const s = '*PART 1*\n00:00:00:00\\00:00:00:00\nLine\n00:00:02:00\\00:00:04:13\n*END*'
  expect(extraText(s, 'sub')).toEqual([{ start: 2, end: 4.52, text: 'Line' }])
  expect(extraText('0:00 Introduction\n0:40 Main', 'txt')[0]).toEqual({
    start: 0,
    end: 40,
    text: 'Introduction'
  })
})
it('enlarges HLS headroom on slow segments but respects user bounds', () => {
  expect(bufferGoal(12, 6, 0.4, 1)).toBe(12)
  expect(bufferGoal(0, 6, 0.9, 13)).toBe(60)
  expect(bufferGoal(0, 6, 2, 13)).toBe(24)
  expect(bufferGoal(0, 120, 1, 1)).toBe(90)
})
it('offers one moved recording but never merges ambiguous copies or different masters', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'match-'))
  try {
    const file = join(dir, 'track.wav')
    await writeFile(file, '123456')
    const a = {
      id: 'a',
      title: 'A',
      album: '',
      artist: '',
      bytes: 6,
      duration: 4,
      format: 'WAV',
      filename: 'track.wav',
      path: 'old.wav',
      missing: true,
      fingerprint: await fingerprint(file)
    }
    const b = { ...a, id: 'b', missing: false, path: file }
    expect(relocationCandidates([a], [b])).toHaveLength(1)
    expect(relocationCandidates([a], [b, { ...b, id: 'c' }])).toHaveLength(0)
    await writeFile(file, 'abc123')
    expect(relocationCandidates([a], [{ ...b, fingerprint: await fingerprint(file) }])).toHaveLength(0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('maps tempo changes before converting MIDI syllables', () => {
  const track = Buffer.from('00ff510307a12000ff05014160ff51030f424060ff05014200ff2f00', 'hex')
  const header = Buffer.from('4d546864000000060000000100604d54726b00000000', 'hex')
  header.writeUInt32BE(track.length, 18)
  const data = midiLyrics(Buffer.concat([header, track]))
  expect(data.lyric).toContain('<1500,')
  expect(() => midiLyrics(header)).toThrow()
})
it('rebuilds overlapping subtitles when seeking in either direction', () => {
  const a = { start: 1, end: 10, text: 'voice' },
    b = { start: 2, end: 3, text: 'sound' }
  const find = indexCaptions([a, b])
  expect(find(3)).toEqual([a])
  expect(find(2)).toEqual([a, b])
  expect(find(10)).toEqual([])
})
it('keeps versions separate, accounts for repeats, respects album peak tags', () => {
  const a = {
    id: 'a',
    artist: 'A',
    title: 'Title',
    album: '',
    format: 'MP3',
    duration: 12,
    bpm: 120,
    trackPeak: 0.5,
    albumPeak: 1,
    albumGain: 12,
    replayGain: 10
  }
  expect(tagGain(a, false)).toBeCloseTo(6.02)
  expect(tagGain(a, true)).toBe(0)
  expect(tagGain({ ...a, replayGain: undefined }, false)).toBe(0)
  const b = { ...a, id: 'b', title: 'B' }
  const list = discovery(
    a,
    [a, b, { ...b, id: 'd', title: 'D' }, { ...a, id: 'c' }, { ...a, id: 'e', source: 'QQ' }],
    ['b'],
    true
  )
  expect(list.map((x) => x.track.id)).toEqual(['c', 'd', 'b'])
  expect(list[0].version).toBe(true)
})
it('uses 75 Hz INDEX 01, handles multiple files, and avoids resuming credits', () => {
  const rows = cueChapters(
    'FILE "A.flac" WAVE\n TRACK 01 AUDIO\n TITLE "Intro"\n INDEX 00 00:00:00\n INDEX 01 00:01:15\nFILE "B.flac" WAVE\n TRACK 02 AUDIO\n INDEX 01 00:00:00',
    'A.flac'
  )
  expect(rows).toEqual([{ time: 1.2, pregap: 0, label: 'Intro' }])
  expect(chapterBoundary(rows, 0, 60)).toBe(1.2)
  expect(resumePosition(10, 1000)).toBe(10)
  expect(resumePosition(997, 1000)).toBe(0)
})
it('loads timed lyrics, ASS and multiple adjacent languages as video cues', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'captions-'))
  try {
    await writeFile(join(dir, 'movie.lrc'), '[00:01.50]Music\n[00:03.00]')
    await writeFile(
      join(dir, 'movie.zh.ass'),
      '[Events]\nDialogue: 0,0:00:01.50,0:00:03.00,Default,,0,0,0,,{\\i1}你好'
    )
    await writeFile(join(dir, 'other.en.srt'), 'unrelated')
    const tracks = await matchingCaptions(join(dir, 'movie.mkv'), new AbortController().signal)
    expect(tracks.map((t) => t.cues[0].text)).toEqual(['Music', '你好'])
    expect(tracks.every((t) => t.cues[0].end === 3)).toBe(true)
    await writeFile(join(dir, 'x.srt'), Buffer.from('1\n00:00:00,000 --> 00:00:03,000\nGrüße\n', 'latin1'))
    expect((await captionFile(join(dir, 'x.srt'), 25, 'windows-1252'))[0].cues[0].text).toBe('Grüße')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it(
  'runs the independent libse engine and handles time and frame files',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'libse-'))
    try {
      for (const [ext, raw] of [
        ['srt', '1\n00:00:01,000 --> 00:00:02,000\nhello\n\n2\n00:00:03,000 --> 00:00:04,000\nbye\n'],
        ['sub', '{25}{50}hello\n{75}{100}bye\n'],
        [
          'smi',
          '<SAMI><BODY>\n<SYNC Start=1000><P>hello\n<SYNC Start=2000><P>&nbsp;\n<SYNC Start=3000><P>bye\n</BODY></SAMI>'
        ]
      ]) {
        const f = join(dir, '测试.' + ext)
        await writeFile(f, raw)
        const [track] = await convert(f, 25)
        expect(track.cues[0].text).toContain('hello')
        expect(track.cues[0].start).toBeCloseTo(1)
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  30000
)
function pgsFrame() {
  const parts: Buffer[] = []
  const segment = (t: number, id: number, payload: number[]) => {
    const header = Buffer.alloc(13)
    header.write('PG')
    header.writeUInt32BE(t * 90, 2)
    header.writeUInt32BE(t * 90, 6)
    header[10] = id
    header.writeUInt16BE(payload.length, 11)
    parts.push(header, Buffer.from(payload))
  }
  // 先显示一个 16 × 16 白色方块，再执行清屏合成。
  const rle = Array.from({ length: 16 }, () => [0, 144, 1, 0, 0]).flat()
  segment(1000, 22, [7, 128, 4, 56, 16, 0, 0, 128, 0, 0, 1, 0, 0, 0, 0, 0, 80, 0, 80])
  segment(1000, 23, [1, 0, 0, 80, 0, 80, 0, 16, 0, 16])
  segment(1000, 20, [0, 0, 0, 16, 128, 128, 0, 1, 235, 128, 128, 255])
  segment(1000, 21, [0, 0, 0, 192, 0, 0, rle.length + 4, 0, 16, 0, 16, ...rle])
  segment(1000, 128, [])
  segment(3000, 22, [7, 128, 4, 56, 16, 0, 1, 0, 0, 0, 0])
  segment(3000, 128, [])
  return Buffer.concat(parts)
}
it(
  'renders binary PGS objects as timed PNGs',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bitmap-'))
    try {
      const file = join(dir, 'test.sup')
      await writeFile(file, pgsFrame())
      const [track] = await convert(file)
      expect(track.cues[0].image).toMatch(/^data:image\/png;base64,iVBOR/)
      expect(track.cues[0].start).toBe(1)
      expect(track.cues[0].end).toBe(3)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  20000
)
import { measureAudio, targetGain } from '../../src/core/loudness'
import { TransferCheckpoint } from '../../src/main/downloads/transferCheckpoint'
it('matches a -21 LUFS reference tone and protects peak headroom', () => {
  const pcm = Float32Array.from(
    { length: 48000 * 5 },
    (_, i) => (Math.sin((i * Math.PI) / 24) * 0.125) / Math.SQRT2
  )
  const result = measureAudio([pcm, pcm])
  expect(Math.abs(result.lufs + 21.05)).toBeLessThan(0.12)
  expect(Math.abs(result.peak + 21.07)).toBeLessThan(0.12)
  expect(targetGain({ lufs: -24, peak: -2 }, -16)).toBe(1)
  expect(() => measureAudio([new Float32Array(48000)])).toThrow()
})
it('checks source, strong version, range and disk integrity before resuming a partial download', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'resume-'))
  try {
    const a = new TransferCheckpoint(dir, 'item')
    const temp = join(dir, 'input')
    await writeFile(temp, 'audio')
    const strong = new Response(null, { headers: { etag: '"a"' } })
    expect(await a.save(temp, new Response(null, { headers: { etag: 'W/"a"' } }), 'NC', 9)).toBeUndefined()
    expect(await a.save(temp, strong, 'NC', 9, 0)).toBeUndefined()
    expect(await a.save(temp, strong, 'NC', 5)).toBeUndefined()
    expect(await a.range()).toBeNull()
    expect(await a.save(temp, strong, 'NC', 9, 3)).toBe(3)
    const restart = new TransferCheckpoint(dir, 'item')
    expect(await restart.range()).toBe('bytes=3-')
    const live = join(dir, 'restored')
    await restart.restore(live, () => {})
    expect(readFileSync(live, 'utf8')).toBe('aud')
    expect(await a.save(temp, strong, 'NC', 9)).toBe(5)
    expect(await a.range()).toBe('bytes=5-')
    const reply = (tag: string, range: string) =>
      new Response('data', { status: 206, headers: { etag: tag, 'content-range': range } })
    expect(a.accepts(reply('"a"', 'bytes 5-8/9'), 'NC')).toBe(true)
    expect(a.accepts(reply('"a"', 'bytes 5-8/9'), 'QQ')).toBe(false)
    expect(a.accepts(reply('"b"', 'bytes 5-8/9'), 'NC')).toBe(false)
    expect(a.accepts(reply('"a"', 'bytes 6-8/9'), 'NC')).toBe(false)
    const copy = join(dir, 'copy')
    await a.restore(copy, () => {})
    expect(readFileSync(copy, 'utf8')).toBe('audio')
    const { readdir } = await import('node:fs/promises')
    const part = (await readdir(dir)).find((n) => n.endsWith('.partial'))!
    await writeFile(join(dir, part), 'other')
    expect(await new TransferCheckpoint(dir, 'item').range()).toBeNull()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('点播限制前后缓存，慢网可扩展，内存告警后不再抬高上限', () => {
  const limits = { maxBufferLength: 40, maxMaxBufferLength: 600,
    backBufferLength: Infinity, frontBufferFlushThreshold: Infinity }
  const apply = vodBufferLimits(limits)
  apply(15, 1)
  expect(limits).toEqual({ maxBufferLength: 15, maxMaxBufferLength: 15,
    backBufferLength: 45, frontBufferFlushThreshold: 45 })
  apply(60, 6)
  expect(limits.maxMaxBufferLength).toBe(60)
  limits.maxMaxBufferLength = 29
  apply(15, 1)
  apply(90, 12)
  expect(limits.maxMaxBufferLength).toBe(29)
  expect(limits.maxBufferLength).toBe(29)
  expect(limits.frontBufferFlushThreshold).toBe(45)
})
it('两台点播各自保留手动上限与超长分片空间', () => {
  const manual = { maxBufferLength: 8, maxMaxBufferLength: 8,
    backBufferLength: Infinity, frontBufferFlushThreshold: Infinity }
  const automatic = { ...manual, maxMaxBufferLength: 600 }
  vodBufferLimits(manual)(8, 10)
  vodBufferLimits(automatic)(90, 65)
  expect(manual.maxMaxBufferLength).toBe(8)
  expect(automatic.maxMaxBufferLength).toBe(130)
  expect(automatic.backBufferLength).toBe(130)
})
