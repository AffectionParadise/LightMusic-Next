import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, rm, truncate } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ChorusAudio, estimatedChorus, lyricRepeats, type ChorusScan } from '../../src/core/chorus'
import { scanPcm } from '../../src/core/chorusScan'
import { empty, type Local } from '../../src/shared/model'
import { SectionTimeline } from '../../src/main/playback/sectionTimeline'
import { AudioCache } from '../../src/main/playback/mediaBuffer'
import { displayChanges, exportDisplay } from '../../src/main/preferences/displayTransfer'
import { update } from '../../src/main/preferences/preferences'
import { requireSource } from '../../src/services/sources/registry'
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function phrase(from: number, starts: number[], ends?: number[], ids?: number[]) {
  return starts.map((time, i) => ({
    time: time + from,
    words: [],
    text: '山海间的风和云' + (ids?.[i] ?? i),
    endTime: ends ? ends[i] + from : undefined
  }))
}
it('recognizes the slower entrance after a repeated fast lead-in', () => {
  const part = (t: number) =>
    phrase(
      t,
      [0, 2, 4, 6, 8, 10, 12, 14, 20, 26, 32, 38, 44, 50, 56, 62],
      [1, 3, 5, 7, 9, 11, 13, 16, 25, 31, 37, 43, 49, 55, 61, 67]
    )
  const result = estimatedChorus(lyricRepeats([...part(46), ...part(142)], 235))
  expect(result.map((r) => r.start)).toEqual([66, 162])
})
it('continues through comparable breathing gaps on opposite sides of four seconds', () => {
  const part = (t: number, end: number) =>
    phrase(
      t,
      [0, 4, 8, 16, 20, 24, 28, 32, 36, 40, 44],
      [3, 7, end, 19, 23, 27, 31, 35, 39, 43, 47],
      [0, 1, 2, 3, 4, 5, 6, 3, 4, 5, 6]
    )
  expect(
    estimatedChorus(lyricRepeats([...part(25, 12.2), ...part(85, 11.8)], 150)).map((r) => r.start)
  ).toEqual([25, 85])
})
it('keeps a long unbroken line intact and discounts a short echo of the second half', () => {
  const starts = [0, 2, 6, 9, 12, 22, 33, 46, 56, 62, 68, 74, 80, 88, 91]
  const result = estimatedChorus(
    lyricRepeats(
      [...phrase(35, starts), ...phrase(135, starts), ...phrase(264, [0, 10, 16], [10, 16, 22], [7, 8, 9])],
      300
    )
  )
  expect(result.map((r) => r.start)).toEqual([35, 135])
})
it('rejects a metronomic loop, a constant pitch, silence and an unrelated second passage', () => {
  const pcm = new Int16Array(8000 * 50)
  expect(scanPcm(pcm).sections).toEqual([])
  for (const mode of ['beat', 'constant', 'unrelated']) {
    for (let i = 0; i < pcm.length; i++) {
      const t = i / 8000
      const note =
        mode === 'constant'
          ? 330
          : mode === 'beat'
            ? 220 + (Math.floor(t * 2) % 4) * 120
            : 180 + Math.floor(t) * 22
      const amp = mode === 'beat' ? 4000 : t % 20 >= 6 ? 8000 : 400
      pcm[i] = amp * Math.sin(2 * Math.PI * t * note)
    }
    expect(scanPcm(pcm).sections, mode).toEqual([])
  }
})
const track: Local = {
  id: 'a',
  title: 'Test',
  artist: '',
  album: '',
  path: 'a.wav',
  format: 'WAV',
  duration: 90
}
const result: ChorusScan = {
  frames: [],
  sections: [{ kind: 'chorus', estimate: 'audio', start: 20, end: 42 }]
}
it('cancels stale scans during switches and ignores their late results', async () => {
  vi.useFakeTimers()
  const s = empty(),
    publish = vi.fn()
  let done!: (scan: ChorusScan) => void
  const read = vi.fn(
    (_t: Local, _key: string, _duration: number, _signal: AbortSignal) =>
      new Promise<ChorusScan>((resolve) => {
        done = resolve
      })
  )
  const timeline = new SectionTimeline({ key: (t) => t.id, read })
  timeline.sync(s, track, publish)
  await vi.advanceTimersByTimeAsync(400)
  expect(read).toHaveBeenCalledOnce()
  const stale = done
  const next = { ...track, id: 'b' }
  timeline.sync(s, next, publish)
  expect(read.mock.calls[0][3].aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(400)
  stale(result)
  await vi.advanceTimersByTimeAsync(1)
  expect(s.songSections).toBeUndefined()
  done(result)
  await vi.advanceTimersByTimeAsync(1)
  expect(s.songSections).toEqual(result.sections)
  expect(publish).toHaveBeenCalledOnce()
  s.prefs.preAnalyzeChorus = false
  timeline.sync(s, next, publish)
  expect(s.songSections).toBeUndefined()
  s.prefs.preAnalyzeChorus = true
  timeline.sync(s, { ...track, chapters: [{ label: '副歌', time: 8 }] }, publish)
  await vi.advanceTimersByTimeAsync(500)
  expect(read).toHaveBeenCalledTimes(2)
  expect(s.songSections?.[0].start).toBe(8)
  timeline.stop()
})
it('does not start analysis while a source lookup is pending or after an official cue', async () => {
  vi.useFakeTimers()
  const s = empty(),
    read = vi.fn(),
    publish = vi.fn()
  const timeline = new SectionTimeline({ key: () => 'cache-id', read })
  const lookup = vi
    .spyOn(requireSource('MG'), 'songSections')
    .mockResolvedValue([{ kind: 'chorus', start: 19 }])
  timeline.sync(s, { ...track, path: undefined, source: 'MG', remote: { id: '123' } }, publish)
  await vi.advanceTimersByTimeAsync(800)
  expect(lookup).toHaveBeenCalledOnce()
  expect(read).not.toHaveBeenCalled()
  expect(s.songSections).toEqual([{ kind: 'chorus', start: 19 }])
  timeline.stop()
})
it('only wakes for the matching full cache entry, validates size and handles cancellation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'chorus-read-'))
  const cache = new AudioCache(dir)
  const write = async (key: string, n: number) => {
    const writer = await cache.begin(
      key,
      new Response(null, { headers: { 'content-length': '100' } }),
      'HQ'
    )
    await writer!.write(new Uint8Array(n))
    await writer!.finish(true)
  }
  try {
    const ctrl = new AbortController()
    const ready = vi.fn()
    const waiting = cache.completeFile('current', ctrl.signal).then((x) => {
      ready(x)
      return x
    })
    await write('current', 80)
    await write('other', 100)
    expect(ready).not.toHaveBeenCalled()
    await write('current', 100)
    const file = await waiting
    expect(file?.size).toBe(100)
    expect(await cache.completeFile('current', ctrl.signal)).toEqual(file)
    expect(cache.metrics().hits).toBe(0)
    await truncate(file!.path, 50)
    expect(await cache.completeFile('current', ctrl.signal)).toBeUndefined()
    const cancelled = cache.completeFile('uncached', ctrl.signal)
    ctrl.abort()
    expect(await cancelled).toBeUndefined()
  } finally {
    cache.clear()
    await rm(dir, { recursive: true, force: true })
  }
})

