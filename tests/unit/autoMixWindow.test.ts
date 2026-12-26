import { expect, it, vi } from 'vitest'
import { AutoMix } from '../../src/main/playback/autoMix'
import { defaults, type Local, type State } from '../../src/shared/model'
import { windowStamp } from '../../src/core/autoMix'
import { repeatFadeOffset } from '../../src/core/repeatFade'
import { files, verified } from '../../src/services/mixCatalog'
import { MiB, readAhead, type AudioCache } from '../../src/main/playback/mediaBuffer'
import { publishListener } from '../../src/services/integrations/sourceAccount'
import { runMixTask } from '../../src/main/playback/mixTask'
import { decodeChorus } from '../../src/main/playback/chorusAnalysis'

vi.mock('../../src/main/playback/mixTask', () => ({ runMixTask: vi.fn() }))
vi.mock('../../src/main/playback/chorusAnalysis', () => ({
  decodeChorus: vi.fn(async () => new Int16Array(44100 * 2 * 30))
}))
vi.mock('../../src/services/mixCatalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/mixCatalog')>()),
  verified: vi.fn()
}))
function fixture(override: object = {}) {
  const prefs = {
    ...defaults,
    transition: 'automix',
    mixStems: true,
    mixNeural: true,
    mixMax: 8,
    mixBeatModel: false
  }
  const state = {
    prefs,
    session: 42,
    nextKey: 'B',
    playing: true,
    duration: 30,
    time: 1,
    lines: [],
    mixFiles: files.map((f) => f[1]),
    mixDevices: [],
    ...override
  } as unknown as State
  const local = (id: string) =>
    ({ id, path: id === 'a' ? 'package.json' : 'package-lock.json', duration: 30, title: id }) as Local
  const a = local('a'),
    b = local('b')
  const cache = { key: () => '' } as unknown as AudioCache
  const mix = new AutoMix(
    '',
    '',
    () => '',
    cache,
    () => {}
  )
  const sync = (next = b) => mix.sync(state, a, next, state.prefs)
  return { mix, state, a, b, sync, cache }
}

it.each([{ mePlayback: true }, { lxPlayback: { used: true } }, { tools: { stopAt: 15, notes: {} } }])(
  'keeps unsupported transports outside dual deck analysis %j',
  (override) => {
    const { sync, state } = fixture(override)
    sync()
    expect(state.autoMix?.status).toBe('unsupported')
  }
)
function mockAnalysis(duration = 30) {
  const grid = { bpm: 120, confidence: 1, bars: Array.from({ length: duration / 2 }, (_, i) => 2 * i), stable: true }
  const features = {
    level: -14,
    levels: Array(duration * 10).fill(-14),
    duration,
    head: 0,
    tail: duration,
    vocals: Array(duration * 10).fill(0),
    intro: grid,
    outro: grid,
    models: [],
    sections: [],
    key: 0
  }
  vi.mocked(runMixTask).mockClear().mockResolvedValue(features)
  return features
}
it('analyzes a single-track repeat once and produces a self-transition plan', async () => {
  const { sync, mix, state, a } = fixture()
  state.prefs.mode = 101
  state.current = 'B'
  mockAnalysis()
  sync(a)
  await vi.waitFor(() => expect(state.autoMix?.status).toBe('ready'))
  expect(state.autoMix?.plan).toBeDefined()
  expect(vi.mocked(runMixTask)).toHaveBeenCalledTimes(1)
  mix.stop()
})
it('uses separate head and tail PCM for an extended repeat and publishes before optional models finish', async () => {
  const { sync, mix, state, a } = fixture({ current: 'B', duration: 70 })
  state.prefs.mode = 101
  a.duration = 70
  const features = mockAnalysis(70)
  const samples = new Int16Array(44100 * 2 * 70)
  samples.fill(17, 0, 44100 * 2 * 30)
  samples.fill(41, 44100 * 2 * 40)
  vi.mocked(decodeChorus).mockResolvedValueOnce(samples)
  vi.mocked(verified).mockResolvedValue(Buffer.alloc(1))
  let complete!: () => void
  const slow = new Promise<typeof features>(resolve => { complete = () => resolve(features) })
  vi.mocked(runMixTask).mockImplementationOnce(async (_, _signal, progress) => {
    progress(features)
    return slow
  })
  sync(a)
  try {
    await vi.waitFor(() => expect(state.autoMix?.status).toBe('ready'))
    expect(vi.mocked(runMixTask).mock.calls[0][0].side).toBeUndefined()
    const cut = await mix.neuralWindow(state, 42, 'B', windowStamp(state.autoMix!.plan!))
    expect(cut?.pcm.map(edge => edge[0])).toEqual([41, 17])
    expect(runMixTask).toHaveBeenCalledTimes(1)
  } finally {
    mix.stop()
    complete()
  }
})
it('handles failed self-analysis without publishing a plan or leaving a pending job', async () => {
  const { sync, mix, state, a } = fixture({ current: 'B' })
  state.prefs.mode = 101
  mockAnalysis()
  vi.mocked(runMixTask).mockRejectedValueOnce(Error('decoder stopped'))
  sync(a)
  await vi.waitFor(() => expect(state.autoMix?.status).toBe('unavailable'))
  expect(state.autoMix?.plan).toBeUndefined()
  mix.stop()
})
it.each([100, 101, 102, 103, 104])('does not treat duplicate IDs in different occurrences as a repeat in mode %i', mode => {
  const { sync, mix, state, a } = fixture({ current: 'A' })
  state.prefs.mode = mode
  sync(a)
  expect(state.autoMix?.status).toBe('unsupported')
  mix.stop()
})
it('rejects wrong sessions, stale plans, repeated windows and late model reads', async () => {
  const { sync, mix, state } = fixture()
  mockAnalysis()
  const weights = vi.mocked(verified).mockClear()
  weights.mockResolvedValue(Buffer.alloc(1))
  sync()
  await vi.waitFor(() => expect(state.autoMix?.neural).toBe(true))
  const plan = state.autoMix!.plan!
  const stamp = windowStamp(plan)
  expect(await mix.neuralWindow(state, 41, 'B', stamp)).toBeUndefined()
  expect(await mix.neuralWindow(state, 42, 'C', stamp)).toBeUndefined()
  expect(await mix.neuralWindow(state, 42, 'B', stamp + '0')).toBeUndefined()
  expect(weights).not.toHaveBeenCalled()
  const cut = await mix.neuralWindow(state, 42, 'B', stamp)
  expect(cut!.pcm[0].length).toBeLessThanOrEqual(2 * Math.ceil(44100 * plan.seconds))
  expect(cut!.pcm[1].length).toBeLessThanOrEqual(2 * Math.ceil(44100 * plan.seconds * plan.rate))
  expect(await mix.neuralWindow(state, 42, 'B', stamp)).toBeUndefined()
  state.session++
  sync()
  await vi.waitFor(() => expect(state.autoMix?.neural).toBe(true))
  expect(runMixTask).toHaveBeenCalledTimes(2)
  const late = mix.neuralWindow(state, 43, 'B', windowStamp(state.autoMix!.plan!))
  mix.stop()
  expect(await late).toBeUndefined()
  expect(weights).toHaveBeenCalledTimes(2)
})

