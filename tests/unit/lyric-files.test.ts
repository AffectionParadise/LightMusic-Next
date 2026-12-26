import { expect, it } from 'vitest'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseLyric } from '../../src/core/lyrics'
import { readBehavior } from '../../src/core/behavior'
import { envelope } from '../../src/core/spectrum'
import { resetTrackEffects, sound } from '../../src/shared/effects'
import { empty } from '../../src/shared/model'
import { lyricFormats, type LyricFormat } from '../../src/shared/lyricFiles'
import { decodeLyrics, readLyrics, sidecar } from '../../src/services/lyrics/localLyrics'
import { sourceLyrics } from '../../src/services/lyrics/sourceLyrics'

const ttml = '<tt><body><div><p begin="1s" end="2s">风</p></div></body></tt>'
const vtt = 'WEBVTT\n\n00:01.000 --> 00:02.000\n风'
const sami = '<SAMI><BODY><SYNC Start=1000><P>风<SYNC Start=2000><P>&nbsp;</BODY></SAMI>'
const ass = 'Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\k70}风'
it('keeps the same timed text when opening or discovering a subtitle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'next-caption-'))
  try {
    const file = join(dir, 'track.vtt')
    await writeFile(file, vtt)
    const opened = await readLyrics(file)
    const matched = await sidecar(join(dir, 'track.mp3'))
    expect(opened.lyric).toContain('风')
    expect(matched).toEqual(opened)
    const signal = AbortSignal.abort()
    await expect(readLyrics(file, signal)).rejects.toMatchObject({ name: 'AbortError' })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const samples: Record<LyricFormat, string> = {
  ttml,
  amll: JSON.stringify({ lines: [{ words: [{ startTime: 1000, endTime: 1700, word: '风' }] }] }),
  lqe: '[Lyricify Quick Export]\n[version:1.0]\n\n[lyrics: format@Lyricify Syllable]\n[4]风(1000,700)',
  lyl: '[type:LyricifyLines]\n[1000,1700]风',
  eslrc: '[00:01.000]风[00:01.700]',
  alrc: '[00:01.000]<00:01.000>风<00:01.700>',
  spl: '[00:01.000]风<00:01.700>',
  dfxp: ttml,
  xml: ttml,
  yrc: '[1000,700](1000,700,0)风',
  qrc: '<QrcInfos><Lyric_1 LyricContent="[1000,700]风(1000,700)"/></QrcInfos>',
  krc: '[1000,700]<0,700,0>风',
  lrcx: '[00:01]<700,-700>风',
  mrc: '[1000,700]风(1000,700)',
  lys: '[0]风(1000,700)',
  elrc: '[00:01.00]<00:01.00>风<00:01.70>',
  ksc: "karaoke.add('00:01.000','00:01.700','风','700');",
  trc: '[00:01]<700>风',
  json: JSON.stringify({ lines: [{ time: 1, text: '风' }] }),
  lrc: '[00:01]风',
  srt: '1\n00:00:01,000 --> 00:00:02,000\n风',
  vtt,
  webvtt: vtt,
  sbv: '0:00:01.000,0:00:02.000\n风',
  smi: sami,
  sami,
  ass,
  ssa: ass,
  txt: '风'
}
it.each(lyricFormats)('reads advertised %s files and preserves the original file bytes', async (format) => {
  const bytes = Buffer.from(samples[format])
  const directory = await mkdtemp(join(tmpdir(), 'next-sidecar-'))
  try {
    await writeFile(join(directory, 'song.' + format), bytes)
    const chosen = await sidecar(join(directory, 'song.mp3'))
    expect(chosen?.format).toBe(format)
    expect(parseLyric(chosen!.lyric).some((line) => line.text === '风')).toBe(true)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
  const data = await sourceLyrics(bytes, format)
  expect(data.native).toEqual({ format, bytes })
  const parsed = await decodeLyrics(data.native.bytes, data.native.format)
  expect(parseLyric(parsed.lyric).find((line) => line.text === '风')).toMatchObject({
    time: format === 'txt' ? -1 : 1
  })
})
it('recognizes provider payloads without trusting endpoint file names', async () => {
  expect(lyricFormats).not.toContain('lml')
  for (const type of ['yrc', 'qrc', 'krc', 'lrcx', 'lyl', 'lqe', 'lys', 'eslrc', 'lrc', 'json', 'ttml', 'vtt', 'srt', 'txt'] as const) {
    expect((await sourceLyrics(samples[type])).format).toBe(type)
  }
  for (const type of ['yrc', 'qrc', 'krc', 'lrcx', 'mrc'] as const) {
    await expect(sourceLyrics('corrupt', type)).rejects.toThrow()
  }
  await expect(sourceLyrics('[1000,500](1000,500,0)', 'yrc')).rejects.toThrow()
  await expect(sourceLyrics('<html>error</html>', 'lrc')).rejects.toThrow()
})
it('keeps decimal clocks, auxiliary files and in-band timed translations separate', async () => {
  const data = await sourceLyrics(JSON.stringify({ lrclist: [{ time: '1.025', lineLyric: '风' }] }))
  expect(parseLyric(data.lyric)[0]).toMatchObject({ time: 1.025, text: '风' })
  const aux = '[1200,500](1200,500,0)Wind'
  const json = await sourceLyrics(JSON.stringify({ lxlyric: samples.yrc, tlyric: { lyric: aux } }))
  const track = await sourceLyrics(samples.yrc, undefined, aux, '[00:01]feng')
  expect(json.tracks).toEqual({})
  expect(json.translation).toBe(track.translation)
  expect(track.tracks.trans?.format).toBe('yrc')
  expect(track.tracks.roma?.format).toBe('lrc')
  expect(parseLyric(track.lyric, track.translation, track.roman)[0]).toMatchObject({
    text: '风',
    sub: 'Wind',
    roman: 'feng',
    subWords: [{ text: 'Wind', startTime: 1.2, endTime: 1.7 }]
  })
})
it('prefers valid timed files, skips broken files and reads old sidecars only as a fallback', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lightmusic-lyrics-'))
  const song = join(dir, 'rain.flac')
  const save = (ext: string, text: string) => writeFile(join(dir, 'rain.' + ext), text)
  try {
    await save('lml', '[00:01]<0,500>雨')
    expect((await sidecar(song))?.lyric).toContain('雨')
    await save('LRC', samples.lrc)
    await save('Yrc', 'corrupt')
    expect((await sidecar(song))?.format).toBe('lrc')
    await save('Yrc', samples.yrc)
    await save('trans.lrc', '[00:01]Wind')
    await save('roma.yrc', '[1000,700](1000,700,0)feng')
    expect(await sidecar(song)).toMatchObject({
      format: 'yrc',
      sourceText: samples.yrc,
      translation: '[00:01]Wind',
      roman: '[00:01.000]<0,700>feng'
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('imports Java navigation and playback controls, with distinct spectrum response speeds', () => {
  const p = empty().prefs
  for (const [cleanup, policy] of ['overflow', 'trim', 'manual'].entries()) {
    readBehavior({ behavior: { cleanup } }, p)
    expect(p.cachePolicy).toBe(policy)
  }
  readBehavior(
    {
      rankTabEnabled: true,
      recommendTabEnabled: false,
      spectrumResponse: 2,
      spectrumRange: 2,
      spectrumDensity: 2,
      spectrumGradient: false,
      playbackPreferences: { smoothPause: true, keepEffects: false }
    },
    p
  )
  expect(p).toMatchObject({
    rankTabEnabled: true,
    recommendTabEnabled: false,
    spectrumResponse: 'fast',
    spectrumMax: 16000,
    spectrumStep: 4.5,
    spectrumGradient: false,
    smoothPause: true,
    keepEffects: false
  })
  const [slow, normal, fast] = ['smooth', 'balanced', 'fast'].map((response) =>
    envelope(1).advance([1], 0.016, false, response)
  )
  expect(slow).toBeLessThan(normal)
  expect(normal).toBeLessThan(fast)
  const fx = { ...sound, pitch: 5, eq: [1], rate: 96000, fade: 500, replay: true, effectsOn: false }
  resetTrackEffects(fx)
  expect(fx).toEqual({ ...sound, rate: 96000, fade: 500, replay: true, effectsOn: false })
})
