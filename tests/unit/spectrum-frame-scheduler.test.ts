import { expect, it, vi } from 'vitest'
import { readSpectrumBands } from '../../src/core/spectrumEnergy'
import {
  createSpectrumFrameScheduler,
  type SpectrumFrameSchedulerHost
} from '../../src/renderer/src/audio/spectrumFrameScheduler'

function fakeHost() {
  let next = 1
  const queue = new Map<number, (now: number) => void>()
  const host: SpectrumFrameSchedulerHost = {
    requestFrame: vi.fn((callback) => {
      const id = next++
      queue.set(id, callback)
      return id
    }),
    cancelFrame: vi.fn((id) => queue.delete(id)),
    hidden: () => false
  }
  return {
    host,
    flush(now: number) {
      const callbacks = [...queue.values()]
      queue.clear()
      callbacks.forEach((callback) => callback(now))
    }
  }
}

function source(rate = 48000) {
  const bins = new Uint8Array(1024).fill(255)
  const energy = { bass: 0.8, body: 0.6, air: 0.4 }
  return {
    rate,
    fftSize: 2048,
    current: () => true,
    read: vi.fn(() => bins),
    energy: vi.fn(() => energy),
    close: vi.fn()
  }
}

it('舞台借用背景帧序号，转移副本后不影响同帧读取，跳转和过期改用现有时钟', () => {
  const { host } = fakeHost()
  const input = { ...source(), mediaTime: vi.fn(() => 23.5) }
  const open = vi.fn(() => input)
  const scheduler = createSpectrumFrameScheduler({ host, openSource: open })
  const stage = scheduler.attachStage()
  const clock = { session: 7, timestamp: 11, mediaTime: 23.51, mode: 'live' as const,
    bins: Array(512).fill(121), sampleRate: 44100 }
  const consumer = scheduler.subscribe(() => ({ session: 7, playing: true }))
  const page = consumer.sample(10)!
  const copy = stage.read(clock)!
  expect(copy.frameId).toBe(page.frameId)
  expect(copy.bins).not.toBe(page.bins)
  expect(copy.power).toBe(page.power)
  expect(copy.bands).toEqual(page.bands)
  expect(copy.bands).not.toBe(page.bands)
  structuredClone(copy, { transfer: [copy.bins.buffer] })
  expect(page.bins!.length).toBe(1024)
  expect(stage.read({ ...clock, mediaTime: 1 })!.bins[0]).toBe(121)
  expect(stage.read(clock)!.frameId).toBeGreaterThan(page.frameId)
  const next = scheduler.attachStage()
  expect(next.read({ ...clock, timestamp: 80 })!.bins[0]).toBe(121)
  expect(consumer.sample(10)).toBe(page)
  expect(open).toHaveBeenCalledOnce()
  expect(input.read).toHaveBeenCalledOnce()
  expect(input.mediaTime).toHaveBeenCalledOnce()
  consumer.close()
  expect(input.close).toHaveBeenCalledOnce()
  stage.close()
  expect(stage.read(clock)).toBeUndefined()
  scheduler.close()
  expect(next.read(clock)).toBeUndefined()
})

it('预览、导出、时钟回退均不创建分析器，隐藏与无效采样率返回空频谱', () => {
  const { host } = fakeHost()
  const open = vi.fn(() => source())
  const scheduler = createSpectrumFrameScheduler({ host, openSource: open })
  const stage = scheduler.attachStage()
  const input = { session: 8, timestamp: 45, mediaTime: 8, mode: 'preview' as const,
    bins: Array(512).fill(255), sampleRate: 44100 }
  const preview = stage.read(input)!
  expect(preview.source).toBe('preview')
  expect(preview.bins).toEqual(stage.read({ ...input, bins: [] })?.bins)
  expect(preview.power).toBeGreaterThan(0)
  expect(preview.power).toBeLessThan(1)
  expect(stage.read({ ...input, mode: 'silent' })).toMatchObject({ source: 'silent', power: 0, paused: true })
  expect(stage.read({ ...input, mode: 'live' })).toMatchObject({ sampleRate: 44100, power: 1 })
  expect(stage.read({ ...input, mode: 'live', sampleRate: NaN })!.bins.length).toBe(0)
  host.hidden = () => true
  expect(stage.read(input)!.bins.length).toBe(0)
  expect(open).not.toHaveBeenCalled()
  expect(host.requestFrame).not.toHaveBeenCalled()
  stage.close()
})

