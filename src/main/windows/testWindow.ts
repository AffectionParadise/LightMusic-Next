import type { BrowserWindow } from 'electron'

// 独立资料也用于正常的 F5 调试，不能单靠资料目录隐藏窗口。实机焦点等测试显式选择前台。
export function useBackgroundWindow(env: NodeJS.ProcessEnv, args: readonly string[]) {
  if (env.LIGHTMUSIC_TEST_WINDOWS === 'visible') return false
  if (env.LIGHTMUSIC_TEST_WINDOWS === 'hidden') return true
  return !!env.LIGHTMUSIC_PROFILE && (args.includes('--mute-audio') || args.includes('--disable-audio-output'))
}

export const backgroundTest = useBackgroundWindow(process.env, process.argv)

export const testWindowOptions = backgroundTest
  ? { show: false, opacity: 0, focusable: false, skipTaskbar: true, alwaysOnTop: false, hasShadow: false }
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
