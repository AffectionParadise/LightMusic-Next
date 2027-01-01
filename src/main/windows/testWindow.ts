import { createRequire } from 'node:module'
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

// WS_EX_NOACTIVATE 不能阻止系统在还原、关闭窗口时主动挑选透明窗口。
// 只在自身测试进程的界面线程拒绝 HCBT_ACTIVATE，保留真实的最大化、最小化和页面输入。
export function preventBackgroundActivation() {
  const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
  const thread = ffi.load('kernel32.dll').func('uint32 __stdcall GetCurrentThreadId()')()
  if (!thread) throw Error('无法识别测试窗口线程')
  const user = ffi.load('user32.dll')
  const callback = ffi.proto('intptr_t __stdcall BackgroundActivation(int,intptr_t,intptr_t)')
  const install = user.func('intptr_t __stdcall SetWindowsHookExW(int,BackgroundActivation *,intptr_t,uint32)')
  const remove = user.func('int __stdcall UnhookWindowsHookEx(intptr_t)')
  const next = user.func('intptr_t __stdcall CallNextHookEx(intptr_t,int,intptr_t,intptr_t)')
  const whCbt = 5, hcbtActivate = 5
  const guard = ffi.register(
    (code: number, word: number | bigint, param: number | bigint) =>
      code === hcbtActivate ? 1 : next(0, code, word, param),
    ffi.pointer(callback)
  )
  const hook = install(whCbt, guard, 0, thread)
  if (!hook) {
    ffi.unregister(guard)
    throw Error('无法阻止测试窗口激活')
  }
  return () => { if (remove(hook)) ffi.unregister(guard) }
}

export function present(win: BrowserWindow, mode: 'normal' | 'focus' | 'inactive') {
  if (backgroundTest) {
    win.setIgnoreMouseEvents(true)
    // Windows 即使设置了禁止激活，关闭已显示的从属窗口也可能激活同组窗口。
    // 后台网站只需要页面时钟和 IPC，始终不向桌面显示。
    if (win.getParentWindow()) win.webContents.setBackgroundThrottling(false)
    else if (process.platform !== 'linux' && !win.isVisible()) win.showInactive()
    return
  }
  if (mode === 'inactive') win.showInactive()
  else {
    win.show()
    if (mode === 'focus') win.focus()
  }
}
