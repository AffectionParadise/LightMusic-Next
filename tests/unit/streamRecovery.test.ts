import { afterEach, expect, it, vi } from 'vitest'
import { streamRecovery } from '../../src/renderer/src/audio/streamRecovery'
import { attachStream } from '../../src/renderer/src/audio/videoStream'
import { empty } from '../../src/shared/model'

vi.mock('../../src/renderer/src/audio/videoStream', () => ({
  attachStream: vi.fn(async () => {}), streamInfo: () => undefined
}))
vi.mock('../../src/renderer/src/audio/seekBuffer', () => ({ seekBuffer: { bind: vi.fn() } }))

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

function fixture(live = false) {
  vi.useFakeTimers()
  const events = new EventTarget()
  vi.stubGlobal('window', {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    setTimeout
  })
  const s = empty()
  s.prefs.connectionRetries = 1
  s.prefs.mediaTimeout = 10
  s.playing = true
  const media = { load: vi.fn(), removeAttribute() {}, readyState: 1 }
  const play = vi.fn(), fail = vi.fn(), rememberPosition = vi.fn()
  const recovery = streamRecovery({
    current: () => media as unknown as HTMLVideoElement,
    waitingOutput: () => false, started: () => false, position: () => 42,
    play, fail, rememberPosition
  }, { waiting: false, attempt: 0, record: vi.fn() })
  recovery.update(s, true, true, live)
  return { recovery, s, media, play, fail, rememberPosition, events }
}

it('清单挂接失败后即便异步方法正常返回也不能再发出播放', async () => {
  const { recovery, s, play, fail } = fixture()
  vi.mocked(attachStream).mockImplementationOnce(async (_, __, ___, failed) => failed())
  recovery.open('first', s.prefs)
  await vi.advanceTimersByTimeAsync(0)
  expect(fail).toHaveBeenCalledOnce()
  expect(play).not.toHaveBeenCalled()
  recovery.close()
})

it('相同会话换清单后忽略旧连接，关闭后忽略迟到结果', async () => {
  const { recovery, s, play, fail } = fixture()
  recovery.open('first', s.prefs)
  recovery.open('second', s.prefs)
  const [old, latest] = vi.mocked(attachStream).mock.calls
  expect(old[2]()).toBe(false)
  expect(latest[2]()).toBe(true)
  old[3]()
  await vi.advanceTimersByTimeAsync(0)
  expect(play).toHaveBeenCalledOnce()
  recovery.open('third', s.prefs)
  recovery.close()
  vi.mocked(attachStream).mock.calls[2][3]()
  await vi.advanceTimersByTimeAsync(0)
  expect(play).toHaveBeenCalledOnce()
  expect(fail).not.toHaveBeenCalled()
})

it('点播启动进度只能延期到原时限的四倍，重试沿用六百毫秒间隔', async () => {
  const { recovery, media, rememberPosition, play, fail } = fixture()
  recovery.monitor(true)
  for (let i = 0; i < 4; i++) {
    await vi.advanceTimersByTimeAsync(9000)
    recovery.monitor()
  }
  await vi.advanceTimersByTimeAsync(3999)
  expect(rememberPosition).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(rememberPosition).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(599)
  expect(play).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(media.load).toHaveBeenCalledOnce()
  expect(play).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(10000)
  expect(fail).toHaveBeenCalledWith('媒体缓冲超时')
  recovery.close()
})

it('暂停时清单失败只在恢复时重开一次', async () => {
  const { recovery, s, play, fail } = fixture()
  recovery.open('first', s.prefs)
  s.playing = false
  recovery.update(s, false, true, false)
  vi.mocked(attachStream).mock.calls[0][3]()
  expect(recovery.resume(false)).toBe(false)
  s.playing = true
  recovery.update(s, false, true, false)
  expect(recovery.resume(true)).toBe(true)
  expect(recovery.resume(true)).toBe(false)
  await vi.advanceTimersByTimeAsync(0)
  expect(attachStream).toHaveBeenCalledTimes(2)
  expect(play).toHaveBeenCalledOnce()
  expect(fail).not.toHaveBeenCalled()
  recovery.close()
})

it('点播在重连等待期间自行恢复时不重载媒体，后续真正断流仍有一次重试', async () => {
  const { recovery, media, play, fail } = fixture()
  recovery.monitor(true)
  await vi.advanceTimersByTimeAsync(10599)
  expect(recovery.reconnecting).toBe(true)
  media.readyState = 3
  recovery.onPlaying()
  await vi.advanceTimersByTimeAsync(1)
  expect(media.load).not.toHaveBeenCalled()
  expect(play).not.toHaveBeenCalled()
  expect(recovery.reconnecting).toBe(false)
  media.readyState = 1
  expect(recovery.retryStream()).toBe(true)
  await vi.advanceTimersByTimeAsync(600)
  expect(media.load).toHaveBeenCalledOnce()
  expect(play).toHaveBeenCalledOnce()
  expect(recovery.retryStream()).toBe(false)
  expect(fail).not.toHaveBeenCalled()
  recovery.close()
})

it('点播未真正可播时迟到的播放事件不能撤销重试，已执行的重试不返还次数', async () => {
  const { recovery, media } = fixture()
  expect(recovery.retryStream()).toBe(true)
  recovery.onPlaying()
  await vi.advanceTimersByTimeAsync(600)
  expect(media.load).toHaveBeenCalledOnce()
  media.readyState = 3
  recovery.onPlaying()
  expect(recovery.retryStream()).toBe(false)
  recovery.close()
})

it('直播恢复联网只重连一次，关闭后不再重连', async () => {
  const { recovery, s, play, events } = fixture(true)
  recovery.open('live', s.prefs)
  expect(recovery.retryStream()).toBe(true)
  events.dispatchEvent(new Event('online'))
  events.dispatchEvent(new Event('online'))
  await vi.advanceTimersByTimeAsync(800)
  expect(attachStream).toHaveBeenCalledTimes(2)
  expect(play).toHaveBeenCalledOnce()
  expect(recovery.retryStream()).toBe(true)
  recovery.close()
  events.dispatchEvent(new Event('online'))
  expect(vi.getTimerCount()).toBe(0)
  expect(attachStream).toHaveBeenCalledTimes(2)
})
