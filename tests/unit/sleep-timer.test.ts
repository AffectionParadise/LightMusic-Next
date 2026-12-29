import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  SleepClock,
  blocksTransition,
  canExtend,
  sleepFade,
  sleepTime,
  timerLabel,
  wallTime
} from '../../src/core/sleepClock'
import { freshTools, type ToolCommand } from '../../src/shared/playbackTools'
import { PlaybackSleep } from '../../src/main/playback/playbackSleep'
import { commandSchema } from '../../src/main/commands'
import type { State } from '../../src/shared/model'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

function playback() {
  const state = {
    tools: freshTools('a'),
    current: 'a',
    session: 1,
    startedSession: 1,
    duration: 60,
    time: 10,
    playing: true,
    prefs: { speed: 1 }
  } as State
  const refresh = vi.fn()
  const quit = vi.fn()
  const timer = new PlaybackSleep(() => state, refresh, quit)
  const run = (value?: number, label?: string, sleep?: ToolCommand['sleep']) =>
    timer.command({
      type: 'playbackTools',
      session: state.session,
      action: 'sleep',
      value,
      label,
      sleep
    })
  return { state, t: state.tools!, refresh, timer, quit, run }
}

it('binds a due timer to an entry, preserves it across sessions and distinguishes explicit playback', () => {
  for (const requested of [true, false]) {
    const { state, t, timer, run, quit } = playback()
    run(1, 'finish', { quitAfter: true })
    state.current = 'another-copy'
    vi.advanceTimersByTime(60000)
    expect(t.waitingKey).toBe(state.current)
    expect(timer.blocked).toBe(true)
    expect(timer.select(state.current, true, false)).toBe(true)
    expect(t.waitingKey).toBe(state.current)
    expect(timer.select('other', true, requested)).toBe(requested)
    expect(t.sleepResult?.reason).toBe(requested ? 'changed' : 'skipped')
    expect(t.sleepId).toBeUndefined()
    vi.runAllTimers()
    expect(quit).not.toHaveBeenCalled()
  }
})

it('counts only natural ends and stops once, including when the timeout arrives late', () => {
  const { t, timer, run, quit } = playback()
  run(2, 'tracks', { quitAfter: true })
  expect(timer.select('b', true, false)).toBe(true)
  expect(t.remainingTracks).toBe(2)
  expect(timer.boundary()).toBe(false)
  expect(timerLabel(t, false)).toBe('剩余 1 首')
  expect(timer.boundary()).toBe(true)
  expect(timer.boundary()).toBe(false)
  vi.runAllTimers()
  expect(quit).toHaveBeenCalledTimes(1)
  const clock = new SleepClock(vi.fn(), () => true)
  clock.schedule(Date.now() + 500, 'at-end')
  vi.setSystemTime(Date.now() + 600)
  expect(clock.boundary()).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})

it('handles extension atomically, ignores obsolete updates and never reuses a quit choice', () => {
  const { run, t, quit } = playback()
  run(10, 'finish', { quitAfter: true })
  const id = t.sleepId!
  const first = t.timer!
  run(0, 'extend', { id })
  run(0, 'extend', { id })
  expect(t.timer).toBe(first + 600000)
  run(1, 'tracks', { id })
  expect(t.quitAfter).toBeUndefined()
  expect(run(0, 'extend', { id })).toBeTruthy()
  expect(run(0, undefined, { id })).toBeTruthy()
  for (const args of [[-1], [0, 'at'], [1.5], [3, 'invalid'], [100, 'tracks'], [undefined]] as const)
    expect(run(args[0], args[1])).toBeTruthy()
  expect(t.remainingTracks).toBe(1)
  vi.advanceTimersByTime(1500000)
  expect(quit).not.toHaveBeenCalled()
})

it('supports a bounded wait and a fresh five minutes from the end-of-track phase', () => {
  const { run, state, t } = playback()
  const now = Date.now()
  run(now + 1000, 'at-end', { latest: now + 2000 })
  expect(canExtend(t)).toBe(false)
  vi.advanceTimersByTime(1200)
  expect(t.waitingKey).toBe('a')
  expect(run(0, 'extend', { id: t.sleepId })).toBeTruthy()
  expect(t.latest).toBe(now + 2000)
  run(1, 'current')
  expect(run(0, 'extend', { id: t.sleepId })).toBe('')
  expect(t.timer).toBe(Date.now() + 300000)
  expect(t.finishTrack).toBeFalsy()
  vi.advanceTimersByTime(300000)
  expect(state.playing).toBe(false)
  state.playing = true
  run(1, 'finish', { latest: Date.now() + 61000 })
  vi.advanceTimersByTime(60000)
  expect(state.playing).toBe(true)
  vi.advanceTimersByTime(1000)
  expect(t.sleepResult?.reason).toBe('limit')
  expect(state.playing).toBe(false)
})

it('protects a loop until explicit consent or the deadline and discards stale snapshots', () => {
  const { t, run, timer } = playback()
  t.a = 1
  t.b = 8
  expect(run(1, 'tracks')).toBeTruthy()
  expect(t.b).toBe(8)
  run(1, 'tracks', { exitLoop: true })
  expect(t.b).toBeUndefined()
  run(0)
  expect(t.restoreLoop).toBe(true)
  expect(run(undefined, 'restore')).toBe('')
  expect([t.a, t.b]).toEqual([1, 8])
  run(1, 'finish')
  expect(t.b).toBe(8)
  vi.advanceTimersByTime(60000)
  expect(t.b).toBeUndefined()
  run(0)
  timer.changeLoop()
  expect(run(undefined, 'restore')).toBeTruthy()
  expect(t.a).toBeUndefined()
})