function onlinePair() {
  mockAnalysis()
  const pair = fixture({ current: 'A', next: 'b' })
  for (const track of [pair.a, pair.b]) {
    delete track.path
    track.source = 'NC'
    track.format = 'NC'
  }
  return pair
}

function stream() {
  const chunks = [Buffer.alloc(512, 1), Buffer.alloc(512, 2), Buffer.alloc(512, 3)]
  const full = Buffer.concat(chunks)
  const response = new Response(
    new ReadableStream({
      pull(controller) {
        const chunk = chunks.shift()
        if (chunk) controller.enqueue(chunk)
        else controller.close()
      }
    }),
    { status: 206, headers: { 'Content-Range': 'bytes 0-1535/1536', 'Content-Length': '1536' } }
  )
  return { response, full }
}

it.each(['QQ', 'NC', 'KG', 'KW', 'MG'] as const)('can analyze a complete %s spare response after a switch without replay cache', async source => {
  const { a, b, sync, mix, state } = onlinePair()
  a.source = source
  state.prefs.mode = 101
  state.nextKey = state.current
  state.handoff = 'stage'
  state.next = a.id
  sync(a)
  const { response, full } = stream()
  expect(mix.observe(a, response, 'next-41', state)).toBeUndefined()
  expect(mix.observe(a, response, 'next-42', state, b)).toBeUndefined()
  const writer = mix.observe(a, response, 'next-42', state)!
  expect(mix.observe(a, response, '42', state)).toBeUndefined()
  await writer.write(full)
  await writer.finish(true)
  await vi.waitFor(() => expect(state.autoMix?.status).toBe('ready'))
  // After promotion the staged ID is gone and a new session owns both edges.
  state.handoff = undefined
  state.transitionFrom = state.session++
  sync(a)
  expect(state.autoMix).toMatchObject({ session: 43, status: 'ready', neural: true })
  expect(runMixTask).toHaveBeenCalledTimes(1)
  // A hard restart has no continuity with the promoted stream.
  state.transitionFrom = undefined
  state.session++
  sync(a)
  expect(state.autoMix).toMatchObject({ session: 44, status: 'analyzing' })
  expect(state.autoMix?.plan).toBeUndefined()
  mix.stop()
})
it.each(['automix', 'crossfade'] as const)('releases the stale cache waiter when %s gets a fresh response', async transition => {
  const { a, state, sync, mix, cache } = onlinePair()
  state.prefs.mode = 101
  state.prefs.transition = transition
  state.nextKey = state.current
  state.next = a.id
  cache.key = () => 'stale'
  let waiting: AbortSignal | undefined
  cache.mixInput = async (_, signal) => {
    waiting = signal
    await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
    return undefined
  }
  try {
    sync(a)
    expect(waiting?.aborted).toBe(false)
    const { response, full } = stream()
    const writer = mix.observe(a, response, 'next-42', state)!
    await writer.write(full)
    await writer.finish(true)
    await new Promise(resolve => setImmediate(resolve))
    expect(waiting?.aborted).toBe(true)
    expect(vi.mocked(decodeChorus).mock.lastCall?.[2]).toEqual({ bytes: full })
  } finally {
    mix.stop()
  }
})
it.each([0, 30])('measures a fixed repeat fade once across promotions with initial duration %i', async duration => {
  const { a, state, sync, mix } = onlinePair()
  a.duration = state.duration = duration
  state.prefs.transition = 'crossfade'
  state.prefs.mode = 101
  state.nextKey = state.current
  state.next = a.id
  const pcm = new Int16Array(30 * 24000).fill(6500)
  pcm.fill(4, 27 * 24000)
  vi.mocked(decodeChorus).mockClear().mockResolvedValueOnce(pcm)
  sync(a)
  const { response, full } = stream()
  const writer = mix.observe(a, response, '42', state)!
  await writer.write(full)
  await writer.finish(true)
  await vi.waitFor(() => expect(state.repeatFade?.offset).toBeCloseTo(2.8))
  expect(state.autoMix).toBeUndefined()
  expect(vi.mocked(decodeChorus).mock.calls[0][3]).toBe(duration)
  state.duration = 30
  sync(a)
  state.transitionFrom = state.session++
  sync(a)
  expect(state.repeatFade).toEqual({ session: 43, duration: 30, key: state.current, offset: 2.8 })
  expect(decodeChorus).toHaveBeenCalledTimes(1)
  expect(runMixTask).not.toHaveBeenCalled()
  state.handoff = 'handoff-1'
  sync(a)
  expect(state.repeatFade).toBeUndefined()
  const pending = mix.observe(a, response, 'next-43', state)!
  state.prefs.transition = 'normal'
  sync(a)
  await pending.write(full)
  await pending.finish(true)
  expect(state.repeatFade).toBeUndefined()
  expect(mix.preparingFade).toBe(false)
  expect(decodeChorus).toHaveBeenCalledTimes(1)
  mix.stop()
})

