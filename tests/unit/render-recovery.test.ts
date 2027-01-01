import { afterEach, expect, it, vi } from 'vitest'
import { watchRenderClock } from '../../src/renderer/src/audio/renderRecovery'

afterEach(() => vi.useRealTimers())
function fixture(reconnect?: () => Promise<void>) {
  vi.useFakeTimers()
  const clock = Object.assign(new EventTarget(), {
    state: 'running',
    currentTime: 10,
    resume: vi.fn(async () => { clock.state = 'running' }),
    suspend: vi.fn(async () => { clock.state = 'suspended' })
  })
  const media = { seeking: false, paused: false, readyState: 4, currentTime: 12.639 }
  const state = { session: 17, route: 2, epoch: 1, media, started: true, playing: true }
  const play = vi.fn()
  const stop = watchRenderClock(clock as unknown as AudioContext, () =>
    state.playing ? { ...state } : null, play, reconnect)
  return { state, clock, play, stop, media }
}

it('retries an occupied output with backoff, without starting a second session', async () => {
  const { state, clock, stop } = fixture()
  clock.state = 'suspended'
  clock.resume.mockRejectedValueOnce(Error('busy')).mockRejectedValueOnce(Error('busy'))
  clock.dispatchEvent(new Event('statechange'))
  await vi.advanceTimersByTimeAsync(2900)
  expect(clock.resume).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(100)
  expect(clock.resume).toHaveBeenCalledTimes(3)
  expect(clock.state).toBe('running')
  expect(state.session).toBe(17)
  stop()
})

it('resumes a frozen output even if Chromium suspends it without settling the promise', async () => {
  const { clock, stop } = fixture()
  clock.suspend.mockImplementationOnce(() => {
    clock.state = 'suspended'
    clock.dispatchEvent(new Event('statechange'))
    return new Promise<void>(() => {})
  })
  await vi.advanceTimersByTimeAsync(3100)
  expect(clock.resume).toHaveBeenCalledOnce()
  expect(clock.state).toBe('running')
  stop()
})

it('reconnects the same suspended output only after an unresolved resume during playback', async () => {
  const reconnect = vi.fn(async () => {})
  const { clock, stop, play } = fixture(reconnect)
  clock.state = 'suspended'
  clock.resume.mockImplementationOnce(() => new Promise<void>(() => {}))
  clock.dispatchEvent(new Event('statechange'))
  await vi.advanceTimersByTimeAsync(799)
  expect(reconnect).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(reconnect).toHaveBeenCalledOnce()
  expect(clock.state).toBe('running')
  expect(play).not.toHaveBeenCalled()
  stop()
})

it.each(['pause', 'seek', 'session', 'route', 'close', 'startup', 'recovered'])(
  'does not reconnect a stale or already recovered output after %s',
  async (reason) => {
    const reconnect = vi.fn(async () => {})
    const { clock, state, stop, play, media } = fixture(reconnect)
    if (reason === 'startup') state.started = false
    clock.state = 'suspended'
    clock.resume.mockImplementationOnce(() => new Promise<void>(() => {}))
    clock.dispatchEvent(new Event('statechange'))
    if (reason === 'pause') state.playing = false
    if (reason === 'seek') media.seeking = true
    if (reason === 'session') state.session++
    if (reason === 'route') state.route++
    if (reason === 'close') stop()
    if (reason === 'recovered') clock.state = 'running'
    await vi.advanceTimersByTimeAsync(801)
    expect(reconnect).not.toHaveBeenCalled()
    expect(play).not.toHaveBeenCalled()
    stop()
  }
)

it('retries an unresolved resume at startup and starts the still-current media', async () => {
  const { state, clock, media, play, stop } = fixture()
  state.started = false
  media.paused = true
  clock.state = 'suspended'
  clock.resume.mockImplementationOnce(() => new Promise<void>(() => {}))
  clock.dispatchEvent(new Event('statechange'))
  await vi.advanceTimersByTimeAsync(2500)
  expect(clock.resume).toHaveBeenCalledTimes(2)
  expect(play).toHaveBeenCalledOnce()
  stop()
})

