import { it, expect, vi, afterEach } from 'vitest'
import { SleepClock, wallTime, timerLabel } from '../../src/core/sleepClock'
import { effectProfile, effectProfiles, tunePatch } from '../../src/shared/effectProfiles'
import { update } from '../../src/main/preferences/preferences'
import { defaults } from '../../src/shared/model'
import { commandSchema } from '../../src/main/commands'

it('accepts legacy effect saves and bounds optional Tune keywords', () => {
  const command = { type: 'effectProfile', mode: 'tune', payload: '{}' }
  expect(commandSchema.safeParse(command).success).toBe(true)
  for (const keywords of ['', '夜'.repeat(192)])
    expect(commandSchema.safeParse({ ...command, keywords }).success).toBe(true)
  for (const keywords of [true, ['night'], 'a'.repeat(193)])
    expect(commandSchema.safeParse({ ...command, keywords }).success).toBe(false)
})

afterEach(() => vi.useRealTimers())
it('stops at the deadline, and cancellation and changes take effect immediately', () => {
  vi.useFakeTimers()
  const notify = vi.fn()
  const clock = new SleepClock(notify, () => true)
  clock.schedule(1)
  vi.advanceTimersByTime(30000)
  expect(timerLabel(clock.plan, false)).toBe('00:30')
  clock.schedule(5)
  vi.advanceTimersByTime(30000)
  expect(notify).not.toHaveBeenCalled()
  clock.schedule(0)
  vi.advanceTimersByTime(500000)
  expect(notify).not.toHaveBeenCalled()
  clock.schedule(1)
  vi.advanceTimersByTime(60000)
  expect(notify).toHaveBeenCalledWith(true)
  expect(clock.plan).toEqual({})
  expect(vi.getTimerCount()).toBe(0)
})
it('counts natural boundaries, defers a deadline only when playing, and rejects out of range values', () => {
  vi.useFakeTimers()
  const notify = vi.fn()
  let playing = true
  const clock = new SleepClock(notify, () => playing)
  clock.schedule(3, 'tracks')
  expect(clock.boundary()).toBe(false)
  clock.schedule(1441)
  expect(clock.boundary()).toBe(false)
  expect(clock.boundary()).toBe(true)
  expect(clock.boundary()).toBe(false)
  clock.schedule(1, 'finish')
  vi.advanceTimersByTime(60000)
  expect(notify).toHaveBeenCalledWith(false)
  expect(clock.plan.remainingTracks).toBe(1)
  expect(clock.boundary()).toBe(true)
  playing = false
  clock.schedule(Date.now() + 2000, 'at-end')
  vi.advanceTimersByTime(2000)
  expect(notify).toHaveBeenLastCalledWith(true)
  expect(clock.plan).toEqual({})
})
it('uses the next local occurrence across midnight', () => {
  const now = new Date(2026, 11, 31, 23, 56)
  expect(wallTime('00:10', now)).toBe(+new Date(2027, 0, 1, 0, 10))
  expect(wallTime('23:57', now)).toBe(+new Date(2026, 11, 31, 23, 57))
  expect(wallTime('24:00', now)).toBeUndefined()
})
it('restores independent effect settings and only accepts registered effects and safe payloads', () => {
  const profile = { opacity: 0.65, scale: 1.1, tuning: { cameraIntensity: 1.3, postProcessEnabled: true } }
  const prefs = structuredClone(defaults)
  update(prefs, { foliaProfiles: { sonnet: profile, normal: profile, invalid: profile } })
  expect(prefs.foliaProfiles).toEqual({ sonnet: profile })
  expect(effectProfiles({ tune: { params: { apiKey: 'not accepted' } } })).toEqual({})
  expect(effectProfile('classic', { opacity: 5, scale: 0 })).toEqual({})
  expect(effectProfile('classic', JSON.parse('{"tuning":{"__proto__":{}}}'))).toBeUndefined()
  expect(tunePatch({ tuning: { scene: 'snow', character: 'invalid' } })).toEqual({ tuneScene: 'snow' })
})

it('honors a passed deadline on wake before the pending timeout runs', () => {
  vi.useFakeTimers()
  const clock = new SleepClock(vi.fn(), () => true)
  clock.schedule(1, 'finish')
  vi.setSystemTime(Date.now() + 62000)
  expect(clock.boundary()).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
