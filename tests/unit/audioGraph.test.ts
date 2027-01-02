import { afterEach, expect, it, vi } from 'vitest'
import { audioGraph, createAudioContext } from '../../src/renderer/src/audio/audioGraph'
import { nextTrackPreload } from '../../src/renderer/src/audio/nextTrackPreload'
import { empty } from '../../src/shared/model'

vi.mock('../../src/renderer/src/audio/dsp', () => ({
  setupSound: () => ({ filters: [], close: vi.fn() })
}))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

// 用可观察的音频参数记录调度值，实际执行节点连线与增益逻辑。
function fixture() {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const param = () => ({
    value: 1, setValueAtTime: vi.fn(), cancelScheduledValues: vi.fn(), cancelAndHoldAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn()
  })
  const node = () => ({
    connect: (next: unknown) => next,
    gain: param(), Q: param(), frequency: param(), pan: param(),
    getByteFrequencyData: (bins: Uint8Array) => { bins[32] = 245 }
  })
  const ctx = {
    currentTime: 15, sampleRate: 48000, destination: node(), createBiquadFilter: node,
    createStereoPanner: node, createAnalyser: node, createDynamicsCompressor: node, createGain: node
  }
  const media = { pause: vi.fn(), paused: false, currentTime: 1, duration: 120 }
  const graph = audioGraph(
    ctx as unknown as AudioContext, node() as unknown as AudioNode, () => media as unknown as HTMLMediaElement
  )
  const s = empty()
  s.prefs.smoothPause = true
  s.playing = false
  const change = { changed: false, start: false, wasPlaying: true, native: false, video: false }
  return { graph, s, change, media }
}

it('快速恢复、切歌和关闭均取消旧暂停，定位立即完成待处理暂停', () => {
  const { graph, s, change, media } = fixture()
  graph.updatePause(s, change)
  graph.updatePause({ ...s, playing: true }, { ...change, start: true })
  vi.advanceTimersByTime(s.prefs.pauseFadeMs + 20)
  expect(media.pause).not.toHaveBeenCalled()
  graph.updatePause(s, change)
  graph.finishPendingPause()
  graph.finishPendingPause()
  expect(media.pause).toHaveBeenCalledOnce()
  graph.updatePause(s, change)
  graph.updatePause({ ...s, playing: true }, { ...change, changed: true })
  graph.updatePause(s, change)
  graph.close()
  expect(vi.getTimerCount()).toBe(0)
  expect(media.pause).toHaveBeenCalledOnce()
})

it('原生输出直接暂停，首尾渐变按秒调度并在关闭时复位', () => {
  const { graph, s, change, media } = fixture()
  graph.updatePause(s, { ...change, native: true })
  expect(media.pause).toHaveBeenCalledOnce()
  graph.setFade(4, true, 0)
  expect(graph.fade.gain.value).toBe(0)
  graph.tick(media as unknown as HTMLMediaElement, true, undefined, false)
  expect(graph.fade.gain.setTargetAtTime).toHaveBeenCalledWith(0.25, 15, 0.015)
  graph.setFade(0, false, 1)
  expect(graph.fade.gain.value).toBe(1)
  graph.close()
})

it('峰值频率使用实际采样率，静音不改写上次时钟快照', () => {
  const { graph } = fixture()
  const sample = graph.sample(false)
  expect(sample.peak).toBe(1500)
  expect(graph.sample(true).bins[32]).toBe(0)
  expect(sample.bins[32]).toBe(245)
  graph.close()
})

function queue() {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const deck = {
    prepare: vi.fn(), consider: vi.fn(), retain: vi.fn(), neural: vi.fn(), blending: () => false,
    clearPrepared: vi.fn(), stopOverlap: vi.fn(), takeLocal: vi.fn()
  }
  const media = { currentTime: 119.9, duration: 120, playbackRate: 1, readyState: 4 }
  const preload = nextTrackPreload(deck, () => media as unknown as HTMLVideoElement, () => 0.25)
  const s = empty()
  s.session = 2
  s.playing = true
  s.next = 'b'
  s.nextKey = 'second'
  const a = { id: 'a', title: 'A', artist: 'Demo', album: 'First', duration: 120, format: 'WAV' }
  s.tracks = { a, b: { ...a, id: 'b' } }
  Object.assign(s.prefs, { preload: true, transition: 'normal', output: 'browser', preloadSeconds: 20 })
  const options = { live: false, next: false, changed: true, tape: false, waitingOutput: false }
  return { s, options, media, preload, deck }
}

