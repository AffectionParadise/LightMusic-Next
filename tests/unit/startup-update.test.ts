import { afterEach, expect, it, vi } from 'vitest'
import { scheduleStartupCheck } from '../../src/main/updater'
import { defaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'

vi.mock('electron', () => ({ app: {} }))
afterEach(() => vi.useRealTimers())

it('checks once at startup, observing late opt-out, reminder and profile restrictions', () => {
  vi.useFakeTimers()
  const check = vi.fn()
  const prefs = { ...defaults }
  const start = (packaged = true, profile = '') =>
    scheduleStartupCheck(packaged, profile, () => prefs, check)
  update(prefs, { autoCheckUpdates: false })
  expect(start()).toBeUndefined()
  update(prefs, { autoCheckUpdates: true })
  expect(start(false)).toBeUndefined()
  expect(start(true, 'isolated')).toBeUndefined()
  start()
  vi.advanceTimersByTime(11999)
  expect(check).not.toHaveBeenCalled()
  update(prefs, { autoCheckUpdates: false })
  vi.advanceTimersByTime(1)
  expect(check).not.toHaveBeenCalled()
  update(prefs, { autoCheckUpdates: true })
  start()
  vi.advanceTimersByTime(11999)
  expect(check).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(check).toHaveBeenCalledTimes(1)
  prefs.updateReminder = 'stable:1.0.0:' + Date.now()
  start()
  vi.advanceTimersByTime(24000)
  expect(check).toHaveBeenCalledTimes(1)
})
