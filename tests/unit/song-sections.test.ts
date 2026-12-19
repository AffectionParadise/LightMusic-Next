import { afterEach, expect, it, vi } from 'vitest'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { Library } from '../../src/main/library/library'
import { empty, type Local } from '../../src/shared/model'
import { installedSources } from '../../src/shared/sources'
import { songSections, type SongSection } from '../../src/shared/songSections'
import { sectionFields } from '../../src/services/catalogue/songSections'
import { requireSource } from '../../src/services/sources/registry'
import { SectionTimeline } from '../../src/main/playback/sectionTimeline'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))

const song = (source: string, remote: Record<string, unknown> = { id: '12' }): Local => ({
  id: source + '-12',
  title: 'Sample',
  artist: '',
  album: '',
  duration: 200,
  format: source,
  source,
  remote
})
const chorus = { kind: 'chorus', start: 84.346, end: 142.843 } as const
const refrain = { refrain_start: '84346', refrain_end: 142843 }
const file = { try_begin: 84346, try_end: 142843 }
const preview = { ...chorus, kind: 'preview' }
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps verified times on search hits without carrying the source billing container', () => {
  const kw = requireSource('KW').decode!({
    abslist: [
      { MUSICRID: 'MUSIC_12', SONGNAME: 'Sample', ARTIST: 'Singer', DURATION: '200', payInfo: refrain }
    ]
  })
  expect(kw[0]?.remote?.songSections).toEqual([chorus])
  expect(kw[0].remote).not.toHaveProperty('payInfo')
  const nc = requireSource('NC').decode!({
    result: {
      songs: [{ id: 12, name: 'Test', dt: 200000, chorus: [{ startTime: 84346, endTime: 142843 }] }]
    }
  })
  expect(nc[0].remote?.songSections).toEqual([chorus])
  const kg = requireSource('KG').decode!({
    data: {
      lists: [
        {
          ID: 12,
          SongName: 'Test',
          SingerName: 'Singer',
          FileHash: 'a'.repeat(32),
          Duration: 200,
          climaxStartMs: 4000,
          climaxEndMs: 9100
        }
      ]
    }
  })
  expect(kg[0].remote?.songSections).toEqual([{ kind: 'climax', start: 4, end: 9.1 }])
})

it('drops legacy audition fields on all sources and preserves other metadata and access flags', () => {
  const lib = new Library(join(tmpdir(), randomUUID()))
  for (const source of [...installedSources, 'custom']) {
    expect(sectionFields(source, { file, songSections: [preview] }, 200)).toEqual([])
    const track = song(source, {
      id: '12',
      ...file,
      file: { ...file, media_mid: 'recording' },
      isTrial: 1,
      songSections: [preview, chorus]
    })
    lib.add([track, song(source)])
    expect(track.remote).not.toHaveProperty('try_begin')
    expect(track.remote).not.toHaveProperty('try_end')
    expect(track.remote?.file).toEqual({ media_mid: 'recording' })
    expect(track.remote?.isTrial).toBe(1)
    expect(lib.data[track.id].remote?.songSections).toEqual([chorus])
  }
  const only = song('QQ', { id: '13', songSections: [preview] })
  lib.add([only])
  expect(only.remote).not.toHaveProperty('songSections')
})

