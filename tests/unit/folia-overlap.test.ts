import { afterEach, expect, it, vi } from 'vitest'
import { type MixDecision } from '../../src/core/autoMix'
import { songHandoff } from '../../src/folia/songHandoff'
import { audioHandoff } from '../../src/renderer/src/audio/audioHandoff'
import { overlapFeed, visualOverlap } from '../../src/renderer/src/audio/visualOverlap'
import { bindOverlap, overlapTarget } from '../../src/renderer/src/features/lyrics/foliaOverlap'
import { empty, type Bridge } from '../../src/shared/model'

vi.mock('../../src/renderer/src/audio/htdemucs/prepare', () => ({
  neuralPrep: () => ({ prepare: vi.fn(), take: vi.fn(), clear: vi.fn() })
}))
vi.mock('../../src/renderer/src/audio/transitionCue', () => ({ transitionCue: () => vi.fn() }))
vi.mock('../../src/renderer/src/features/video/movie', () => ({
  liveStream: () => false, endStream: vi.fn(), streamInfo: () => undefined
}))

const plan: MixDecision = {
  kind: 'crossfade', seconds: 6, exit: 100, entry: 7, lead: 2, rate: 1, pivot: 0.5,
  glide: false, gain: 1, release: 2, score: 1, clash: 0, beat: 0.5
}
function state() {
  const s = empty()
  s.session = 3
  s.playing = true
  s.next = 'b'
  s.nextKey = 'second'
  s.current = 'first'
  s.queue = [{ id: 'a', key: 'first' }, { id: 'b', key: 'second' }]
  s.autoMix = { session: 3, key: 'second', status: 'ready', plan }
  const a = { id: 'a', title: 'A', artist: 'Demo', album: 'First', duration: 120, format: 'WAV' }
  s.tracks = { a, b: { ...a, id: 'b', title: 'B', album: 'Second', cover: 'light://art/b?tile' } }
  s.themes = [{
    id: 'assigned', zh: '色彩', en: 'Color', image: '', mode: 'DARK', background: '#112233',
    colors: { textPrimary: '#efefef', accent: '#aaccff' }
  }]
  Object.assign(s.prefs, {
    style: 'monet', transition: 'automix', followOS: false, appearanceMode: 'theme', foliaColor: 'theme',
    songThemeMode: 'auto', songThemes: { b: 'assigned' }, mixTail: false, mixStems: false
  })
  return s
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('selects only the queued occurrence, its existing palette and registered artwork', () => {
  const s = state()
  const selected = overlapTarget(s, true)!
  expect(selected.song).toMatchObject({
    seed: 'b', songTitle: 'B', songArtist: 'Demo', songAlbum: 'Second', coverUrl: 'light://art/b?large',
    theme: { backgroundColor: '#112233', accentColor: '#aaccff' }
  })
  expect(selected.song).not.toHaveProperty('lines')
  s.tracks.b.cover = 'https://example.invalid/signed'
  expect(overlapTarget(s, true)?.song.coverUrl).toBeUndefined()
  s.prefs.foliaColor = 'original'
  expect(overlapTarget(s, true)?.song.theme.backgroundColor).toBe('#14141c')
  expect(overlapTarget(s, false)).toBeUndefined()
  for (const patch of [
    { playing: false }, { stopping: true }, { privateSession: true }, { privateTrack: true },
    { session: 4 }, { nextKey: 'stale' }, { next: 'a' }, { queue: [] }, { deferred: true }
  ]) expect(overlapTarget({ ...s, ...patch }, true)).toBeUndefined()
  for (const patch of [{ transition: 'normal' }, { style: 'miro' }, { historyPrivate: true }])
    expect(overlapTarget({ ...s, prefs: { ...s.prefs, ...patch } }, true)).toBeUndefined()
})

const scalar = (value: number) => ({ set: (v: number) => { value = v }, get: () => value })
function fixture(feed = overlapFeed()) {
  const target = overlapTarget(state(), true)!
  const show = vi.fn()
  const stage = songHandoff(scalar, show)
  stage.configure(target.session)
  const postMessage = vi.fn(message => stage.receive(message.overlap))
  const detach = bindOverlap({ postMessage }, target, feed)
  const shown = () => show.mock.calls.at(-1)?.[0]?.song
  return { feed, detach, stage, show, postMessage, shown }
}

it('ignores stale sessions and owners, coalesces immediate cancellation and only sends metadata on entry', async () => {
  const { feed, stage, show, shown, detach, postMessage } = fixture()
  for (const [token, key, id] of [[4, 'second', 'b'], [3, 'else', 'b'], [3, 'second', 'c']] as const) {
    feed.start(token, key, id, 6, 2).sample(0.6, 10)
    await Promise.resolve()
  }
  expect(show).not.toHaveBeenCalled()
  const first = feed.start(3, 'second', 'b', 6, 2)
  first.sample(0.6, 10)
  first.end()
  await Promise.resolve()
  expect(show).not.toHaveBeenCalled()
  const owner = feed.start(3, 'second', 'b', 6, 2)
  owner.sample(0.5, 10)
  await Promise.resolve()
  expect(shown()).toMatchObject({ seed: 'b', lines: [], currentLineIndex: -1 })
  const incoming = shown()
  expect(incoming.progress.get()).toBeCloseTo(0.15625)
  owner.sample(4 / 6, 11)
  first.end()
  await Promise.resolve()
  expect(show).toHaveBeenCalledOnce()
  expect(incoming.progress.get()).toBeCloseTo(0.5)
  expect(incoming.currentTime.get()).toBe(11)
  expect(postMessage.mock.calls.at(-1)?.[0].overlap.song).toBeUndefined()
  stage.configure(undefined)
  expect(shown()).toBeUndefined()
  owner.sample(0.9, 12)
  await Promise.resolve()
  expect(shown()).toBeUndefined()
  detach()
})

// Run the real audioHandoff and smartBlend with synthetic media clocks, no
// speakers, media requests, wall-clock interpolation or guessed transition times.
function mixer() {
  vi.useFakeTimers()
  const param = () => ({
    value: 0, cancelScheduledValues() {}, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}
  })
  const node = () => ({
    gain: param(), Q: param(), frequency: param(), connect: (next: unknown) => next, disconnect() {}
  })
  const ctx = {
    currentTime: 0, sampleRate: 44100, baseLatency: 0,
    createMediaElementSource: node, createGain: node, createWaveShaper: node, createBiquadFilter: node
  }
  const media = (time: number) => ({
    currentTime: time, paused: false, seeking: false, duration: 120, playbackRate: 1, defaultPlaybackRate: 1,
    readyState: 4, buffered: { length: 1, start: () => 0, end: () => 120 },
    play: vi.fn(async () => {}), pause() { this.paused = true }, load() {}, hasAttribute: () => false
  })
  const before = media(100), after = media(7)
  const report = vi.fn()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { createElement: () => after })
  const handoff = audioHandoff(
    ctx as unknown as AudioContext, before as unknown as HTMLVideoElement,
    { onWarmAudio: () => () => {}, report } as unknown as Bridge, () => 3, () => true,
    { reset() {} } as Parameters<typeof audioHandoff>[5], vi.fn()
  )
  const p = state().prefs
  const open = async () => {
    handoff.prepare('second', 'b', false, p, false)
    handoff.consider('automix', plan.seconds, p, plan)
    await vi.advanceTimersByTimeAsync(0)
  }
  const sample = async (seconds: number) => {
    ctx.currentTime = seconds
    before.currentTime = 100 + seconds
    after.currentTime = 7 + seconds
    await vi.advanceTimersByTimeAsync(16)
  }
  const f = fixture(visualOverlap)
  return { ...f, open, sample, p, handoff, before, after, report }
}

