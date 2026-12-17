import { expect, it, vi } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises'
import { zipSync } from 'fflate'
import { defaultProfile } from '../../src/main/preferences/profile'
import { parseLyric } from '../../src/core/lyrics'
import { needsFurigana, sourceFurigana, mergeReadings } from '../../src/core/furigana'
import { CdgDecoder } from '../../src/core/cdg'
import { avatarPicture, picture } from '../../src/shared/picture'
import { decodeLyrics, sidecar } from '../../src/services/lyrics/localLyrics'
import { embeddedLyrics } from '../../src/services/lyrics/embeddedLyrics'
import { resolveLyrics } from '../../src/services/lyrics/songLyrics'

const base = {
  title: 'Lemon',
  artist: '米津玄師',
  album: 'Lemon',
  duration: 256,
  id: 'local',
  format: 'wav'
}
const online = { ...base, source: 'QQ', id: 'remote' }
const temp = () => mkdtemp(join(tmpdir(), 'next-lyrics-'))

it('preserves QQ avatar identity only on the approved avatar endpoint', () => {
  expect(avatarPicture('//thirdqq.qlogo.cn/g?k=pic%2B1&b=qq&s=100&extra=ignored#hash')).toBe(
    'https://thirdqq.qlogo.cn/g?b=qq&k=pic%2B1&s=100'
  )
  expect(avatarPicture('https://thirdqq.qlogo.cn/g?b=qq')).toBeUndefined()
  expect(avatarPicture('https://thirdqq.qlogo.cn.evil.test/g?k=1')).toBeUndefined()
  expect(avatarPicture('https://wx.qlogo.cn/pic?k=4')).toBe('https://wx.qlogo.cn/pic')
  expect(picture('https://thirdqq.qlogo.cn/g?k=hi')).toBeUndefined()
})
it('keeps a populated legacy library and gives an existing Next profile priority', async () => {
  const dir = await temp()
  try {
    const old = join(dir, ['LightMusic', 'Electron'].join('-')),
      next = join(dir, 'LightMusic-Next')
    expect(defaultProfile(dir)).toBe(next)
    for (const profile of [old, next]) {
      await mkdir(profile)
      await writeFile(join(profile, 'library.json'), '{}')
      expect(defaultProfile(dir)).toBe(profile)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('consumes QRC credits, compound kanji and mora clocks before any romanization or dictionary', async () => {
  const data = await decodeLyrics(
    Buffer.from(
      '[kana:1し2さ(500,150)だ(650,300)め(950,50)]\n[0,300]词(0,300)\n[500,900]🌈運命(500,500)を(1000,400)'
    ),
    'qrc'
  )
  const line = parseLyric(data.lyric, '', '[00:00.50]unmei o')[1]
  const expected = [{ start: 2, end: 4, reading: 'さだめ' }]
  expect(line.furigana).toEqual(expected)
  expect(sourceFurigana(line, true)).toEqual(expected)
  expect(needsFurigana(line, true)).toBe(false)
  expect(mergeReadings(expected, [{ start: 2, end: 4, reading: 'うんめい' }])).toEqual(expected)
  expect(parseLyric('[kana:1し]\n[00:01]運命')[0].furigana).toBeUndefined()
})
it('uses native TTML ruby without leaking rt text into the lead or backing line', async () => {
  const doc =
    '<tt><body><p begin="1s" end="2s"><span tts:ruby="container"><span tts:ruby="base">運命</span><span tts:ruby="text">さだめ</span></span>を<span ttm:role="x-bg"><ruby>空<rt>そら</rt></ruby>へ</span></p></body></tt>'
  const line = (await decodeLyrics(Buffer.from(doc), 'ttml')).voices![0]
  expect(line.text).toEqual('運命を')
  expect(line.furigana?.[0].reading).toEqual('さだめ')
  expect(line.backing?.[0]).toMatchObject({
    text: '空へ',
    furigana: [{ start: 0, end: 1, reading: 'そら' }]
  })
})
it('aligns supplied syllables, keeps explicit kana and rejects unmatched text', () => {
  const [line] = parseLyric(
    '[00:01]<0,500>運命<500,400>を',
    '',
    '[00:01]<0,100>sa <100,200>da <300,200>me <500,400>o'
  )
  expect(sourceFurigana(line, false)).toEqual([{ start: 0, end: 2, reading: 'さだめ' }])
  expect(sourceFurigana({ ...line, kana: 'うんめいを' }, false)?.[0].reading).toBe('うんめい')
  expect(sourceFurigana({ ...line, romanWords: undefined, roman: 'different' }, false)).toBeUndefined()
  expect(
    sourceFurigana({ text: '夢ならば', roman: 'yu me na ra ba', time: 0, words: [] }, false)?.[0].reading
  ).toBe('ゆめ')
  expect(sourceFurigana({ text: '你好', roman: 'ni hao', time: 0, words: [] }, true)).toBeUndefined()
})
it('prefers synchronized ID3 lyrics and converts a known frame clock', () => {
  const data = embeddedLyrics(
    [
      { contentType: 1, timeStampFormat: 0, text: 'plain', syncText: [] },
      {
        contentType: 1,
        timeStampFormat: 1,
        syncText: [
          { text: 'one', timestamp: 125 },
          { text: 'two', timestamp: 250 }
        ]
      }
    ],
    48000,
    'MPEG 1 Layer 3'
  )
  expect(data).toBe('[00:03.000]one\n[00:06.000]two')
})
it('chooses local timing quality before format, prefers files on ties and never searches with usable lyrics', async () => {
  const dir = await temp(),
    path = join(dir, 'demo.flac')
  const providers = { search: vi.fn(), lyrics: vi.fn() }
  const get = (lyric?: string) =>
    resolveLyrics({ ...base, path, lyric }, true, new AbortController().signal, providers)
  try {
    await writeFile(join(dir, 'demo.LRC'), '[ti:metadata]')
    await writeFile(join(dir, 'demo.txt'), 'plain')
    expect((await get('[00:01]tag'))?.lyric).toContain('tag')
    await writeFile(join(dir, 'demo.LRC'), '[00:01]file')
    expect((await get('[00:01]tag'))?.lyric).toContain('file')
    await writeFile(join(dir, 'demo.ttml'), '<tt><body><p begin="1s" end="2s">line</p></body></tt>')
    await writeFile(join(dir, 'demo.QRC'), '[0,400]夢(0,400)')
    await writeFile(join(dir, 'demo.kana.lrc'), '[00:00]ゆめ')
    expect(await sidecar(path)).toMatchObject({ format: 'qrc', kana: '[00:00]ゆめ' })
    expect(providers.search).not.toHaveBeenCalled()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('pairs an embedded clock with local kana, translation and romanization without going online', async () => {
  const dir = await temp(),
    path = join(dir, 'track.mp3')
  try {
    for (const [name, track] of [
      ['trans', '命运'],
      ['kana', 'さだめ'],
      ['roma', 'unmei']
    ])
      await writeFile(join(dir, 'track.' + name + '.lrc'), '[00:01]' + track)
    const data = await resolveLyrics(
      { ...base, path, lyric: '[00:01]運命' },
      false,
      new AbortController().signal,
      { search: vi.fn(), lyrics: vi.fn() }
    )
    expect(data).toMatchObject({ translation: '[00:01]命运', kana: '[00:01]さだめ', roman: '[00:01]unmei' })
    const line = parseLyric(data!.lyric, data!.translation, data!.roman, data!.voices, data!.kana)[0]
    expect(sourceFurigana(line, true)?.[0].reading).toBe('さだめ')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('skips wrong versions, respects offline and abort, and never discloses the path', async () => {
  const dir = await temp(),
    path = join(dir, 'private name.flac')
  const controller = new AbortController()
  const providers = {
    search: vi.fn(async (_: string, s: string) =>
      s === 'QQ'
        ? [
            { ...online, title: 'Lemon (Live)' },
            { ...online, duration: 300 }
          ]
        : [{ ...online, source: s }]
    ),
    lyrics: vi.fn(async () => ({ lyric: '[00:01]found' }))
  }
  const get = (allow: boolean, artist = base.artist) =>
    resolveLyrics({ ...base, path, artist }, allow, controller.signal, providers)
  try {
    expect(await get(false)).toBeUndefined()
    expect(await get(true, '')).toBeUndefined()
    expect(providers.search).not.toHaveBeenCalled()
    expect(await get(true)).toEqual({ lyric: '[00:01]found' })
    expect(providers.search.mock.calls.map(([q, s]) => [q, s])).toEqual([
      ['Lemon 米津玄師', 'QQ'],
      ['Lemon 米津玄師', 'NC']
    ])
    expect(providers.lyrics).toHaveBeenCalledOnce()
    controller.abort()
    await expect(get(true)).rejects.toThrow()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
const score =
  '<score-partwise><part><measure><attributes><divisions>1</divisions></attributes><direction><sound tempo="60"/></direction><note><rest/><duration>1</duration></note><note><duration>1</duration><lyric><text>歌</text></lyric></note></measure></part></score-partwise>'
it.each([
  ['jsonl', '{"time":1,"text":"歌"}', 1],
  ['abc', 'w:歌', -1],
  ['ly', '\\lyricmode { 歌 }', -1],
  ['mei', '<mei><measure><syl>歌</syl></measure></mei>', -1],
  ['musicxml', score, 1],
  ['cho', '[C]歌', -1],
  ['chordpro', '[Am]歌', -1],
  ['chopro', '[Dm]歌', -1],
  ['txt', '#BPM:60\n#GAP:500\n: 2 1 0 歌\nE', 1]
] as const)('imports song data from %s', async (ext, text, time) => {
  const data = await decodeLyrics(Buffer.from(text), ext)
  expect(parseLyric(data.lyric)[0]).toMatchObject({ time, text: '歌' })
})
it('reads a packed MusicXML score and handles MIDI tempo changes in KAR', async () => {
  const data = await decodeLyrics(Buffer.from(zipSync({ 'piece.musicxml': Buffer.from(score) })), 'mxl')
  expect(parseLyric(data.lyric)[0]).toMatchObject({ time: 1, text: '歌' })
  const events = [96, 255, 81, 3, 15, 66, 64, 96, 255, 5, 1, 65, 0, 255, 47, 0]
  const midi = Buffer.from([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    0,
    96,
    77,
    84,
    114,
    107,
    0,
    0,
    0,
    events.length,
    ...events
  ])
  for (const ext of ['mid', 'midi', 'kar'])
    expect(parseLyric((await decodeLyrics(midi, ext)).lyric)[0]).toMatchObject({ time: 1.5, text: 'A' })
})
it('renders CD+G palette and tile commands, XOR and backward seek from sidecars and archives', async () => {
  const packet = (cmd: number, data: number[]) => {
    const b = Buffer.alloc(24)
    b.set([9, cmd, 0, 0, ...data])
    return b
  }
  const bytes = Buffer.concat([
    packet(30, [0, 0, 60, 0]),
    packet(6, [0, 1, 1, 1, 32]),
    packet(38, [0, 1, 1, 1, 32])
  ])
  const data = await decodeLyrics(Buffer.from(zipSync({ 'song.cdg': bytes })), 'zip')
  expect(data.graphic).toEqual((await decodeLyrics(bytes, 'cdg')).graphic)
  const screen = new CdgDecoder(data.graphic!),
    rgba = new Uint8ClampedArray(288 * 192 * 4)
  screen.advance(2 / 300, rgba)
  expect([...rgba.slice(0, 4)]).toEqual([255, 0, 0, 255])
  screen.advance(1, rgba)
  expect(rgba[0]).toBe(0)
  screen.advance(2 / 300, rgba)
  expect(rgba[0]).toBe(255)
})
