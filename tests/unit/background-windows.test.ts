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

it('本地设置 CI 不应把 Windows 图形测试切到前台，保留显式选择和其他平台的合成条件', async () => {
  const helper = '../helpers/background-window.mjs'
  const { graphicsTestWindows } = await import(helper)
  expect(graphicsTestWindows('win32', { CI: 'true' })).toBe('hidden')
  expect(graphicsTestWindows('win32', { LIGHTMUSIC_TEST_WINDOWS: 'visible' })).toBe('visible')
  expect(graphicsTestWindows('darwin', {})).toBe('visible')
  expect(graphicsTestWindows('linux', { CI: '1' })).toBe('visible')
  expect(graphicsTestWindows('linux', {})).toBe('hidden')
  expect(graphicsTestWindows('linux', { CI: '1', LIGHTMUSIC_TEST_WINDOWS: 'hidden' })).toBe('hidden')
})

it.each(['hidden', 'visible'])('窗口多次被请求聚焦时遵循 %s 策略', async (mode) => {
  vi.stubEnv('LIGHTMUSIC_TEST_WINDOWS', mode)
  vi.resetModules()
  const { present, testWindowOptions } = await import('../../src/main/windows/testWindow')
  let shown = false
  const win = {
    setIgnoreMouseEvents: vi.fn(), show: vi.fn(), focus: vi.fn(),
    getParentWindow: () => null, isVisible: () => shown,
    showInactive: vi.fn(() => { shown = true })
  }
  for (const action of ['normal', 'inactive', 'focus', 'focus'] as const)
    present(win as unknown as BrowserWindow, action)
  if (mode === 'hidden') {
    expect(testWindowOptions).toMatchObject({ opacity: 0, focusable: false, skipTaskbar: true, alwaysOnTop: false })
    expect(win.setIgnoreMouseEvents.mock.calls).toEqual([[true], [true], [true], [true]])
    expect(win.focus).not.toHaveBeenCalled()
    expect(win.show).not.toHaveBeenCalled()
    expect(win.showInactive).toHaveBeenCalledTimes(process.platform === 'linux' ? 0 : 1)
  } else {
    expect(testWindowOptions).toEqual({})
    expect(win.show).toHaveBeenCalledTimes(3)
    expect(win.showInactive).toHaveBeenCalledOnce()
    expect(win.focus).toHaveBeenCalledTimes(2)
    expect(win.setIgnoreMouseEvents).not.toHaveBeenCalled()
  }
})

it('后台网站窗口只让页面继续运行，反复打开都不显示原生窗口', async () => {
  vi.stubEnv('LIGHTMUSIC_TEST_WINDOWS', 'hidden')
  vi.resetModules()
  const { present } = await import('../../src/main/windows/testWindow')
  const win = {
    getParentWindow: () => ({}), setIgnoreMouseEvents: vi.fn(),
    webContents: { setBackgroundThrottling: vi.fn() },
    show: vi.fn(), showInactive: vi.fn(), focus: vi.fn()
  }
  for (const mode of ['normal', 'focus', 'inactive'] as const)
    present(win as unknown as BrowserWindow, mode)
  expect(win.webContents.setBackgroundThrottling).toHaveBeenCalledWith(false)
  expect(win.show).not.toHaveBeenCalled()
  expect(win.showInactive).not.toHaveBeenCalled()
  expect(win.focus).not.toHaveBeenCalled()
})
