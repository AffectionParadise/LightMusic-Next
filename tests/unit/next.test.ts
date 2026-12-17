import { describe, it, expect } from 'vitest'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { decodeLyrics, sidecar } from '../../src/services/lyrics/localLyrics'
import { parseLyric, withInterludes, currentLine } from '../../src/core/lyrics'
import { qualityMark } from '../../src/shared/quality'
import { capabilities, musicQuery, publicAddress, publicUrl } from '../../src/services/integrations/lx'
import { commandSchema } from '../../src/main/commands'

async function lines(ext: string, text: string) {
  const data = await decodeLyrics(Buffer.from(text), ext)
  return parseLyric(data.lyric, data.translation, data.roman)
}
describe('local lyric formats', () => {
  it.each([
    ['ksc', "karaoke.add('00:01.000','00:02.000','你好','500,500');"],
    ['trc', '[00:01.000]<500>你<500>好'],
    ['lml', '[00:01.000]<0,500>你<500,500>好'],
    ['elrc', '[00:01.00]<00:01.00>你<00:01.50>好<00:02.00>'],
    ['yrc', '[1000,1000](1000,500,0)你(1500,500,0)好'],
    ['qrc', '[1000,1000]你(1000,500)好(1500,500)'],
    ['xml', '<QrcInfos><Lyric_1 LyricContent="[1000,1000]你(1000,500)好(1500,500)"/></QrcInfos>'],
    ['mrc', '[1000,1000]你(1000,500)好(1500,500)'],
    ['krc', '[1000,1000]<0,500,0>你<500,500,0>好'],
    ['lys', '[0]你(1000,500)好(1500,500)'],
    ['ass', 'Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\k50}你{\\kf50}好'],
    ['vtt', 'WEBVTT\n\n00:01.000 --> 00:02.000\n<00:01.000>你<00:01.500>好']
  ])('%s keeps the word clock', async (ext, raw) => {
    const [line] = await lines(ext, raw)
    expect(line.text).toBe('你好')
    expect(line.words.map((w) => [w.startTime, w.endTime])).toEqual([
      [1, 1.5],
      [1.5, 2]
    ])
  })
  it('reads TTML annotations, gaps and word timings', async () => {
    const source = await lines(
      'ttml',
      '<tt><body><div><p begin="00:05.0" end="7s"><span begin="5s" end="5.5s">东</span><span begin="5.5s" end="7s">风</span><span ttm:role="x-translation">East wind</span><span ttm:role="x-roman">dong feng</span></p><p begin="13s" dur="2s">后</p></div></body></tt>'
    )
    expect(source[1]).toMatchObject({
      text: '东风',
      time: 5,
      endTime: 7,
      sub: 'East wind',
      roman: 'dong feng'
    })
    expect(source[1].words[1].startTime).toBe(5.5)
    const list = withInterludes(source)
    expect(list.map((l) => l.time)).toEqual([0, 5, 7, 13])
    expect(list[currentLine(list, 9)].text).toBe('···')
    expect(source.length).toBe(3)
  })
  it('preserves subtitle translations and respects explicit end', async () => {
    const cue = await lines('srt', '1\n00:00:01,000 --> 00:00:02,020\n<b>Hello</b>\n你好')
    expect(cue[0]).toMatchObject({ time: 1, endTime: 2.02, text: 'Hello', sub: '你好' })
  })
  it('reads SAMI and SBV cue boundaries', async () => {
    const [a] = await lines(
      'smi',
      '<SAMI><BODY><SYNC Start=1000><P>春风<SYNC Start=2300><P>&nbsp;</BODY></SAMI>'
    )
    expect(a).toMatchObject({ time: 1, endTime: 2.3, text: '春风' })
    const [b] = await lines('sbv', '0:00:01.000,0:00:03.500\n风起')
    expect(b).toMatchObject({ time: 1, endTime: 3.5, text: '风起' })
  })
  it('reads JSON and plain lyrics', async () => {
    expect(
      (
        await lines(
          'json',
          JSON.stringify({ lrc: { lyric: '[00:00]歌' }, tlyric: { lyric: '[00:00]Song' } })
        )
      )[0].sub
    ).toBe('Song')
    expect((await lines('txt', '春风'))[0].time).toBe(-1)
  })
  it('skips an invalid sidecar and attaches separately timed translations', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lm-sidecar-'))
    try {
      const root = join(dir, 'track')
      await writeFile(root + '.ttml', '<tt/>')
      await writeFile(root + '.yrc', '[1000,2000](1000,2000,0)海')
      await writeFile(root + '.trans.lrc', '\uFEFF[00:01]Sea', 'utf16le')
      const result = await sidecar(root + '.mp3')
      expect(result?.translation).toBe('[00:01]Sea')
      expect(result?.lyric).toContain('<0,2000>海')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
describe('LX and audio properties', () => {
  it('only exposes compatible providers and selected metadata', () => {
    const sources = capabilities({
      wy: { type: 'music', actions: ['musicUrl'], qualitys: ['320k', '128k'] }
    })
    const t = {
      id: 'NC-1',
      title: 'Demo',
      artist: 'A',
      album: 'B',
      duration: 120,
      format: 'NC',
      source: 'NC',
      remote: { id: 1, secret: 'private' }
    }
    const query = musicQuery(t, 'hires', sources)
    expect(query?.info.type).toBe('320k')
    expect(JSON.stringify(query)).not.toContain('private')
    expect(musicQuery({ ...t, path: 'file.mp3' }, 128000, sources)).toBeUndefined()
    expect(() => musicQuery({ ...t, remote: { id: 1, isTrial: true } }, 128000, sources)).toThrow()
    expect(() => capabilities({ local: { type: 'music', actions: ['lyric'], qualitys: [] } })).toThrow()
  })
  it('rejects private addresses, non-HTTPS origins and unapproved external links', () => {
    for (const host of [
      '::1',
      '127.0.0.1',
      '192.168.3.12',
      '169.254.169.254',
      '172.31.0.1',
      '10.0.0.1',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.2'
    ])
      expect(publicAddress(host)).toBe(false)
    expect(publicAddress('8.8.8.8')).toBe(true)
    for (const url of [
      'file:///etc',
      'https://localhost/',
      'http://example.com',
      'https://foo.local',
      'https://user@example.org',
      'https://127.1/'
    ])
      expect(() => publicUrl(url)).toThrow()
    expect(commandSchema.safeParse({ type: 'aboutLink', target: 'file:///' }).success).toBe(false)
  })
  it('distinguishes local quality from unverified online preferences', () => {
    expect(qualityMark({ format: 'FLAC', bitDepth: 24, sampleRate: 96000 })).toBe('hr')
    expect(qualityMark({ format: 'FLAC' })).toBe('sq')
    expect(qualityMark({ format: 'MP3', bitrate: 192000 })).toBe('mq')
    expect(qualityMark({ format: 'MP3', bitrate: 128000 })).toBe('lq')
    expect(qualityMark({ format: 'NC', source: 'NC' }, 'MP3 · ≈320 kbps')).toBe('hq')
    expect(qualityMark({ format: 'NC', source: 'NC' })).toBeUndefined()
  })
})
