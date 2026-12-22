import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'

function windowHandle(win: BrowserWindow) {
  const handle = win.getNativeWindowHandle()
  return handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()
}

// Windows 11 can add a contrast outline even to frameless, resizable HWNDs.
// Disable only that outline. Keep the native resize handles and hit testing.
export function miniBorder(win: BrowserWindow) {
  if (process.platform !== 'win32') return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const set = ffi
      .load('dwmapi.dll')
      .func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const hwnd = windowHandle(win)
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

// An opaque frameless window still has invisible resize margins. Its region
// uses window-relative physical pixels, not the origin of the Chromium view.
export function miniClientCorners(win: BrowserWindow) {
  if (process.platform !== 'win32') return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const user = ffi.load('user32.dll')
    const gdi = ffi.load('gdi32.dll')
    const windowRect = user.func('int __stdcall GetWindowRect(uintptr_t, void *)')
    const clientRect = user.func('int __stdcall GetClientRect(uintptr_t, void *)')
    const toScreen = user.func('int __stdcall ClientToScreen(uintptr_t, void *)')
    const apply = user.func('int __stdcall SetWindowRgn(uintptr_t, uintptr_t, int)')
    const round = gdi.func('uintptr_t __stdcall CreateRoundRectRgn(int, int, int, int, int, int)')
    const rect = gdi.func('uintptr_t __stdcall CreateRectRgn(int, int, int, int)')
    const combine = gdi.func('int __stdcall CombineRgn(uintptr_t, uintptr_t, uintptr_t, int)')
    const release = gdi.func('int __stdcall DeleteObject(uintptr_t)')
    const hwnd = windowHandle(win)
    return (radius: number) => {
      const frame = Buffer.alloc(16), client = Buffer.alloc(16), point = Buffer.alloc(8)
      if (!windowRect(hwnd, frame) || !clientRect(hwnd, client) || !toScreen(hwnd, point)) return
      const x = point.readInt32LE(0) - frame.readInt32LE(0)
      const y = point.readInt32LE(4) - frame.readInt32LE(4)
      const width = client.readInt32LE(8), height = client.readInt32LE(12)
      if (width <= 0 || height <= 0) return
      const diameter = Math.min(width, height, Math.round(radius * 2))
      const region = round(x, y, x + width + 1, y + height + 1, diameter, diameter)
      if (!region) return
      // HTLEFT and HTRIGHT live just outside the client. Retain those
      // invisible grips along the straight sides, clear of all four corners.
      const inset = Math.ceil(diameter / 2)
      const grips = rect(0, y + inset, frame.readInt32LE(8) - frame.readInt32LE(0), y + height - inset)
      if (grips) {
        combine(region, region, grips, 2) // RGN_OR
        release(grips)
      }
      // On success Windows takes ownership, including disposal at next resize.
      if (!apply(hwnd, region, 1)) release(region)
    }
  } catch {
    // Keep the OS frame if native regions are unavailable.
  }
}