it('retains the measured ending for a late AutoMix repeat without decoding a second time', async () => {
  const { a, state, mix, sync } = onlinePair()
  const analysis = mockAnalysis()
  analysis.tail = 27
  analysis.levels.fill(-80, 270)
  state.prefs.mode = 101
  state.prefs.crossfadeSeconds = 5
  state.nextKey = state.current
  state.next = a.id
  state.time = 26.5
  vi.mocked(decodeChorus).mockClear()
  sync(a)
  const { response, full } = stream()
  const writer = mix.observe(a, response, '42', state)!
  await writer.write(full)
  await writer.finish(true)
  await vi.waitFor(() => expect(state.autoMix?.status).toBe('late'))
  expect(state.autoMix?.plan).toBeUndefined()
  expect(repeatFadeOffset(state)).toBeCloseTo(2.8)
  expect(decodeChorus).toHaveBeenCalledTimes(1)
  expect(repeatFadeOffset({ ...state, duration: 28 })).toBe(0)
  expect(repeatFadeOffset({ ...state, nextKey: 'B' })).toBe(0)
  expect(repeatFadeOffset({ ...state, session: 43 })).toBe(0)
  mix.stop()
})

it('shares the full analysis budget only for one verified repeat response', async () => {
  const { a, b, state, mix, sync } = onlinePair()
  const size = 43536928
  const full = (bytes: number) => new Response(null, { headers: { 'content-length': String(bytes) } })
  const response = full(size)
  sync()
  expect(mix.observe(a, response, '42', state)).toBeUndefined()
  expect(mix.observe(b, response, 'next-42', state)).toBeUndefined()
  state.prefs.mode = 101
  state.nextKey = state.current
  state.next = a.id
  sync(a)
  expect(mix.observe(a, full(64 * MiB + 1), '42', state)).toBeUndefined()
  expect(mix.observe(a, response, 'next-42', state, b)).toBeUndefined()
  const writer = mix.observe(a, response, '42', state)!
  expect(writer.memory?.length).toBe(size)
  expect(mix.observe(a, response, 'next-42', state)).toBeUndefined()
  await writer.write(writer.memory!)
  await writer.finish(true)
  await vi.waitFor(() => expect(state.autoMix?.status).toBe('ready'))
  expect(vi.mocked(decodeChorus).mock.lastCall?.[2]).toHaveProperty('bytes')
  expect(vi.mocked(decodeChorus).mock.lastCall?.[7]).toBe(true)
  expect(runMixTask).toHaveBeenCalledTimes(1)
  mix.stop()
})

