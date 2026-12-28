import type { BrowserWindow } from 'electron'

// Playwright 用独立资料启动静音播放器。保持 Chromium 绘制，支持截图、定时器、音量计和可见性 IPC，
// 同时不抢焦点、不拦截输入、不在用户桌面绘制。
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
