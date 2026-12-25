import { expect, it, vi } from 'vitest'
import { AutoMix } from '../../src/main/playback/autoMix'
import { defaults, type Local, type State } from '../../src/shared/model'
import { windowStamp } from '../../src/core/autoMix'
import { files, verified } from '../../src/services/mixCatalog'
import { readAhead, type AudioCache } from '../../src/main/playback/mediaBuffer'
import { publishListener } from '../../src/services/integrations/sourceAccount'
import { runMixTask } from '../../src/main/playback/mixTask'

vi.mock('../../src/main/playback/mixTask', () => ({ runMixTask: vi.fn() }))
vi.mock('../../src/main/playback/chorusAnalysis', () => ({
  decodeChorus: async () => new Int16Array(44100 * 2 * 30)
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
function mockAnalysis() {
  const grid = { bpm: 120, confidence: 1, bars: Array.from({ length: 15 }, (_, i) => 2 * i), stable: true }
  vi.mocked(runMixTask)
    .mockClear()
    .mockResolvedValue({
      level: -14,
      levels: Array(300).fill(-14),
      duration: 30,
      head: 0,
      tail: 30,
      vocals: Array(300).fill(0),
      intro: grid,
      outro: grid,
      models: [],
      sections: [],
      key: 0
    })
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
it('rejects wrong sessions, stale plans, repeated windows and late model reads', async () => {
  const { sync, mix, state } = fixture()
  mockAnalysis()
  const weights = vi.mocked(verified)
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
