import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { windowHandle } from './windowRegion'

// Windows 11 也会给可调尺寸的无边框 HWND 加对比轮廓。仅禁用该轮廓，保留原生拖动手柄和命中检测。
export function miniBorder(win: BrowserWindow) {
  if (process.platform !== 'win32') return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const set = ffi
      .load('dwmapi.dll')
      .func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const hwnd = windowHandle(win)
    const none = Buffer.alloc(4)
    none.writeUInt32LE(0xfffffffe) // 不显示轮廓颜色（DWMWA_COLOR_NONE）。
    const apply = () => {
      if (!win.isDestroyed()) set(hwnd, 34, none, none.length)
    }
    apply()
    win.on('show', apply)
    win.on('focus', apply)
  } catch {
    /* 旧版 Windows 保留常规非客户区。 */
  }
}
