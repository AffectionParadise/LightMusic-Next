import { afterEach, expect, it, vi } from 'vitest'
import { defaults, empty, type Track } from '../../src/shared/model'
import { mixPlan, playbackGain } from '../../src/core/playbackControl'
import { Order, entries } from '../../src/core/queue'
import { captureStatus, playbackEnvironment } from '../../src/main/playback/playbackEnvironment'
import { update } from '../../src/main/preferences/preferences'
import { resetTrackEffects } from '../../src/shared/effects'

afterEach(() => {
  vi.useRealTimers()
})

it('keeps the old playback defaults and rejects invalid policies and durations', () => {
  const p = structuredClone(defaults)
  update(p, {
    pauseFadeMs: 2,
    resumeFadeMs: Infinity,
    stopFadeMs: 4000,
    queuePlacement: 'now',
    smartTarget: -99,
    adaptiveMix: 1,
    transcodeFallback: 'false',
    voiceInputPause: 'true'
  })
  expect(p).toEqual(defaults)
  expect(p).toMatchObject({
    pauseFadeMs: 75,
    resumeFadeMs: 110,
    stopFadeMs: 200,
    queuePlacement: 'append',
    transcodeFallback: true,
    voiceInputPause: false,
    shuffleRoundNoRepeat: true,
    adaptiveMix: false
  })
})

it('plans whole bars without exceeding the wall-clock cap and falls back on missing tempo', () => {
  const p = { ...defaults, transition: 'crossfade', adaptiveMix: true, crossfadeSeconds: 9 }
  expect(mixPlan(p, 120, 121)).toEqual({ seconds: 8, bars: 4 })
  expect(mixPlan(p, 120, 60)).toEqual({ seconds: 8, bars: 4 })
  expect(mixPlan(p, 120, 130)).toEqual({ seconds: 4, bars: 2 })
  expect(mixPlan(p, 120, 160)).toEqual({ seconds: 2, bars: 1 })
  expect(mixPlan({ ...p, speed: 2 }, 120, 120)).toEqual({ seconds: 8, bars: 8 })
  for (const bpm of [NaN, undefined, 0, -4, 600])
    expect(mixPlan(p, bpm, 120)).toEqual({ seconds: 9, bars: 0 })
  expect(mixPlan({ ...p, adaptiveMix: false }, 120, 120).seconds).toBe(9)
})

it('uses measured loudness or tags, protects peaks, and honors custom targets', () => {
  const p = { ...defaults, replay: true, smartGain: true, smartTarget: -16 }
  const track = { replayGain: -3, albumGain: -1 } as Track
  const notes = { marks: [], measurement: { wave: [], peak: -6, lufs: -10 } }
  expect(playbackGain(p, track, notes).db).toBe(-6)
  expect(playbackGain(p, track).db).toBe(-3)
  expect(playbackGain(p, { ...track, replayGain: 4 }).db).toBe(0)
  expect(playbackGain(p, track, { ...notes, target: -18 }).db).toBe(-8)
  expect(playbackGain({ ...p, effectsOn: false }, track).db).toBe(0)
  resetTrackEffects(p)
  expect(p.smartGain && p.smartTarget).toBe(-16)
  p.smartGain = false
  expect(playbackGain(p, track).db).toBe(-1)
  expect(playbackGain(p, { ...track, albumGain: undefined }).db).toBe(-3)
  p.albumGain = false
  expect(playbackGain(p, { ...track, replayGain: 8, trackPeak: 1 }).db).toBe(0)
})

it('keeps repeatable random draws stable across preloads, backwards navigation and explicit insertion', () => {
  const q = entries(['a', 'b', 'c', 'd'])
  const [a, b, c] = q.map((x) => x.key)
  const order = new Order(() => 0)
  order.setRoundMode(false, a)
  expect(order.peek(q, a, 104)).toBe(b)
  expect(order.peek(q, a, 104, 1, true)).toBe(b)
  order.accept(b, 1, q.length)
  expect(order.peek(q, b, 104)).toBe(a)
  expect(order.peek(q, b, 104, -1)).toBe(a)
  order.reset(a, [c])
  expect(order.peek(q, a, 104)).toBe(c)
  order.setRoundMode(true, a)
  const visited = new Set([a])
  let key = a
  for (let i = 1; i < q.length; i++) {
    key = order.peek(q, key, 104)!
    order.accept(key, 1, q.length)
    visited.add(key)
  }
  expect(visited.size).toBe(q.length)
})

function playback() {
  vi.useFakeTimers()
  const s = empty()
  s.nativeOutput = true
  s.playing = true
  s.current = 'key'
  s.prefs = { ...s.prefs, preventDisplaySleep: true, voiceInputPause: true }
  const block = { start: vi.fn(() => 0), stop: vi.fn() }
  const read = vi.fn<() => Promise<boolean | undefined>>().mockResolvedValue(true)
  const toggle = vi.fn(() => {
    s.playing = !s.playing
    env.sync()
  })
  const env = playbackEnvironment(block, () => s, toggle, vi.fn(), read)
  return { env, block, s, read, toggle }
}

it('excludes our exact executable without excluding another Electron capture', () => {
  const user = 'HKEY_CURRENT_USER\\mic\\NonPackaged\\C:#App#Electron.exe\n LastUsedTimeStop REG_QWORD 0x0\n'
  expect(captureStatus(user,'c:\\app\\electron.exe')).toBe(false)
  expect(captureStatus(user+user.replace('App','Call'),'C:\\APP\\electron.exe')).toBe(true)
  expect(captureStatus('unavailable','c:\\app.exe')).toBeUndefined()
})

it('ignores transient capture and requires consecutive confirmed samples', async () => {
  const {env,read,toggle} = playback()
  read.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    .mockResolvedValueOnce(undefined)
  env.sync()
  await vi.advanceTimersByTimeAsync(8001)
  expect(toggle).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(2000)
  expect(toggle).toHaveBeenCalledTimes(1)
  toggle()
  read.mockResolvedValueOnce(false)
  await vi.advanceTimersByTimeAsync(6000)
  expect(toggle).toHaveBeenCalledTimes(2)
  env.close()
})

it('holds one display lock and resumes only after two confirmed idle samples', async () => {
  const { env, block, s, read } = playback()
  env.sync()
  env.sync()
  expect(block.start).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(s.playing).toBe(true)
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.playing).toBe(false)
  expect(block.stop).toHaveBeenCalledWith(0)
  read.mockResolvedValueOnce(undefined).mockResolvedValue(false)
  await vi.advanceTimersByTimeAsync(4000)
  expect(s.playing).toBe(false)
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.playing && s.displayAwake).toBe(true)
  env.close()
  expect(block.stop).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('honors manual resume and ignores late capture results from an old session', async () => {
  const { env, s, read, toggle } = playback()
  env.sync()
  await vi.advanceTimersByTimeAsync(2001)
  expect(s.playing).toBe(false)
  toggle()
  await vi.advanceTimersByTimeAsync(2000)
  expect(s.playing).toBe(true)
  let resolve!: (active: boolean) => void
  read.mockReturnValueOnce(
    new Promise<boolean>((done) => {
      resolve = done
    })
  )
  await vi.advanceTimersByTimeAsync(2000)
  s.session++
  s.playing = false
  env.sync()
  resolve(false)
  await vi.advanceTimersByTimeAsync(5000)
  expect(toggle).toHaveBeenCalledTimes(2)
  expect(s.playing).toBe(false)
  expect(s.voiceStatus).toBeUndefined()
  env.close()
})
