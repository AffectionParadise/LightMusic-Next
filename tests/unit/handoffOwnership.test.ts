import { afterEach, expect, it, vi } from 'vitest'
import { audioHandoff } from '../../src/renderer/src/audio/audioHandoff'
import { pcmStartup } from '../../src/renderer/src/audio/pcmStartup'
import { empty, type Bridge } from '../../src/shared/model'

vi.mock('../../src/renderer/src/audio/htdemucs/prepare', () => ({
  neuralPrep: () => ({ clear: vi.fn() })
}))
vi.mock('../../src/renderer/src/audio/transitionCue', () => ({ transitionCue: vi.fn() }))
vi.mock('../../src/renderer/src/audio/videoStream', () => ({
  liveStream: () => false, endStream: vi.fn(), streamInfo: () => undefined
}))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

// 合成两台的播放时钟与已缓冲区间，实际运行交接状态机，不启动设备或读取音频。
function fixture(convert = async () => false) {
  vi.useFakeTimers()
  const node = () => ({
    gain: { value: 0, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} },
    connect: (next: unknown) => next
  })
  const ctx = { currentTime: 0, createGain: node, createMediaElementSource: node }
  const element = () => ({
    currentTime: 10, duration: 180, playbackRate: 1, readyState: 4, paused: false, ended: false,
    buffered: { length: 1, start: () => 0, end: () => 180 },
    play: vi.fn(async function(this: { paused: boolean }) { this.paused = false }),
    pause() { this.paused = true }, load() {}, hasAttribute: () => false
  })
  const current = element(), next = element()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { createElement: () => next })
  let start!: Parameters<Bridge['onWarmAudio']>[0]
  const reply = vi.fn()
  const api = {
    onWarmAudio(cb: typeof start) { start = cb; return () => {} },
    audioWarmed: reply,
    report: vi.fn()
  }
  const handoff = audioHandoff(
    ctx as unknown as AudioContext, current as unknown as HTMLVideoElement,
    api as unknown as Bridge, () => 1, () => true, pcmStartup(convert), vi.fn()
  )
  const request = { session: 1, id: 'handoff-1', duration: 180 }
  async function warm() {
    start(request)
    await vi.advanceTimersByTimeAsync(24)
    next.currentTime = current.currentTime
    await vi.advanceTimersByTimeAsync(48)
    expect(reply).toHaveBeenCalledWith(request.id, true)
  }
  return { current, next, handoff, start, request, warm, reply }
}

it('备用台报告就绪后才收到试听时长，切换前仍须拒绝', async () => {
  const { next, handoff, warm, request } = fixture()
  await warm()
  next.duration = 30
  expect(handoff.commit(request.id)).toBeUndefined()
  expect(next.paused).toBe(true)
  handoff.close()
})

it('自然结束申请已发出后才收到试听时长，禁止接管', () => {
  const { current, next, handoff } = fixture()
  const prefs = empty().prefs
  current.ended = true
  handoff.prepare('second', 'b', false, prefs, true, 180)
  expect(handoff.finish()).toBe('second')
  next.duration = 30
  expect(handoff.promote(1, 'second', prefs, 0)).toBeUndefined()
  handoff.close()
})

it('预热成功只接管一次，旧台延迟释放', async () => {
  const { next, current, handoff, warm, request } = fixture()
  await warm()
  expect(handoff.commit(request.id)).toBe(next)
  expect(current.paused).toBe(false)
  await vi.advanceTimersByTimeAsync(125)
  expect(current.paused).toBe(true)
  expect(handoff.commit(request.id)).toBeUndefined()
  handoff.close()
  expect(vi.getTimerCount()).toBe(0)
})

it('旧播放请求迟到的失败不能取消同标识的新预热', async () => {
  const { next, handoff, start, warm, reply, request } = fixture()
  let reject!: (error: Error) => void
  next.play.mockReturnValueOnce(new Promise<void>((_, fail) => { reject = fail }))
  start(request)
  await vi.advanceTimersByTimeAsync(48)
  expect(next.play).toHaveBeenCalledOnce()
  start({ ...request, cancel: true })
  await warm()
  reject(Error('过期请求'))
  await vi.advanceTimersByTimeAsync(0)
  expect(reply).toHaveBeenCalledOnce()
  expect(handoff.commit(request.id)).toBe(next)
  handoff.close()
})

it('已转码的预载只交给匹配的本地曲目和本次队列位置', async () => {
  const convert = vi.fn(async () => true)
  const { next, handoff } = fixture(convert)
  const id = 'a'.repeat(64)
  const el = Object.assign(next, {
    paused: true, currentTime: 0, error: true, src: '', onerror: undefined as undefined | (() => Promise<void>)
  })
  handoff.prepare('second', id, false, { ...empty().prefs, transcodeFallback: true }, false)
  await el.onerror!()
  expect(el.src).toBe('light://pcm/' + id + '?session=1&read=1')
  el.error = false
  expect(handoff.takeLocal('another', id)).toBeUndefined()
  const url = el.src
  el.src = url.replace('session=1', 'session=2')
  expect(handoff.takeLocal('second', id)).toBeUndefined()
  el.src = url
  expect(handoff.takeLocal('second', id)).toBe(next)
  expect(convert).toHaveBeenCalledOnce()
  handoff.close()
})

it('普通本地备用台先取元数据，临近曲尾不更换文件就提升到完整预读', () => {
  const { next, current, handoff } = fixture()
  const prefs = { ...empty().prefs, transition: 'normal' as const, output: 'browser' as const, preloadSeconds: 20 }
  const el = Object.assign(next, { preload: 'auto', src: '', load: vi.fn() })
  const prepare = () => handoff.prepare('second', 'song', false, prefs, false)
  prepare()
  expect(el.preload).toBe('metadata')
  current.currentTime = 141
  current.playbackRate = 2
  prepare()
  expect(el.preload).toBe('auto')
  expect(el.load).toHaveBeenCalledOnce()
  handoff.clearPrepared()
  current.currentTime = 1
  handoff.prepare('remote', 'song', false, prefs, true)
  expect(el.preload).toBe('auto')
  handoff.clearPrepared()
  handoff.prepare('fade', 'song', false, { ...prefs, transition: 'crossfade' }, false)
  expect(el.preload).toBe('auto')
  handoff.close()
})