it('removes old ranges on load and on the next normal save, leaving access checks intact', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lightmusic-sections-'))
  try {
    const path = join(folder, 'library.json')
    const track = song('QQ', { id: '12', file, songSections: [preview, chorus], isTrial: 1 })
    const lib = new Library(folder)
    lib.s.lists[0].ids.push(track.id)
    lib.save()
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    raw.data[track.id] = track
    writeFileSync(path, JSON.stringify(raw))
    const restored = new Library(folder)
    expect(restored.data[track.id].remote?.songSections).toEqual([chorus])
    expect(restored.s.tracks[track.id].restricted).toBe(true)
    expect(restored.s.tracks[track.id].restrictionHint).toBeUndefined()
    restored.save()
    const saved = JSON.parse(readFileSync(path, 'utf8')).data[track.id]
    expect(saved.remote.songSections).toEqual([chorus])
    expect(saved.remote.file).toEqual({})
    expect(saved.remote.isTrial).toBe(1)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

it('retains markers across sparse playlist updates only for the same recording', () => {
  const lib = new Library(join(tmpdir(), randomUUID()))
  const known = song('KW', { id: '12', songSections: [chorus] })
  lib.add([known, song('KW')])
  expect(lib.data[known.id].remote?.songSections).toEqual([chorus])
  lib.add([{ ...song('KW'), duration: 215 }])
  expect(lib.data[known.id].remote?.songSections).toBeUndefined()
  lib.add([known, song('KW', { id: '12', hash: 'other' })])
  expect(lib.data[known.id].remote?.songSections).toBeUndefined()
})

it('distinguishes a start without duration from a measured interval, a preview and unrelated playback limits', () => {
  expect(
    sectionFields(
      'QS',
      {
        chorus: { start: 70272, duration: 0 },
        first_vocal: { start: 14400 },
        playable_range: { start: 3200, end: 34000 }
      },
      200
    )
  ).toEqual([
    { kind: 'vocal', start: 14.4 },
    { kind: 'chorus', start: 70.272 }
  ])
  expect(sectionFields('QS', { chorus: { start: 42000, duration: 15500 } }, 200)).toEqual([
    { kind: 'chorus', start: 42, end: 57.5 }
  ])
  expect(sectionFields('QQ', { file }, 200)).toEqual([])
  expect(sectionFields('QQ', { file, chorus: { startSeconds: 43, endSeconds: 70 } }, 200)).toEqual([
    { kind: 'chorus', start: 43, end: 70 }
  ])
  expect(
    sectionFields('QQ', { file: { try_begin: 0, try_end: 30000 }, volume: { peak: 34 } }, 200)
  ).toEqual([])
  expect(
    sectionFields(
      'MG',
      { highlightStr: 'matched', playable_range: { start: 1000, end: 6000 }, clip: { startTime: 3000 } },
      200
    )
  ).toEqual([])
})

it('orders, deduplicates and bounds marks to the actual recording and drops invalid ranges', () => {
  const input = [
    null,
    chorus,
    { kind: 'chorus', start: 4 },
    { kind: 'chorus', start: 4, end: 13 },
    chorus,
    { kind: 'chorus', start: 0, end: 200 },
    { kind: 'vocal', start: 0 },
    { kind: 'chorus', start: NaN },
    { kind: 'climax', start: -1 },
    { kind: 'climax', start: 200 },
    { kind: 'climax', start: 1, end: 1 },
    { kind: 'other', start: 14 },
    { kind: 'preview', start: 30 },
    preview,
    { kind: 'climax', start: 150, end: 200.4 }
  ]
  expect(songSections(input, 200)).toEqual([
    { kind: 'chorus', start: 4, end: 13 },
    chorus,
    { kind: 'climax', start: 150, end: 200 }
  ])
  expect(songSections([chorus], 100)).toEqual([])
  expect(
    sectionFields('NC', { chorus: [{ startTime: '3s' }, { startTime: 23000, endTime: 1000 }] }, 200)
  ).toEqual([])
})

it('matches recording IDs across all five detail responses, including reordered rows and hashes', async () => {
  const hash = 'A'.repeat(32)
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const read = async (source: string, data: unknown, remote?: Record<string, unknown>) => {
    request.mockResolvedValueOnce(Response.json(data))
    return requireSource(source).songSections!(song(source, remote), new AbortController().signal)
  }
  expect(
    await read('NC', {
      code: 200,
      chorus: [
        { id: 99, startTime: 3000 },
        { id: 12, startTime: 84498, endTime: 142301 }
      ]
    })
  ).toEqual([{ kind: 'chorus', start: 84.498, end: 142.301 }])
  expect(
    await read(
      'KG',
      {
        status: 1,
        data: [
          { hash: 'B'.repeat(32), start_time: 1500 },
          { hash, start_time: '84170', timelength: '58000' }
        ]
      },
      { hash: hash.toLowerCase() }
    )
  ).toEqual([{ kind: 'climax', start: 84.17, end: 142.17 }])
  expect(await read('KW', { data: { musicrid: 'MUSIC_12', payInfo: refrain } })).toEqual([chorus])
  expect(
    await read('QQ', { code: 0, req: { code: 0, data: { track_info: { mid: '12', file } } } })
  ).toEqual([])
  expect(
    await read('QQ', { code: 0, req: { code: 0, data: { track_info: { mid: '12', file, chorus: { startMs: 12000, endMs: 27000 } } } } })
  ).toEqual([{kind:'chorus', start:12, end:27}])
  expect(
    await read('QS', { seo_track: { track: { id: '12', chorus: { start: 70272, duration: 0 } } } })
  ).toEqual([{ kind: 'chorus', start: 70.272 }])
  expect(
    await read('QS', { seo_track: { track: { id: '13', chorus: { start: 70272, duration: 0 } } } })
  ).toEqual([])
})

it('never lets a late reply overwrite a replacement recording in the same session', async () => {
  vi.useFakeTimers()
  const s = empty(),
    timeline = new SectionTimeline(),
    publish = vi.fn()
  let finish!: (parts: SongSection[]) => void
  const read = vi.spyOn(requireSource('NC'), 'songSections').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  timeline.sync(s, song('NC'), publish)
  await vi.advanceTimersByTimeAsync(220)
  expect(read).toHaveBeenCalledTimes(1)
  timeline.sync(s, song('KW', { id: 12, payInfo: refrain }), publish)
  expect(read.mock.calls[0][1].aborted).toBe(true)
  finish([{ kind: 'vocal', start: 4 }])
  await vi.advanceTimersByTimeAsync(0)
  expect(s.songSections).toEqual([chorus])
  expect(publish).not.toHaveBeenCalled()
  timeline.stop()
})

it('debounces skipping, reuses successful results and skips lookups for disabled markers and videos', async () => {
  vi.useFakeTimers()
  const s = empty(),
    timeline = new SectionTimeline(),
    publish = vi.fn(),
    track = song('NC')
  const read = vi.spyOn(requireSource('NC'), 'songSections').mockResolvedValue([chorus])
  timeline.sync(s, track, publish)
  timeline.sync(s, { ...track, video: true }, publish)
  await vi.advanceTimersByTimeAsync(250)
  expect(read).not.toHaveBeenCalled()
  timeline.sync(s, track, publish)
  timeline.sync(s, track, publish)
  await vi.advanceTimersByTimeAsync(250)
  expect(publish).toHaveBeenCalledTimes(1)
  expect(s.songSections).toEqual([chorus])
  s.prefs.showSongSections = false
  timeline.sync(s, track, publish)
  timeline.sync(s, song('NC', { id: '99' }), publish)
  await vi.advanceTimersByTimeAsync(250)
  expect(s.songSections).toBeUndefined()
  s.prefs.showSongSections = true
  timeline.sync(s, { ...track }, publish)
  expect(s.songSections).toEqual([chorus])
  await vi.advanceTimersByTimeAsync(250)
  expect(read).toHaveBeenCalledTimes(1)
  timeline.stop()
})

it('keeps a known vocal entry on failure and follows explicitly named local chapters', async () => {
  vi.useFakeTimers()
  const s = empty(),
    timeline = new SectionTimeline(),
    publish = vi.fn()
  vi.spyOn(requireSource('QS'), 'songSections').mockRejectedValue(new Error('unavailable'))
  timeline.sync(s, song('QS', { id: '12', first_vocal: { start: 1500 } }), publish)
  await vi.advanceTimersByTimeAsync(250)
  expect(s.songSections).toEqual([{ kind: 'vocal', start: 1.5 }])
  expect(publish).not.toHaveBeenCalled()
  const local = {
    ...song(''),
    path: 'sample.flac',
    chapters: [
      { label: 'Chorus 2', time: 40 },
      { label: 'Bridge', time: 54 },
      { label: '高潮', time: 81 }
    ]
  }
  timeline.sync(s, local, publish)
  expect(s.songSections).toEqual([
    { kind: 'chorus', start: 40, end: 54 },
    { kind: 'climax', start: 81 }
  ])
  timeline.sync(s, undefined, publish)
  expect(s.songSections).toBeUndefined()
})
