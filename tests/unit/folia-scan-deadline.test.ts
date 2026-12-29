import { afterEach, expect, it, vi } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import { files } from '../../src/services/analysis/mixCatalog'
import { FoliaScanController } from '../../src/main/playback/foliaScan'

const native = vi.hoisted(() => vi.fn())
vi.mock('node:fs/promises', async importOriginal => ({
  ...await importOriginal<typeof import('node:fs/promises')>(),
  lstat: async () => ({ isFile: () => true, size: 100, mtimeMs: 0, ino: 7 })
}))
vi.mock('../../src/main/playback/foliaNative', () => ({ nativeFeatures: native, hasNative: () => true }))
vi.mock('../../src/main/playback/chorusAnalysis', () => ({ decodeChorus: async () => new Int16Array(12 * 88200) }))
vi.mock('../../src/main/playback/mixTask', () => ({ runMixTask: vi.fn() }))

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  native.mockReset()
})

it.each(['deadline', 'change'])('keeps verified beats only for the current session on %s', async reason => {
  vi.useFakeTimers()
  const deadline = new AbortController()
  const timer = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal)
  const beats = { beatTimes: [0, 0.5, 1], provider: 'MNN' }
  native.mockResolvedValueOnce(beats)
  const state = empty()
  state.prefs.foliaAnalysis = true
  state.mixFiles = files.map(([, size]) => size)
  const notify = vi.fn()
  const scan = new FoliaScanController('.', '.', () => '.', notify)
  scan.sync(state, { id: 'song', duration: 12, path: 'test.wav' } as Local)
  await vi.advanceTimersByTimeAsync(2500)
  expect(timer).toHaveBeenCalledWith(300000)
  expect(state.foliaScan?.job).toBeTruthy()
  if (reason === 'change') {
    state.session++
    scan.stop()
    delete state.foliaScan
  } else deadline.abort()
  await vi.advanceTimersByTimeAsync(1)
  if (reason === 'change') {
    expect(state.foliaScan).toBeUndefined()
    expect(notify).toHaveBeenCalledOnce()
  } else {
    expect(state.foliaScan?.status).toBe('partial')
    expect(state.foliaScan?.timedOut).toBe(true)
    expect(state.foliaScan?.data).toEqual(beats)
    expect(state.foliaScan?.job).toBeUndefined()
    expect(notify).toHaveBeenCalledTimes(2)
  }
})