it('resolves competing stops, missing duration, live input, stalls and queue exhaustion', () => {
  const { state, t, timer, run, quit } = playback()
  t.stopAt = 20
  run(2, 'tracks', { quitAfter: true })
  expect(t.stopAt).toBe(20)
  timer.end('chapter')
  expect(t.stopAt).toBeUndefined()
  expect(t.sleepId).toBeUndefined()
  for (const duration of [0, 30]) {
    state.playing = true
    state.duration = duration
    timer.sample(false, !!duration)
    run(1, 'finish')
    vi.advanceTimersByTime(60000)
    expect(state.playing).toBe(false)
    expect(t.sleepResult?.reason).toBe('unavailable')
  }
  run(2, 'tracks')
  expect(timer.end('empty')).toBe(true)
  expect(t.remainingTracks).toBeUndefined()
  run(1, 'tracks')
  timer.sample(true, false)
  expect(t.sleepResult?.reason).toBe('live')
  expect(run(1, 'current')).toBeTruthy()
  expect(run(1, 'finish')).toBeTruthy()
  expect(run(1)).toBe('')
  timer.select('', false, false)
  vi.runAllTimers()
  expect(quit).not.toHaveBeenCalled()
})

it('keeps elapsed time across clock edits, counts suspension and does not restart a wait on wake', () => {
  const notify = vi.fn()
  const clock = new SleepClock(
    notify,
    () => true,
    undefined,
    () => performance.now()
  )
  clock.schedule(1)
  vi.setSystemTime(Date.now() + 500000)
  clock.check()
  expect(clock.plan.timer).toBe(Date.now() + 60000)
  expect(notify.mock.calls).toEqual([[false]])
  notify.mockClear()
  clock.suspend()
  vi.setSystemTime(Date.now() + 65000)
  clock.resume()
  expect(clock.result?.reason).toBe('wake')
  clock.schedule(1, 'finish')
  vi.advanceTimersByTime(60000)
  expect(clock.plan.waitingKey).toBeTruthy()
  clock.suspend()
  clock.resume()
  expect(clock.result?.reason).toBe('wake')
  expect(notify.mock.calls).toEqual([[true], [false], [true]])
  clock.schedule(Date.now() + 5000, 'at')
  vi.setSystemTime(Date.now() + 10000)
  clock.check()
  expect(clock.result?.reason).toBe('time')
})

it('rejects DST gaps, labels both occurrences of a fold and keeps the next local day explicit', () => {
  const now = new Date(2026, 11, 31, 23, 0, 10)
  expect(sleepTime(wallTime('23:00', now)!, false, +now)).toBe('明天 23:00')
  const before = process.env.TZ
  try {
    process.env.TZ = 'America/New_York'
    const gapNow = new Date(2026, 2, 8, 1)
    expect(wallTime('02:30', gapNow)).toBeUndefined()
    const first = wallTime('01:30', new Date(2026, 10, 1, 0))!
    const second = wallTime('01:30', new Date(first + 1))!
    expect(second - first).toBe(3600000)
    expect(sleepTime(first, true, first)).not.toBe(sleepTime(second, true, first))
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
})

it('prevents overlapping handoff and isolates the temporary gain from user volume', () => {
  const now = Date.now()
  const p = { timer: now + 10000, fadeSeconds: 15 as const }
  expect(blocksTransition(p, 13)).toBe(true)
  expect(blocksTransition(p, 9)).toBe(false)
  expect(sleepFade(p, 13)).toBeCloseTo(2 / 3)
  expect(sleepFade({ ...p, finishTrack: true }, 13)).toBeCloseTo(13 / 15)
  expect(sleepFade({ ...p, finishTrack: true }, 8)).toBe(1)
  expect(sleepFade({ ...p, timer: now + 300000 }, 13)).toBe(1)
  expect(sleepFade({ remainingTracks: 1, fadeSeconds: 30 }, 6)).toBeCloseTo(0.2)
  expect(sleepFade({}, 1)).toBe(1)
})

it('quits once when paused at the deadline, never on cancellation or an early manual pause', () => {
  const { run, state, t, quit } = playback()
  run(1, 'finish', { quitAfter: true })
  run(0)
  vi.advanceTimersByTime(61000)
  expect(quit).not.toHaveBeenCalled()
  run(1, 'current', { quitAfter: true })
  run(undefined, 'pause', { id: t.sleepId })
  vi.runAllTimers()
  expect(state.playing).toBe(false)
  expect(quit).not.toHaveBeenCalled()
  run(Date.now() + 1000, 'at-end', { quitAfter: true })
  vi.runAllTimers()
  expect(quit).toHaveBeenCalledTimes(1)
  expect(t.sleepId).toBeUndefined()
})

it('rejects untrusted timer options before execution', () => {
  for (const sleep of [
    { id: -1 },
    { latest: 1.1 },
    { quitAfter: 'yes' },
    { fadeSeconds: 90 },
    { system: 'exit' }
  ])
    expect(
      commandSchema.safeParse({ type: 'playbackTools', session: 1, action: 'sleep', value: 2, sleep })
        .success
    ).toBe(false)
})
