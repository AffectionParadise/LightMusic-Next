import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'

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
export function miniClientCorners(win: BrowserWindow, transparent: boolean) {
  if (process.platform !== 'win32' || !win.getNativeWindowHandle) return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const user = ffi.load('user32.dll')
    const gdi = ffi.load('gdi32.dll')
    const windowRect = user.func('int __stdcall GetWindowRect(uintptr_t, void *)')
    const clientRect = user.func('int __stdcall GetClientRect(uintptr_t, void *)')
    const toScreen = user.func('int __stdcall ClientToScreen(uintptr_t, void *)')
    const apply = user.func('int __stdcall SetWindowRgn(uintptr_t, uintptr_t, int)')
    const set = gdi.func('int __stdcall SetRectRgn(uintptr_t, int, int, int, int)')
    const rect = gdi.func('uintptr_t __stdcall CreateRectRgn(int, int, int, int)')
    const combine = gdi.func('int __stdcall CombineRgn(uintptr_t, uintptr_t, uintptr_t, int)')
    const release = gdi.func('int __stdcall DeleteObject(uintptr_t)')
    const hwnd = windowHandle(win)
    const frame = Buffer.alloc(16), client = Buffer.alloc(16), point = Buffer.alloc(8)
    let last = ''
    return (radius: number, force: boolean, reveal?: number) => {
      point.fill(0) // ClientToScreen overwrites the supplied client origin.
      if (!windowRect(hwnd, frame) || !clientRect(hwnd, client) || !toScreen(hwnd, point)) return
      const x = point.readInt32LE(0) - frame.readInt32LE(0)
      const y = point.readInt32LE(4) - frame.readInt32LE(4)
      const width = client.readInt32LE(8)
      const height = Math.min(client.readInt32LE(12), reveal ?? Infinity)
      if (width <= 0 || height <= 0) return
      const curve = Math.min(Math.floor(Math.min(width, height) / 2), Math.round(radius))
      // Even an unchanged DIP rectangle can acquire a different pixel width
      // or a new resize margin on another display. Cache only native geometry.
      const outerWidth = frame.readInt32LE(8) - frame.readInt32LE(0)
      const key = [x, y, width, height, outerWidth, curve].join(',')
      if (!force && key === last) return
      // Leave Chromium's antialiased fringe intact on transparent windows.
      // The region excludes the invisible HTTOPLEFT/HTTOPRIGHT hotspots.
      const region = rect(0, 0, 0, 0)
      if (!region) return
      const band = rect(0, 0, 0, 0)
      if (!band) {
        release(region)
        return
      }
      const add = (left: number, top: number, right: number, bottom: number) =>
        set(band, left, top, right, bottom) && combine(region, region, band, 2) // RGN_OR
      // Rasterize at the actual screen resolution. Rounding a logical
      // scanline and then scaling it makes the stair steps several pixels tall.
      const ok = miniShape(width, height, curve, transparent ? 1 : 0).every((b) =>
        add(x + b.x, y + b.y, x + b.x + b.width, y + b.y + b.height)
      )
      // HTLEFT and HTRIGHT live just outside the client on opaque windows.
      const grips = outerWidth <= width || add(0, y + curve, outerWidth, y + height - curve)
      release(band)
      if (!ok || !grips) {
        release(region)
        return
      }
      // On success Windows takes ownership, including disposal at next resize.
      last = key
      if (!apply(hwnd, region, 1)) {
        last = ''
        release(region)
      }
    }
  } catch {
    // Keep the OS frame if native regions are unavailable.
  }
}