it('selects a shorter hook only if both audio and lyric entrances agree', () => {
  const frames = Array.from({ length: 420 }, (_, i) => ({ shape: Float32Array.of(i % 5, 1), energy: 50 }))
  const candidates = [
    {
      strong: true,
      score: 39,
      ranges: [
        { start: 35, end: 67 },
        { start: 150, end: 182 }
      ]
    },
    {
      strong: true,
      score: 20,
      ranges: [
        { start: 75, end: 90 },
        { start: 125, end: 140 }
      ]
    }
  ]
  const from = (second: number) =>
    new ChorusAudio({
      frames,
      sections: [74, second].map((start) => ({ kind: 'chorus', start, end: start + 16, estimate: 'audio' }))
    })
  expect(estimatedChorus(candidates, from(124))[0]).toMatchObject({ start: 75, estimate: 'combined' })
  expect(estimatedChorus(candidates, from(145))[0]?.start).toBe(35)
})
it('defaults to pre-analysis, validates settings and transfers the choice without enabling disk caching', () => {
  const prefs = empty().prefs
  update(prefs, { preAnalyzeChorus: 'false' })
  expect(prefs.preAnalyzeChorus).toBe(true)
  update(prefs, { preAnalyzeChorus: false, diskCache: true })
  expect(displayChanges(exportDisplay(prefs), empty().prefs).patch).toEqual({ preAnalyzeChorus: false })
})
