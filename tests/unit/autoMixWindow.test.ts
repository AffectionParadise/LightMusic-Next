import { expect, it, vi } from 'vitest'
import { AutoMix } from '../../src/main/playback/autoMix'
import { defaults, type Local, type State } from '../../src/shared/model'
import { windowStamp } from '../../src/core/autoMix'
import { files, verified } from '../../src/services/mixCatalog'
import type { AudioCache } from '../../src/main/playback/mediaBuffer'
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
  const sync = () => mix.sync(state, a, b, state.prefs)
  return { mix, state, a, b, sync }
}

it.each([{ mePlayback: true }, { lxPlayback: { used: true } }, { tools: { stopAt: 15, notes: {} } }])(
  'keeps unsupported transports outside dual deck analysis %j',
  (override) => {
    const { sync, state } = fixture(override)
    sync()
    expect(state.autoMix?.status).toBe('unsupported')
  }
)
it('rejects wrong sessions, stale plans, repeated windows and late model reads', async () => {
  const { sync, mix, state } = fixture()
  const grid = { bpm: 120, confidence: 1, bars: Array.from({ length: 15 }, (_, i) => 2 * i), stable: true }
  vi.mocked(runMixTask).mockResolvedValue({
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