it('releases the recovery slot after a stalled operation without reviving an old session', async () => {
  const { clock, media, state, play, stop } = fixture()
  let release!: () => void
  clock.resume.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve }))
  clock.state = 'suspended'
  clock.dispatchEvent(new Event('statechange'))
  state.session++
  media.paused = true
  await vi.advanceTimersByTimeAsync(2500)
  expect(clock.state).toBe('running')
  expect(play).toHaveBeenCalledOnce()
  release()
  await vi.advanceTimersByTimeAsync(100)
  expect(play).toHaveBeenCalledOnce()
  stop()
})

it.each(['seek', 'pause', 'switch', 'route', 'close'])('cancels stale clock recovery on %s', async (why) => {
  const { clock, media, state, stop, play } = fixture()
  let resolve!: () => void
  clock.suspend.mockImplementation(() => new Promise<void>((done) => { resolve = done }))
  await vi.advanceTimersByTimeAsync(2000)
  expect(clock.suspend).toHaveBeenCalledTimes(1)
  media.paused = true
  if (why === 'seek') media.seeking = true
  if (why === 'pause') state.playing = false
  if (why === 'switch') state.session++
  if (why === 'route') state.route++
  if (why === 'close') stop()
  resolve()
  await vi.advanceTimersByTimeAsync(10)
  expect(clock.resume).not.toHaveBeenCalled()
  expect(play).not.toHaveBeenCalled()
  stop()
})

it('ignores decoder buffering and advancing silence, bounds retries and rearms on progress', async () => {
  const { clock, media, state, stop } = fixture()
  media.readyState = 2
  await vi.advanceTimersByTimeAsync(9000)
  media.readyState = 4
  for (let i = 0; i < 4; i++) {
    clock.currentTime++
    await vi.advanceTimersByTimeAsync(1000)
  }
  expect(clock.suspend).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(25000)
  expect(clock.suspend).toHaveBeenCalledTimes(5)
  clock.currentTime++
  await vi.advanceTimersByTimeAsync(2000)
  expect(clock.suspend).toHaveBeenCalledTimes(6)
  state.playing = false
  clock.state = 'suspended'
  clock.dispatchEvent(new Event('statechange'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(clock.resume).toHaveBeenCalledTimes(6)
  stop()
})

it('音频图报告运行但恢复后两个时钟仍停滞时，只重连同一输出一次', async () => {
  const reconnect = vi.fn(async () => {})
  const { clock, media, play, stop } = fixture(reconnect)
  await vi.advanceTimersByTimeAsync(2319)
  expect(clock.state).toBe('running')
  expect(clock.resume).toHaveBeenCalledOnce()
  expect(reconnect).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(reconnect).toHaveBeenCalledOnce()
  expect(media.currentTime).toBe(12.639)
  expect(play).not.toHaveBeenCalled()
  stop()
})

it.each(['图时钟', '媒体时钟', '缓冲', '暂停', '定位', '会话', '设备', '代次', '关闭', '媒体元素', '未启动'])(
  '等待渲染恢复期间发生%s变化时不重连旧输出', async reason => {
    const reconnect = vi.fn(async () => {})
    const { clock, state, media, stop } = fixture(reconnect)
    await vi.advanceTimersByTimeAsync(2140)
    expect(clock.resume).toHaveBeenCalledOnce()
    if (reason === '图时钟') clock.currentTime += 0.02
    if (reason === '媒体时钟') media.currentTime += 0.02
    if (reason === '缓冲') media.readyState = 2
    if (reason === '暂停') media.paused = true
    if (reason === '定位') media.seeking = true
    if (reason === '会话') state.session++
    if (reason === '设备') state.route++
    if (reason === '代次') state.epoch++
    if (reason === '关闭') stop()
    if (reason === '媒体元素') state.media = { ...media }
    if (reason === '未启动') state.started = false
    await vi.advanceTimersByTimeAsync(300)
    expect(reconnect).not.toHaveBeenCalled()
    stop()
  }
)