it('本地曲目按队列位置接管，暂停时撤销尾段计时', () => {
  const { s, options, preload, deck } = queue()
  preload.update(s, s.tracks.a, options)
  preload.primeLocal(s, true, false)
  expect(deck.prepare).toHaveBeenCalledWith('second', 'b', false, s.prefs, false)
  preload.takeLocal({ ...s, current: 'second', session: 3 }, s.tracks.b, 2, true)
  expect(deck.takeLocal).toHaveBeenCalledWith('second', 'b')
  preload.scheduleBoundary()
  expect(vi.getTimerCount()).toBe(1)
  preload.update({ ...s, playing: false }, s.tracks.a, options)
  expect(vi.getTimerCount()).toBe(0)
  expect(deck.clearPrepared).toHaveBeenCalledOnce()
  preload.close()
})

it('远程预载先留当前缓冲，临近尾段才可启动，设备等待中不抢占', () => {
  const { s, options, preload, deck, media } = queue()
  s.tracks.a.source = s.tracks.b.source = 'QQ'
  media.currentTime = 110
  preload.update(s, s.tracks.a, options)
  preload.primeLocal(s, true, false)
  preload.scheduleBoundary()
  expect(deck.prepare).not.toHaveBeenCalled()
  media.currentTime = 119
  preload.update(s, s.tracks.a, { ...options, waitingOutput: true })
  preload.scheduleBoundary()
  expect(deck.prepare).not.toHaveBeenCalled()
  preload.update(s, s.tracks.a, options)
  preload.scheduleBoundary()
  expect(deck.prepare).toHaveBeenCalledWith('second', 'b', false, s.prefs, true, 120)
  preload.close()
})

it.each([
  ['shared', 'WAV'], ['exclusive', 'WAV'], ['browser', 'M3U8']
] as const)('%s 输出的 %s 备用台等到尾段再创建，提前量按实际倍速换算', (output, format) => {
  const { s, options, media, preload, deck } = queue()
  s.prefs.output = output
  s.tracks.b.format = format
  media.currentTime = 20
  preload.update(s, s.tracks.a, options)
  preload.primeLocal(s, true, false)
  preload.scheduleBoundary()
  media.currentTime = 79
  media.playbackRate = 2
  preload.scheduleBoundary()
  expect(deck.prepare).not.toHaveBeenCalled()
  media.currentTime = 80
  preload.scheduleBoundary()
  expect(deck.prepare).toHaveBeenCalledExactlyOnceWith('second', 'b', format === 'M3U8', s.prefs, false, 120)
  preload.close()
})

it('本地原生交叉淡化保留原有预载时序', () => {
  const { s, options, media, preload, deck } = queue()
  Object.assign(s.prefs, { output: 'shared', transition: 'crossfade' })
  media.currentTime = 20
  preload.update(s, s.tracks.a, options)
  preload.scheduleBoundary()
  expect(deck.prepare).toHaveBeenCalledOnce()
  expect(deck.consider).toHaveBeenCalledOnce()
  preload.close()
})

it.each([
  ['Windows', 'exclusive', false, 0.04, {}],
  ['Windows', 'exclusive', false, 'playback', { outputFallback: true }],
  ['Windows', 'exclusive', false, 'playback', { mePlayback: 'ready' }],
  ['Windows', 'exclusive', false, 'playback', { mePlayback: 'loading' }],
  ['Windows', 'exclusive', true, 'playback', {}],
  ['Windows', 'shared', false, 'playback', {}],
  ['Windows', 'browser', false, 'playback', {}],
  ['Linux', 'exclusive', false, 'interactive', {}],
  ['Linux', 'browser', false, 'interactive', {}]
] as const)('%s 的 %s 输出按低延迟设置 %s 选择音频回调周期 %#', (userAgent, output, lowLatency, expected, route) => {
  vi.stubGlobal('localStorage', { getItem: () => '48000' })
  vi.stubGlobal('navigator', { userAgent })
  const create = vi.fn()
  vi.stubGlobal('AudioContext', class {
    constructor(options: AudioContextOptions) { create(options) }
  })
  const state = empty()
  Object.assign(state, route)
  Object.assign(state.prefs, { output, lowLatency })
  createAudioContext(state)
  expect(create).toHaveBeenCalledExactlyOnceWith({ latencyHint: expected, sampleRate: 48000 })
})