it('中频与人声都覆盖 1,100 Hz，过 1,200 Hz 只保留人声', () => {
  const bins = new Uint8Array(1024)
  const bands = { bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 }
  bins[55] = 255
  readSpectrumBands(bands, bins, 40960)
  expect(bands.mid).toBeGreaterThan(0)
  expect(bands.vocal).toBeGreaterThan(0)
  bins.fill(0)
  bins[60] = 255
  readSpectrumBands(bands, bins, 40960)
  expect(bands.mid).toBe(0)
  expect(bands.vocal).toBeGreaterThan(0)
})

it('在同一窗口向两个消费者广播同一份 SpectrumFrame，并只读取一次 FFT', () => {
  const { host, flush } = fakeHost()
  const input = source()
  const open = vi.fn(() => input)
  const scheduler = createSpectrumFrameScheduler({ host, openSource: open })
  const state = { session: 7, playing: true, fps: 60 }
  const firstFrames: unknown[] = []
  const secondFrames: unknown[] = []
  const first = scheduler.subscribe(() => state, (frame) => firstFrames.push(frame))
  const second = scheduler.subscribe(() => state, (frame) => secondFrames.push(frame))

  const firstFrame = first.sample(100)
  const secondFrame = second.sample(100)
  expect(firstFrame).toBeDefined()
  expect(secondFrame).toBe(firstFrame)
  expect(firstFrames.at(-1)).toBe(firstFrame)
  expect(secondFrames.at(-1)).toBe(firstFrame)
  expect(firstFrame).toMatchObject({
    session: 7,
    frameId: 1,
    timestamp: 100,
    sampleRate: 48000,
    fftSize: 2048,
    source: 'live',
    playing: true,
    paused: false,
    degraded: false
  })
  expect(firstFrame!.power).toBe(1)
  expect(input.read).toHaveBeenCalledTimes(1)
  expect(input.energy).toHaveBeenCalledTimes(1)
  expect(open).toHaveBeenCalledTimes(1)

  flush(120)
  expect(input.read).toHaveBeenCalledTimes(2)
  expect(firstFrames.at(-1)).toMatchObject({ frameId: 2, timestamp: 120 })
  expect(scheduler.getStats()).toMatchObject({ subscribers: 2, frameId: 2, reads: 2, publishes: 2 })

  first.close()
  second.close()
  expect(input.close).toHaveBeenCalledTimes(1)
  expect(host.cancelFrame).toHaveBeenCalled()
})

it('背景按需取样，频谱条关闭后不保留推送循环，已关闭的句柄不能再读取', () => {
  const { host, flush } = fakeHost()
  const input = source()
  const scheduler = createSpectrumFrameScheduler({ host, openSource: () => input })
  const state = () => ({ session: 4, playing: true, fps: 30 })
  const page = scheduler.subscribe(state)
  const preview = scheduler.subscribe(state)
  expect(host.requestFrame).not.toHaveBeenCalled()
  expect(page.sample(100)).toBe(preview.sample(100))
  expect(page.sample(128)?.timestamp).toBe(128)
  expect(input.read).toHaveBeenCalledTimes(2)
  const bars = scheduler.subscribe(() => ({ ...state(), fps: 0 }), () => {})
  const frame = page.sample(145)
  flush(145)
  expect(preview.sample(145)).toBe(frame)
  expect(input.read).toHaveBeenCalledTimes(3)
  bars.close()
  flush(180)
  expect(input.read).toHaveBeenCalledTimes(3)
  expect(input.close).not.toHaveBeenCalled()
  scheduler.close()
  expect(page.sample(200)).toBeUndefined()
  expect(preview.sample(200)).toBeUndefined()
  expect(input.close).toHaveBeenCalledOnce()
})

it('不同 rAF 时间戳落在同一预算帧内时复用最近快照', () => {
  const { host } = fakeHost()
  const input = source()
  const scheduler = createSpectrumFrameScheduler({ host, openSource: () => input })
  const state = { session: 4, playing: true, fps: 30 }
  const first = scheduler.subscribe(() => state, () => {})
  const second = scheduler.subscribe(() => state, () => {})

  const frame = first.sample(100)
  expect(second.sample(116)).toBe(frame)
  expect(input.read).toHaveBeenCalledTimes(1)
  expect(second.sample(131)).not.toBe(frame)
  expect(input.read).toHaveBeenCalledTimes(2)
  first.close()
  second.close()
})

it('刷新率为 0 时跟随宿主 rAF，而不是退回固定 60 帧', () => {
  const { host, flush } = fakeHost()
  const input = source()
  const scheduler = createSpectrumFrameScheduler({ host, openSource: () => input })
  const state = { session: 5, playing: true, fps: 0 }
  const subscription = scheduler.subscribe(() => state, () => {})

  subscription.sample(100)
  flush(103)
  flush(106)
  expect(input.read).toHaveBeenCalledTimes(3)
  subscription.close()
})

