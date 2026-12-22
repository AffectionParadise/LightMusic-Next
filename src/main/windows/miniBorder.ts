import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'

// Windows 11 can add a contrast outline even to frameless, resizable HWNDs.
// Disable only that outline. Keep the native resize handles and hit testing.
export function miniBorder(win: BrowserWindow) {
  if (process.platform !== 'win32') return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const set = ffi
      .load('dwmapi.dll')
      .func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const handle = win.getNativeWindowHandle()
    const hwnd = handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()
    const none = Buffer.alloc(4)
    none.writeUInt32LE(0xfffffffe) // DWMWA_COLOR_NONE
    const apply = () => {
      if (!win.isDestroyed()) set(hwnd, 34, none, none.length)
    }
    apply()
    win.on('show', apply)
    win.on('focus', apply)
  } catch {
    /* Older Windows versions keep their normal non-client area. */
  }
}
