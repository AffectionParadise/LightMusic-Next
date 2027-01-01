import type { BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { useBackgroundWindow } from '../../src/main/windows/testWindow'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('仅对显式后台或静音的独立资料开启后台，正常调试和人工桌面测试仍可见', () => {
  const profile = { LIGHTMUSIC_PROFILE: 'isolated' }
  expect(useBackgroundWindow(profile, [])).toBe(false)
  expect(useBackgroundWindow(profile, ['--inspect=0'])).toBe(false)
  expect(useBackgroundWindow({ LIGHTMUSIC_TEST_WINDOWS: 'hidden' }, [])).toBe(true)
  for (const flag of ['--mute-audio', '--disable-audio-output']) {
    expect(useBackgroundWindow({}, [flag])).toBe(false)
    expect(useBackgroundWindow(profile, [flag])).toBe(true)
    expect(useBackgroundWindow({ ...profile, LIGHTMUSIC_TEST_WINDOWS: 'visible' }, [flag])).toBe(false)
  }
})

it.each(['hidden', 'visible'])('窗口多次被请求聚焦时遵循 %s 策略', async (mode) => {
  vi.stubEnv('LIGHTMUSIC_TEST_WINDOWS', mode)
  vi.resetModules()
  const { present, testWindowOptions } = await import('../../src/main/windows/testWindow')
  const win = { setIgnoreMouseEvents: vi.fn(), show: vi.fn(), showInactive: vi.fn(), focus: vi.fn() }
  for (const action of ['normal', 'inactive', 'focus', 'focus'] as const)
    present(win as unknown as BrowserWindow, action)
  if (mode === 'hidden') {
    expect(testWindowOptions).toMatchObject({ opacity: 0, focusable: false, skipTaskbar: true, alwaysOnTop: false })
    expect(win.setIgnoreMouseEvents.mock.calls).toEqual([[true], [true], [true], [true]])
    expect(win.focus).not.toHaveBeenCalled()
    expect(win.show).not.toHaveBeenCalled()
    expect(win.showInactive).toHaveBeenCalledTimes(process.platform === 'linux' ? 0 : 4)
  } else {
    expect(testWindowOptions).toEqual({})
    expect(win.show).toHaveBeenCalledTimes(3)
    expect(win.showInactive).toHaveBeenCalledOnce()
    expect(win.focus).toHaveBeenCalledTimes(2)
    expect(win.setIgnoreMouseEvents).not.toHaveBeenCalled()
  }
})