it('会话变化时关闭旧分析器，迟到帧不会继续属于旧会话', () => {
  const { host } = fakeHost()
  const firstInput = source()
  const secondInput = source(44100)
  const open = vi.fn()
    .mockReturnValueOnce(firstInput)
    .mockReturnValueOnce(secondInput)
  const scheduler = createSpectrumFrameScheduler({ host, openSource: open })
  const state = { session: 1, playing: true, fps: 30 }
  const frames: Array<{ session: number; frameId: number; sampleRate: number }> = []
  const subscription = scheduler.subscribe(() => state, (frame) => frames.push(frame))

  expect(subscription.sample(10)?.session).toBe(1)
  state.session = 2
  subscription.wake()
  expect(subscription.sample(20)).toMatchObject({ session: 2, sampleRate: 44100 })
  expect(frames.map((frame) => frame.session)).toEqual([1, 2])
  expect(firstInput.close).toHaveBeenCalledTimes(1)
  expect(open).toHaveBeenCalledTimes(2)
  subscription.close()
  expect(secondInput.close).toHaveBeenCalledTimes(1)
})

it('分析器不可用时发布降级帧，暂停后发布静音帧而不保留旧频谱', () => {
  const { host } = fakeHost()
  const open = vi.fn(() => undefined)
  const scheduler = createSpectrumFrameScheduler({ host, openSource: open })
  const state = { session: 3, playing: true, paused: false, fps: 60 }
  const frames: Array<{ source: string; degraded: boolean; session: number }> = []
  const subscription = scheduler.subscribe(() => state, (frame) => frames.push(frame))

  expect(subscription.sample(50)).toMatchObject({ source: 'fallback', degraded: true, session: 3 })
  state.playing = false
  state.paused = true
  subscription.wake()
  expect(subscription.sample(60)).toMatchObject({ source: 'silent', degraded: false, session: 3, playing: false })
  expect(frames.map((frame) => frame.source)).toEqual(['fallback', 'silent'])
  expect(open).toHaveBeenCalledTimes(1)
  subscription.close()
})

it('两个界面只读一次媒体时钟，节拍不能覆盖原始功率和频段', () => {
  const { host, flush } = fakeHost()
  const input = { ...source(), mediaTime: vi.fn(() => 1.11) }
  const scheduler = createSpectrumFrameScheduler({ host, openSource: () => input })
  const state = { session: 7, playing: true, paused: false, fps: 30 }
  const preview = scheduler.subscribe(() => state, () => {})
  const analysis = { beatTimes: [1, 3] }
  const page = scheduler.subscribe(() => ({ ...state, analysis }), () => {})
  const frame = preview.sample(100)!
  flush(100)
  expect(page.sample(100)).toBe(frame)
  expect(frame.onset).toBeCloseTo(0.5)
  expect(frame.mediaTime).toBe(1.11)
  expect(frame.power).toBe(1)
  expect(frame.bands.bass).toBe(1)
  expect(frame.energy.bass).toBe(0.8)
  expect(input.mediaTime).toHaveBeenCalledOnce()
  expect(input.read).toHaveBeenCalledOnce()
  state.paused = true
  expect(page.sample(101)).toMatchObject({ source: 'silent', paused: true })
  expect(preview.sample(101)?.onset).toBeUndefined()
  page.close()
  preview.close()
})

it('媒体时钟失败或过期订阅不能使另一个会话的基础频谱停止', () => {
  const { host } = fakeHost()
  const input = { ...source(), mediaTime: vi.fn(() => { throw Error('clock disconnected') }) }
  const scheduler = createSpectrumFrameScheduler({ host, openSource: () => input })
  const state = { session: 4, playing: true }
  const first = scheduler.subscribe(() => state, () => {})
  const second = scheduler.subscribe(() => ({ session: 5, playing: true, analysis: { beatTimes: [1] } }), () => {})
  expect(first.sample(100)?.onset).toBeUndefined()
  expect(input.mediaTime).not.toHaveBeenCalled()
  first.close()
  expect(second.sample(200)).toMatchObject({ session: 5, source: 'live', energy: { bass: 0.8 } })
  expect(input.mediaTime).toHaveBeenCalledOnce()
  expect(second.sample(200)?.onset).toBeUndefined()
  second.close()
})

it('五频段边界按实际采样率计算，输出保持归一化', () => {
  const bins = new Uint8Array(2048).fill(255)
  const bands = { bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 }
  expect(readSpectrumBands(bands, bins, 96000)).toBe(bands)
  expect(bands).toEqual({ bass: 1, lowMid: 1, mid: 1, vocal: 1, treble: 1 })
  expect(Object.values(bands).every((value) => value >= 0 && value <= 1)).toBe(true)
})
