import { afterEach, expect, it, vi } from 'vitest'
import { watchRenderClock } from '../../src/renderer/src/audio/renderRecovery'

afterEach(() => vi.useRealTimers())
function fixture() {
  vi.useFakeTimers()
  const clock = Object.assign(new EventTarget(), {
    state: 'running',
    currentTime: 10,
    resume: vi.fn(async () => { clock.state = 'running' }),
    suspend: vi.fn(async () => { clock.state = 'suspended' })
  })
  const media = { seeking: false, paused: false, readyState: 4 }
  const state = { session: 17, route: 2, media, started: true, playing: true }
  const play = vi.fn()
  const stop = watchRenderClock(clock as unknown as AudioContext, () =>
    state.playing ? { ...state } : null, play)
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
