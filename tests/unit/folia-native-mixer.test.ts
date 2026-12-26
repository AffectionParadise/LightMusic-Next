import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import { files } from '../../src/services/mixCatalog'
import { directStemPcm } from '../../src/main/playback/stemPcm'
import { StemSource } from '../../src/main/playback/stemSource'
import { openNativeMixer } from '../../src/main/playback/nativeMixer'
import { blockPosition, firstMixWindow, overlap } from '../../src/core/stemMixer'
import { nativeStemPlan, stemWindow, windowSamples } from '../../src/core/foliaAnalysis'

const mock = vi.hoisted(() => ({ fork: vi.fn(), available: vi.fn(() => true) }))
vi.mock('../../src/main/playback/stemPcm', () => ({ directStemPcm: vi.fn() }))
vi.mock('../../src/main/playback/chorusAnalysis', () => ({ decodeChorus: vi.fn() }))
vi.mock('../../src/services/mixCatalog', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/services/mixCatalog')>(),
  verified: async () => Buffer.alloc(1)
}))
vi.mock('electron', () => ({ utilityProcess: { fork: mock.fork } }))
vi.mock('../../src/main/playback/foliaNative', () => ({ hasNative: mock.available }))

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

it('reserves the second inference even when starting immediately before a window boundary', () => {
  const count = 60 * windowSamples
  for (const seconds of [0.7, 1.5, 2.5, 2.6, 2.8]) {
    for (let i = 0; i < 300; i++) {
      const position = 39 + i / 100
      const index = firstMixWindow(position, count, seconds)
      expect(blockPosition(index + 1) - position).toBeGreaterThan(2 * seconds + 0.29)
      expect(blockPosition(index) - position).toBeLessThan(6)
    }
  }
  expect(firstMixWindow(179.99, count, 2.8)).toBe(59)
  expect(firstMixWindow(41.85, count)).toBe(14)
})

it('bounds the number of graphs and total CPU threads by memory, track length and CPU count', () => {
  const frames = 30 * windowSamples
  const gib = 1024 ** 3
  expect(nativeStemPlan(frames - 1, 24, 20 * gib)).toEqual({ instances: 1, threads: 4 })
  expect(nativeStemPlan(frames, 24, 5 * gib)).toEqual({ instances: 1, threads: 4 })
  expect(nativeStemPlan(frames, 1, 8 * gib)).toEqual({ instances: 1, threads: 1 })
  expect(nativeStemPlan(frames, 6, 6 * gib)).toEqual({ instances: 3, threads: 1 })
  expect(nativeStemPlan(frames, 24, 6 * gib)).toEqual({ instances: 4, threads: 1 })
})

function session() {
  const ctl = new AbortController()
  const worker = Object.assign(new EventEmitter(), {
    kill: vi.fn(() => worker.emit('exit')),
    postMessage: vi.fn(data => {
      if (data.task === 'live') worker.emit('message', 'ready')
    })
  })
  mock.fork.mockReturnValue(worker)
  const count = windowSamples + 17
  const input = stemWindow(new Int16Array(count * 2), windowSamples)
  const block = {
    offset: blockPosition(1),
    channels: Array.from({ length: 4 }, () => [new Float32Array(overlap + 17), new Float32Array(overlap + 17)])
  }
  return { ctl, worker, input, count, block }
}

it('changes from WebGPU to MNN without a second decode and revokes access on track change', async () => {
  const source = new StemSource('.', '.', () => '.')
  const { worker } = session()
  const s = empty()
  s.playing = true
  s.mixFiles = files.map(([, size]) => size)
  const track = { id: 'a', duration: 15, path: 'music.wav' } as Local
  const pcm = new Int16Array(88200 * track.duration)
  vi.mocked(directStemPcm).mockResolvedValueOnce(pcm)
  const count = pcm.length / 2
  expect(await source.window(s, track, s.session, -1)).toHaveProperty('weights')
  expect(await source.window(s, track, s.session, -1, true)).toEqual({ count })
  expect(await source.window(s, track, s.session, -1, true)).toBeUndefined()
  expect(await source.window(s, track, s.session, 0, false)).toBeUndefined()
  expect(directStemPcm).toHaveBeenCalledOnce()
  expect(source.active(s, { ...track, path: 'other.wav' })).toBe(false)
  expect(worker.kill).toHaveBeenCalledOnce()
})

it('rejects unavailable or cancelled live sessions without forking', async () => {
  mock.available.mockReturnValueOnce(false)
  expect(await openNativeMixer('.', new AbortController().signal)).toBeUndefined()
  expect(await openNativeMixer('.', AbortSignal.abort())).toBeUndefined()
  expect(mock.fork).not.toHaveBeenCalled()
})

it('reuses one model, refuses concurrent windows and discards replies after stop', async () => {
  const { ctl, worker, input, count, block } = session()
  const mix = await openNativeMixer('.', ctl.signal)
  expect(mix).toBeTypeOf('function')
  const first = mix!(input, 1, count)
  expect(await mix!(input, 1, count)).toBeUndefined()
  worker.emit('message', block)
  expect(await first).toBe(block)
  const next = mix!(input, 1, count)
  ctl.abort()
  worker.emit('message', block)
  expect(await next).toBeUndefined()
  expect(await mix!(input, 1, count)).toBeUndefined()
  expect(worker.postMessage).toHaveBeenCalledTimes(3)
  expect(mock.fork).toHaveBeenCalledOnce()
  expect(worker.kill).toHaveBeenCalledOnce()
})

it.each(['timeout', 'exit', 'offset', 'shape', 'tail'])('fails closed on %s', async issue => {
  const { ctl, worker, input, count, block } = session()
  const mix = await openNativeMixer('.', ctl.signal)
  vi.useFakeTimers()
  const pending = mix!(input, 1, count)
  if (issue === 'timeout') vi.advanceTimersByTime(20000)
  else if (issue === 'exit') worker.emit('exit')
  else {
    if (issue === 'offset') block.offset = 0
    if (issue === 'shape') block.channels.pop()
    if (issue === 'tail') block.channels[3][1] = new Float32Array(overlap)
    worker.emit('message', block)
  }
  expect(await pending).toBeUndefined()
  expect(await mix!(input, 1, count)).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
  expect(worker.kill).toHaveBeenCalledTimes(issue === 'exit' ? 0 : 1)
})
