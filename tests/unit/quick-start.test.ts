import { describe, expect, it } from 'vitest'
import {
  candidate,
  firstCandidate,
  guidePlayback,
  guideMedia,
  importOutcome,
  afterImport,
  playbackSample,
  type GuideTask
} from '../../src/core/quickStart'
import type { Track } from '../../src/shared/model'
import { guideImportSchema } from '../../src/main/commands'
import { restrictionHint } from '../../src/shared/access'

const song = (id: string, extra: Partial<Track> = {}): Track => ({
  id,
  title: id,
  artist: '',
  album: '',
  duration: 25,
  format: 'wav',
  ...extra
})
const a = song('a'),
  b = song('b')
const video = song('v', { video: true }),
  missing = song('lost', { missing: true })
describe('Quick start · imports', () => {
  it('G02 keeps cancellation and empty directories separate from failures', () => {
    expect(importOutcome([], ['old'])).toEqual({ kind: 'empty' })
    for (const kind of ['cancelled', 'empty', 'failed', 'listMissing'] as const)
      expect(afterImport({ kind }, true)).toMatchObject({ phase: 'choose', folder: true, result: { kind } })
  })
  it('G04 selects only from the request even if a watcher appended other files', () => {
    expect(importOutcome([a, a], ['a', 'watcher'])).toEqual({
      kind: 'imported',
      added: 0,
      updated: 1,
      candidateId: 'a'
    })
    const result = importOutcome([a, b, a, b], ['a', 'watcher'])
    expect(result).toEqual({ kind: 'imported', added: 1, updated: 1, candidateId: 'b' })
    expect(afterImport(result, false)).toMatchObject({ phase: 'pick', target: 'b', page: 'local' })
  })
  it('G05 prefers available audio, keeps video as fallback and never chooses missing files', () => {
    expect(firstCandidate([undefined, video, missing, a])).toBe(a)
    expect(firstCandidate([missing, video])).toBe(video)
    expect(afterImport(importOutcome([missing], []), false).phase).toBe('choose')
  })
  it('G08 rejects restricted and catalogue-only suggestions', () => {
    for (const extra of [{ restricted: true }, { source: 'LZ', album: '专辑' }, { source: 'unknown' }])
      expect(candidate(song('x', extra))).toBeUndefined()
  })
  it('G08 reports only explicit provider reasons, never attributes a generic block to sign-in', () => {
    expect(restrictionHint({ ...a, remote: { isTrial: 1 } })).toBeUndefined()
    expect(restrictionHint({ ...a, restricted: true, remote: { needLogin: true } })).toBe('login')
    expect(restrictionHint({ ...a, restricted: true, remote: { isTrial: '0' } })).toBeUndefined()
    expect(restrictionHint({ ...a, remote: { isVip: true } })).toBeUndefined()
  })
  it('accepts only bounded picker and drop requests', () => {
    for (const value of ['files', 'folder', ['song.wav']])
      expect(guideImportSchema.parse(value)).toEqual(value)
    for (const value of [
      null,
      'file',
      { kind: 'folder' },
      [],
      [''],
      [false],
      ['x'.repeat(32769)],
      Array(20001).fill('a')
    ])
      expect(guideImportSchema.safeParse(value).success).toBe(false)
  })
})
describe('Quick start · media evidence', () => {
  const state = { session: 7, startedSession: 7, playing: true, error: '' }
  const clock = { session: 7, time: 2 }
  const waiting: GuideTask = { page: 'local', target: 'b', phase: 'starting', session: 6 }
  it('G03 requires two advancing samples after a reported start', () => {
    const first = playbackSample(undefined, state, clock)
    const second = playbackSample(first, state, { ...clock, time: 2.04 })
    expect(first?.ticks).toBe(0)
    expect(second?.ticks).toBe(1)
    expect(playbackSample(second, state, { ...clock, time: 2.08 })?.ticks).toBe(2)
    expect(guidePlayback(waiting, 'b', 7, true, false)).toMatchObject({
      phase: 'explore',
      target: 'b',
      session: 7
    })
  })
  it('G06 ignores seeks, stale clocks, old song responses, pause and deferred starts', () => {
    const first = playbackSample(undefined, state, clock)
    for (const time of [0, 2, 12]) expect(playbackSample(first, state, { ...clock, time })?.ticks).toBe(0)
    for (const patch of [
      { startedSession: 6 },
      { playing: false },
      { deferred: true },
      { error: 'failed' }
    ])
      expect(playbackSample(first, { ...state, ...patch }, clock)).toBeUndefined()
    expect(playbackSample(first, state, { ...clock, session: 6 })).toBeUndefined()
    expect(guidePlayback(waiting, 'a', 6, true, false)).toBe(waiting)
    expect(guidePlayback(waiting, 'a', 6, false, true)).toBe(waiting)
    expect(guidePlayback(waiting, 'a', 7, true, false)).toBe(waiting)
    expect(guidePlayback(waiting, 'a', 7, false, true)).toBe(waiting)
    expect(guidePlayback(waiting, 'b', 6, false, true)).toBe(waiting)
  })
  it('G10 keeps video, graphic, instrumental and absent lyrics distinct', () => {
    const empty = { lines: [] }
    expect(guideMedia(video, empty)).toBe('video')
    expect(guideMedia(a, empty)).toBe('missing')
    expect(guideMedia(a, { ...empty, loadingLyrics: true })).toBe('loading')
    expect(guideMedia(a, { ...empty, lyricGraphic: 4 })).toBe('graphic')
    expect(guideMedia(song('b', { genre: '纯音乐' }), empty)).toBe('instrumental')
    const line = { text: '纯音乐，请欣赏', time: 0, words: [] }
    expect(guideMedia(a, { lines: [line] })).toBe('instrumental')
    expect(guideMedia(a, { lines: [{ ...line, text: '清晨' }] })).toBe('lyrics')
  })
  it('G07 leaves a failed target available for retry, and does not reopen after dismissal', () => {
    const failed = guidePlayback(waiting, 'b', 7, false, true)
    expect(failed).toMatchObject({ phase: 'pick', target: 'b', failed: true })
    const idle: GuideTask = { phase: 'idle', page: 'local' }
    expect(guidePlayback(idle, 'b', 7, true, false)).toBe(idle)
  })
})
