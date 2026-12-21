import { expect, it, vi } from 'vitest'
import { compileStems } from '../../src/renderer/src/audio/htdemucs/filters'
import { neuralPrep } from '../../src/renderer/src/audio/htdemucs/prepare'
import { windowStamp, type MixDecision, type MixView } from '../../src/core/autoMix'
import { defaults, type Bridge } from '../../src/shared/model'

const plan: MixDecision = {
  kind: 'beat',
  exit: 10,
  entry: 0,
  seconds: 1.01,
  pivot: 0.5,
  rate: 1.015,
  gain: 1,
  beat: 0.5,
  score: 1,
  release: 1,
  clash: 1,
  glide: false,
  stems: ['f--------', 'f--------']
}
function tones(voice = true) {
  const tone = (hz: number) =>
    Float32Array.from({ length: 48000 }, (_, i) => Math.sin((i * hz * 2 * Math.PI) / 44100))
  return [[tone(0)], [tone(0)], [tone(3700)], [tone(voice ? 920 : 0)]]
}
function level(bank: Float32Array, frame: number, freq: number, rate: number) {
  let x = 0,
    y = 0
  for (let i = 0; i < 128; i++) {
    const h = bank[128 * frame + i],
      phase = (i * 2 * Math.PI * freq) / rate
    x += h * Math.cos(phase)
    y += h * Math.sin(phase)
  }
  return Math.hypot(x, y)
}
it.each([44100, 48000])('attenuates the competing source and keeps the backing at %i Hz', (sampleRate) => {
  const req = {
    sampleRate,
    plan,
    vocals: true,
    bass: false,
    weights: new Uint8Array(),
    pcm: [new Int16Array(), new Int16Array()] as [Int16Array, Int16Array]
  }
  const banks = compileStems(req, [tones(), tones()])
  for (const [i, bank] of banks.entries()) {
    expect(bank.length).toBe(128 * 52)
    for (const index of [0, 51]) {
      expect(bank[index * 128]).toBe(1)
      expect(bank.slice(index * 128 + 1, (index + 1) * 128).every((x) => x === 0)).toBe(true)
    }
    const frame = i ? 15 : 35
    expect(level(bank, frame, 920, sampleRate)).toBeLessThan(0.4)
    expect(level(bank, frame, 3700, sampleRate)).toBeGreaterThan(0.9)
    expect(level(bank, 50 - frame, 920, sampleRate)).toBeGreaterThan(0.95)
  }
  const single = compileStems(req, [tones(false), tones()])
  expect(level(single[1], 15, 920, sampleRate)).toBeGreaterThan(0.95)
  const silent = Array.from({ length: 4 }, () => [new Float32Array(1024)])
  expect(() => compileStems(req, [silent, silent])).toThrow('Empty separation')
})

it('coalesces plan revisions and rejects stale, cancelled and late transfers', async () => {
  vi.useFakeTimers()
  const request = vi.fn(async () => ({
    weights: new Uint8Array(),
    pcm: [new Int16Array(), new Int16Array()]
  }))
  const spawned: Fake[] = []
  class Fake {
    terminate = vi.fn()
    postMessage = vi.fn()
    onmessage?: (m: { data: Float32Array[] }) => void
    constructor() {
      spawned.push(this)
    }
  }
  vi.stubGlobal('navigator', { gpu: {} })
  vi.stubGlobal('Worker', Fake)
  vi.stubGlobal('window', globalThis)
  try {
    const view: MixView = { key: 'next', session: 2, status: 'ready', neural: true, plan }
    const prefs = { ...defaults, mixStems: true }
    const stage = neuralPrep({ mixWindow: request } as unknown as Bridge, 48000)
    stage.prepare({ ...view, plan: { ...plan, kind: 'bars' } }, prefs)
    stage.prepare(view, prefs)
    stage.prepare(view, prefs)
    await vi.advanceTimersByTimeAsync(400)
    expect(request).toHaveBeenCalledExactlyOnceWith(2, 'next', windowStamp(plan))
    const data = [new Float32Array(128 * 52), new Float32Array(128 * 52)]
    stage.clear()
    expect(spawned[0].terminate).toHaveBeenCalledOnce()
    spawned[0].onmessage!({ data })
    expect(stage.take(2, 'next', plan, prefs)).toBeUndefined()
    stage.prepare(view, prefs)
    await vi.advanceTimersByTimeAsync(400)
    spawned[1].onmessage!({ data })
    expect(stage.take(2, 'next', { ...plan, rate: 1 }, prefs)).toBeUndefined()
    stage.prepare(view, prefs)
    await vi.advanceTimersByTimeAsync(400)
    spawned[2].onmessage!({ data })
    expect(stage.take(2, 'next', plan, prefs)).toBe(data)
    expect(stage.take(2, 'next', plan, prefs)).toBeUndefined()
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