it('rejects a repeat whose decoded length differs from the live recording', async () => {
  const { a, sync, mix, state } = onlinePair()
  state.prefs.mode = 101
  state.nextKey = state.current
  state.duration = 185.428
  sync(a)
  const { response, full } = stream()
  const writer = mix.observe(a, response, '42', state)!
  await writer.write(full)
  await writer.finish(true)
  await vi.waitFor(() => expect(state.autoMix?.status).toBe('unavailable'))
  expect(state.autoMix?.plan).toBeUndefined()
  mix.stop()
})

it('finishes bounded online analysis even when both decoders stop pulling on pause', async () => {
  const { a, b, sync, mix, state } = onlinePair()
  const first = stream(),
    next = stream()
  sync()
  const current = readAhead(first.response.body!, 16, mix.observe(a, first.response, '42', state))
  const prepared = readAhead(next.response.body!, 16, mix.observe(b, next.response, 'next-42', state))
  state.playing = false
  sync()
  await vi.waitFor(() => expect(runMixTask).toHaveBeenCalledTimes(2))
  state.playing = true
  sync()
  await vi.waitFor(() => expect(state.autoMix?.status).toBe('ready'))
  expect(Buffer.from(await new Response(current).arrayBuffer())).toEqual(first.full)
  expect(Buffer.from(await new Response(prepared).arrayBuffer())).toEqual(next.full)
  mix.stop()
})

it('keeps the original response when the current duration arrives and rejects stale decks', async () => {
  const { a, b, sync, mix, state } = onlinePair()
  a.duration = state.duration = 0
  sync()
  const { response, full } = stream()
  expect(mix.observe(a, response, 'next-42', state)).toBeUndefined()
  expect(mix.observe(b, response, '42', state)).toBeUndefined()
  expect(mix.observe(a, response, '41', state)).toBeUndefined()
  const writer = mix.observe(a, response, '42', state)!
  state.duration = 30
  sync()
  await writer.write(full)
  await writer.finish(true)
  await vi.waitFor(() => expect(runMixTask).toHaveBeenCalledTimes(1))
  const stale = mix.observe(b, response, 'next-42', state)!
  state.nextKey = 'C'
  sync()
  await stale.write(full)
  await stale.finish(true)
  expect(state.autoMix?.key).toBe('C')
  expect(state.autoMix?.plan).toBeUndefined()
  expect(runMixTask).toHaveBeenCalledTimes(1)
  mix.stop()
})

it('never analyzes partial or restricted delivery, or damages playback on cancellation', async () => {
  const { a, b, sync, mix, state } = onlinePair()
  sync()
  const { response, full } = stream()
  const partial = new Response(null, { status: 206, headers: { 'Content-Range': 'bytes 0-99/1536' } })
  expect(mix.observe(a, partial, '42', state)).toBeUndefined()
  expect(mix.observe(b, response, 'next-42', state, { ...b, noDownload: true })).toBeUndefined()
  expect(mix.observe(b, response, 'next-42', state, { ...b, restricted: true })).toBeUndefined()
  b.noDownload = true
  expect(mix.observe(b, response, 'next-42', state)).toBeUndefined()
  const audio = readAhead(response.body!, 16, mix.observe(a, response, '42', state))
  mix.stop()
  expect(Buffer.from(await new Response(audio).arrayBuffer())).toEqual(full)
  expect(runMixTask).not.toHaveBeenCalled()
})

it('does not use guest cache entries for signed-in decks', () => {
  const { mix, sync, cache } = onlinePair()
  const control = new AbortController()
  const key = vi.spyOn(cache, 'key')
  publishListener('NC', {
    client: { signal: control.signal, fetch: vi.fn(), csrf: async () => '' },
    user: { id: '1', name: 'Test' }
  })
  try {
    sync()
    expect(key).not.toHaveBeenCalled()
  } finally {
    control.abort()
    mix.stop()
  }
})

it('does not keep a paused mix after a queue edit or rejected playback', () => {
  const { a, b, sync, mix, state } = onlinePair()
  sync()
  state.playing = false
  state.nextKey = 'other'
  sync()
  expect(state.autoMix).toBeUndefined()
  expect(mix.observe(a, stream().response, '42', state)).toBeUndefined()
  state.playing = true
  b.restricted = true
  sync()
  expect(state.autoMix?.status).toBe('unsupported')
  mix.stop()
})