it('keeps the silent pickup hidden and settles only after the existing advance and promotion', async () => {
  const f = mixer()
  try {
    await f.open()
    await f.sample(2)
    expect(f.show).not.toHaveBeenCalled()
    await f.sample(3)
    expect(f.shown().progress.get()).toBeCloseTo(0.15625)
    expect(f.report).not.toHaveBeenCalled()
    await f.sample(4)
    expect(f.shown().progress.get()).toBeCloseTo(0.5)
    expect(f.report).toHaveBeenCalledWith(3, 'advance', 'second', 11)
    expect(f.handoff.promote(3, 'second', f.p, 6)).toBe(f.after)
    await Promise.resolve()
    expect(f.shown().progress.get()).toBe(1)
    expect(f.show).toHaveBeenCalledOnce()
    f.stage.configure(4)
    expect(f.shown()).toBeUndefined()
  } finally { f.detach(); f.handoff.close() }
})

it.each(['failed', 'pause', 'seek', 'changed', 'release'])('removes the pending picture on %s without promoting it', async reason => {
  const f = mixer()
  try {
    if (reason === 'failed') f.after.play.mockRejectedValueOnce(Error('fixture'))
    await f.open()
    await f.sample(3)
    if (reason === 'failed') expect(f.show).not.toHaveBeenCalled()
    else {
      expect(f.shown().seed).toBe('b')
      if (reason === 'pause') f.before.paused = true
      if (reason === 'seek') f.before.seeking = true
      if (reason === 'changed') f.handoff.retain('third', 'b', false)
      if (reason === 'release') f.handoff.stopOverlap()
      await f.sample(3.1)
    }
    expect(f.shown()).toBeUndefined()
    expect(f.report).not.toHaveBeenCalled()
  } finally { f.detach(); f.handoff.close() }
})
