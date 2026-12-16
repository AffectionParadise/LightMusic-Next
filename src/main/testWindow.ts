import type { BrowserWindow } from 'electron'

// The Playwright suites launch muted players with isolated profiles. Keep
// Chromium painting (screenshots, timers, audio meters and visibility IPC)
// without taking focus, intercepting input or drawing on the user's desktop.
export const backgroundTest =
  process.env.LIGHTMUSIC_TEST_WINDOWS === 'hidden' ||
  (process.env.LIGHTMUSIC_TEST_WINDOWS !== 'visible' &&
    !!process.env.LIGHTMUSIC_PROFILE &&
    process.argv.includes('--mute-audio'))

export const testWindowOptions = backgroundTest
  ? { opacity: 0, focusable: false, skipTaskbar: true, alwaysOnTop: false, hasShadow: false }
  : {}

export function present(win: BrowserWindow, mode: 'normal' | 'focus' | 'inactive') {
  if (backgroundTest) {
    win.setIgnoreMouseEvents(true)
    if (process.platform !== 'linux') win.showInactive()
    return
  }
  if (mode === 'inactive') win.showInactive()
  else {
    win.show()
    if (mode === 'focus') win.focus()
  }
}
