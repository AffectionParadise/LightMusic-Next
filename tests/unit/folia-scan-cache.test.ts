import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import { files } from '../../src/services/analysis/mixCatalog'
import { FoliaScanController, scanEligibility } from '../../src/main/playback/foliaScan'
import { AudioCache } from '../../src/main/playback/mediaBuffer'
import { restorePreferences, update } from '../../src/main/preferences/preferences'

const { native, decode, available } = vi.hoisted(() => ({
  available: vi.fn(() => true),
  native: vi.fn(async () => ({ beatTimes: [0, 1, 2], provider: 'MNN' })),
  decode: vi.fn(async () => new Int16Array(12 * 88200))
}))
vi.mock('../../src/main/playback/foliaNative', () => ({ nativeFeatures: native, hasNative: available }))
vi.mock('../../src/main/playback/chorusAnalysis', () => ({ decodeChorus: decode }))
vi.mock('../../src/main/playback/mixTask', () => ({ runMixTask: vi.fn() }))

const remote: Local = { id: 'track', title: 'Track', artist: 'Artist', album: '', duration: 12, source: 'NC', format: 'NC' }
const data = new Uint8Array(256)
function setup(dir = '') {
  const state = empty()
  Object.assign(state.prefs, { foliaAnalysis: true, memoryReplay: true, diskCache: !!dir })
  state.mixFiles = files.map(([, size], i) => i === 3 || i === 5 ? size : 0)
  const cache = new AudioCache(dir)
  const key = (track: Local) => cache.key(track, state.prefs, true)
  const read = vi.fn((id: string, signal: AbortSignal) => cache.mixInput(id, signal))
  const write = () => cache.begin(key(remote), new Response(data, { headers: { 'Content-Length': String(data.length) } }), 'HQ')
  let published: () => void
  const models = vi.fn(() => '.')
  const controller = new FoliaScanController('.', '.', models, () => published(), { key, read })
  function start(track: Local) {
    const finished = new Promise<void>(resolve => { published = resolve })
    state.session++
    controller.sync(state, track)
    return finished
  }
  return { cache, state, start, read, write, controller, models }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

it('retains legacy off/on, restores cache-only and rejects implicit permission to analyze', () => {
  expect(empty().prefs.foliaAnalysis).toBe(false)
  for (const value of [true, false, 'cached']) {
    const p = empty().prefs
    restorePreferences(p, JSON.parse(JSON.stringify({ foliaAnalysis: value })))
    expect(p.foliaAnalysis).toBe(value)
    for (const invalid of [1, 'on', 'off', 'false', {}, null, undefined])
      update(p, { foliaAnalysis: invalid })
    expect(p.foliaAnalysis).toBe(value)
  }
})

it('cancels a pending full-buffer wait when switched to cached mode within the same session', async () => {
  const { state, read, write, controller, models } = setup()
  const writer = await write()
  controller.sync(state, remote)
  await vi.advanceTimersByTimeAsync(2500)
  expect(read).toHaveBeenCalledOnce()
  const signal = read.mock.calls[0][1]
  expect(signal.aborted).toBe(false)
  models.mockClear()
  available.mockClear()
  state.prefs.foliaAnalysis = 'cached'
  controller.sync(state, remote)
  expect(signal.aborted).toBe(true)
  await writer!.write(data)
  await writer!.finish(true)
  await vi.advanceTimersByTimeAsync(3000)
  expect(state.foliaScan?.status).toBe('unsupported')
  expect(read).toHaveBeenCalledOnce()
  for (const spy of [available, models, decode, native]) expect(spy).not.toHaveBeenCalled()
})

it('verifies local summaries in cached mode even without installed models, never decodes and rejects stale files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-scan-'))
  try {
    const { state, start, read, controller, models } = setup()
    const track = { ...remote, source: undefined, path: join(dir, 'fixture.wav') }
    await writeFile(track.path, data)
    state.prefs.foliaAnalysis = 'cached'
    controller.sync(state, track)
    expect(state.foliaScan?.status).toBe('uncached')
    expect(models).not.toHaveBeenCalled()
    expect(available).not.toHaveBeenCalled()
    state.prefs.foliaAnalysis = true
    const first = start(track)
    await vi.advanceTimersByTimeAsync(2500)
    await first
    expect(native).toHaveBeenCalledOnce()
    vi.clearAllMocks()
    state.prefs.foliaAnalysis = 'cached'
    state.prefs.mixSuspend = true
    state.mixFiles = []
    const check = async () => {
      const done = start(track)
      expect(state.foliaScan?.status).toBe('checking')
      await vi.advanceTimersByTimeAsync(0)
      await done
    }
    await check()
    expect(state.foliaScan).toMatchObject({ cached: true, data: { beatTimes: [0, 1, 2] } })
    await writeFile(track.path, data.slice(1))
    await check()
    expect(state.foliaScan?.status).toBe('uncached')
    expect(state.foliaScan?.data).toBeUndefined()
    for (const spy of [available, models, decode, native, read]) expect(spy).not.toHaveBeenCalled()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it.each(['memory', 'disk'])('reads only completed, permitted %s playback buffers and never reuses remote features', async mode => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-scan-'))
  try {
    const { state, start, read, write } = setup(mode === 'disk' ? dir : '')
    const writer = await write()
    expect(writer).toBeDefined()
    const first = start(remote)
    await vi.advanceTimersByTimeAsync(2500)
    await writer!.write(data.slice(0, 128))
    expect(read).toHaveBeenCalledOnce()
    expect(decode).not.toHaveBeenCalled()
    await writer!.write(data.slice(128))
    await writer!.finish(true)
    await first
    expect(state.foliaScan).toMatchObject({ session: state.session, data: { beatTimes: [0, 1, 2] } })
    expect(decode).toHaveBeenCalledWith('.', '.', mode === 'disk'
      ? { path: expect.any(String), size: 256 } : { bytes: Buffer.from(data) }, 12, expect.any(AbortSignal), 44100, 2)
    const repeat = start(remote)
    await vi.advanceTimersByTimeAsync(2500)
    await repeat
    expect(decode).toHaveBeenCalledTimes(2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('never opens a cache for restricted, live, playlist, private or alternative deliveries', async () => {
  const { state, controller, read } = setup()
  for (const patch of [
    { restricted: true }, { noDownload: true }, { video: true }, { missing: true }, { path: 'unexpected' },
    { format: 'M3U8' }, { source: 'XM', resourceId: 'fm_33' }, { duration: 481 }, { duration: 11 }
  ]) {
    const track = { ...remote, ...patch }
    expect(scanEligibility(state, track, 'known')).toBe('unsupported')
    controller.sync(state, track)
  }
  state.privateSession = true
  controller.sync(state, remote)
  state.privateSession = false
  state.lxPlayback = { used: true } as typeof state.lxPlayback
  controller.sync(state, remote)
  expect(state.foliaScan?.status).toBe('unsupported')
  await vi.advanceTimersByTimeAsync(2500)
  expect(read).not.toHaveBeenCalled()
  expect(decode).not.toHaveBeenCalled()
})

it('aborts an incomplete cache wait on a track change and rechecks permissions before decoding', async () => {
  const { state, start, read, write } = setup()
  const writer = await write()
  void start(remote)
  await vi.advanceTimersByTimeAsync(2500)
  const track = { ...remote }
  const finished = start(track)
  expect(read.mock.calls[0][1].aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(2500)
  track.noDownload = true
  await writer!.write(data)
  await writer!.finish(true)
  await finished
  expect(state.foliaScan?.status).toBe('unsupported')
  expect(state.foliaScan?.data).toBeUndefined()
  expect(decode).not.toHaveBeenCalled()
})

it('reuses local summaries until the file, models or privacy policy change', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-scan-'))
  try {
    const { state, start, controller } = setup()
    const track = { ...remote, source: undefined, path: join(dir, 'fixture.wav') }
    const play = async () => {
      const done = start(track)
      await vi.advanceTimersByTimeAsync(2500)
      await done
      expect(state.foliaScan).toMatchObject({ session: state.session, data: { beatTimes: [0, 1, 2] } })
    }
    await writeFile(track.path, data)
    await play()
    await play()
    expect(decode).toHaveBeenCalledOnce()
    await writeFile(track.path, data.slice(1))
    await play()
    expect(decode).toHaveBeenCalledTimes(2)
    state.mixFiles![1] = files[1][1]
    await play()
    expect(decode).toHaveBeenCalledTimes(3)
    state.prefs.foliaAnalysis = false
    controller.sync(state, track)
    expect(state.foliaScan).toBeUndefined()
    state.prefs.foliaAnalysis = true
    await play()
    expect(decode).toHaveBeenCalledTimes(4)
    state.privateSession = true
    controller.sync(state, track)
    state.privateSession = false
    await play()
    expect(decode).toHaveBeenCalledTimes(5)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
