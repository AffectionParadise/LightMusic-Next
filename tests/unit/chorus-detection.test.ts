import { it, expect, vi, afterEach } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import { ChorusAudio, estimatedChorus, lyricRepeats } from '../../src/core/chorus'
import { SectionTimeline } from '../../src/main/playback/sectionTimeline'
import { requireSource } from '../../src/services/sources/registry'

const track: Local = {
  id: 'x',
  title: 'Sample',
  artist: '',
  album: '',
  duration: 60,
  format: 'wav',
  path: 'x.wav'
}
const lines = [
  'intro',
  '风吹过空旷的街道',
  '你站在灯塔下',
  '我们会再次相遇',
  'quiet',
  '风吹过空旷的街道！',
  '你站在灯塔下',
  '我们会再次相遇',
  'end'
].map((text, i) => ({ text, time: [0, 6, 10, 14, 20, 26, 30, 34, 40][i], words: [] }))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('identifies the repeated block using original lines and applies the lyric offset once', () => {
  const input = lines.map((l) => ({ ...l, roman: 'same', sub: 'same' }))
  expect(estimatedChorus(lyricRepeats(input, 60, 0.75))).toEqual([
    { kind: 'chorus', start: 5.25, end: 19.25, estimate: 'lyrics' },
    { kind: 'chorus', start: 25.25, end: 39.25, estimate: 'lyrics' }
  ])
  for (const malformed of [
    input.map((l) => ({ ...l, time: -1 })),
    input.map((l) => ({ ...l, text: 'same words' })),
    input.slice(0, 5),
    Array(1601).fill(input[1])
  ]) {
    expect(estimatedChorus(lyricRepeats(malformed, 60))).toEqual([])
  }
})

function audio(mode: 'phrases' | 'constant' | 'silent' | 'skipped' | 'different') {
  const audio = new ChorusAudio()
  for (let i = 0; i <= 400; i++) {
    const time = i / 10
    if (mode === 'skipped' && time >= 6 && time < 20) continue
    const slot = Math.floor(time) % 20
    const loud = slot >= 6
    const bins = Array(512).fill(mode === 'silent' ? 0 : loud ? 70 : 15)
    if (loud && mode !== 'silent')
      bins[mode === 'constant' ? 5 : mode === 'different' && time >= 26 ? 70 : 3 + ((slot * 3) % 13)] = 220
    if (audio.sample(time, bins)) audio.detect()
  }
  return audio
}
it('uses audio to corroborate short refrains and ignores stationary loudness, silence and missing data', () => {
  expect(estimatedChorus([], audio('phrases')).map((p) => [p.start, p.end])).toEqual([
    [6, 20],
    [26, 40]
  ])
  const weak = lyricRepeats(
    lines.filter((_, i) => i !== 3 && i !== 7),
    60
  )
  expect(estimatedChorus(weak)).toEqual([])
  expect(estimatedChorus(weak, audio('phrases'))[0]?.estimate).toBe('combined')
  for (const mode of ['constant', 'silent', 'skipped', 'different'] as const) {
    const sample = audio(mode)
    expect(estimatedChorus(weak, sample)).toEqual([])
    expect(estimatedChorus([], sample)).toEqual([])
  }
})
it('keeps authoritative marks and never restores audition ranges when estimates are hidden', () => {
  const s = empty(),
    timeline = new SectionTimeline(),
    publish = vi.fn()
  timeline.sync(s, track, publish)
  s.lines = lines
  timeline.sync(s, track, publish)
  expect(s.songSections?.map((x) => x.start)).toEqual([6, 26])
  s.prefs.autoDetectChorus = false
  timeline.sync(s, track, publish)
  expect(s.songSections).toBeUndefined()
  s.prefs.autoDetectChorus = true
  const known = {
    ...track,
    chapters: [
      { time: 9, label: '副歌' },
      { time: 19, label: '间奏' },
      { time: 41, label: '高潮' }
    ]
  }
  timeline.sync(s, known, publish)
  expect(s.songSections).toEqual([
    { kind: 'chorus', start: 9, end: 19 },
    { kind: 'climax', start: 41 }
  ])
  s.prefs.showChorus = false
  timeline.sync(s, known, publish)
  expect(s.songSections).toEqual([{ kind: 'climax', start: 41 }])
  s.prefs.showChorus = true
  const preview = {
    ...track,
    source: 'QQ',
    path: undefined,
    remote: { file: { try_begin: 3000, try_end: 17000 } }
  }
  timeline.sync(s, preview, publish)
  expect(s.songSections?.[0].estimate).toBe('lyrics')
  s.prefs.showChorus = false
  timeline.sync(s, preview, publish)
  expect(s.songSections).toBeUndefined()
  timeline.stop()
})
it('waits for the provider, falls back on failure and skips video and spoken programs', async () => {
  vi.useFakeTimers()
  const s = empty(),
    timeline = new SectionTimeline(),
    publish = vi.fn()
  s.lines = lines
  const mg = { ...track, path: undefined, source: 'MG', remote: { id: '12' } }
  vi.spyOn(requireSource('MG'), 'songSections').mockRejectedValue(new Error('unavailable'))
  timeline.sync(s, mg, publish)
  expect(s.songSections).toBeUndefined()
  await vi.advanceTimersByTimeAsync(200)
  expect(publish).toHaveBeenCalledTimes(1)
  expect(s.songSections?.[0].estimate).toBe('lyrics')
  for (const other of [
    { ...mg, source: 'XM' },
    { ...track, video: true },
    { ...track, duration: 1800 }
  ]) {
    timeline.sync(s, other, publish)
    expect(s.songSections).toBeUndefined()
  }
  timeline.stop()
})
it('takes only the matching Migu chorus timestamp in ms, never the audition start or duration', async () => {
  const read = requireSource('MG').songSections!
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        resource: [
          { copyrightId: 'no', chorusStartTime: '9000' },
          { copyrightId: '12', chorusStartTime: '84099', auditionsStartTime: 83, auditionsLength: 60 }
        ]
      })
    )
    .mockResolvedValueOnce(Response.json({ resource: [{ copyrightId: 'no', chorusStartTime: '9000' }] }))
  vi.stubGlobal('fetch', fetch)
  const item = { ...track, remote: { id: '12' }, duration: 240 }
  const signal = new AbortController().signal
  expect(await read(item, signal)).toEqual([{ kind: 'chorus', start: 84.099 }])
  expect(await read(item, signal)).toEqual([])
})
it.each(['HF', 'GG'])(
  'uses the exact embedded recording for %s, skipping direct uploads',
  async (source) => {
    const read = requireSource(source).songSections!
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const page = '<div class="abc-splayer-player" data-type="kuwo" data-href="123"></div>'
    fetch
      .mockResolvedValueOnce(new Response(page))
      .mockResolvedValueOnce(new Response('<audio src="/clip.mp3"></audio>' + page))
    const kw = vi
      .spyOn(requireSource('KW'), 'songSections')
      .mockResolvedValue([{ kind: 'chorus', start: 10 }])
    const item = { ...track, path: undefined, source, remote: { id: '99' } }
    const signal = new AbortController().signal
    expect(await read(item, signal)).toEqual([{ kind: 'chorus', start: 10 }])
    expect(kw.mock.calls[0][0].remote?.id).toBe('123')
    expect(await read({ ...item }, signal)).toEqual([])
    expect(kw).toHaveBeenCalledTimes(1)
  }
)
