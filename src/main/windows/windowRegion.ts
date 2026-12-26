import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'

export function windowHandle(win: BrowserWindow) {
  const handle = win.getNativeWindowHandle()
  return handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()
}

// Electron rounds transparent bounds outwards when converting back to DIP.
// Restoring those bounds repeatedly can add a pixel on every maximize or F11.
// Keep the exact frame only while the target display and its DPI still match.
export function captureFrame(win: BrowserWindow) {
  try {
    const user = (createRequire(import.meta.url)('koffi') as typeof import('koffi')).load('user32.dll')
    const get = user.func('int __stdcall GetWindowRect(uintptr_t, void *)')
    const monitor = user.func('uintptr_t __stdcall MonitorFromWindow(uintptr_t, uint32)')
    const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
    const move = user.func('int __stdcall SetWindowPos(uintptr_t, uintptr_t, int, int, int, int, uint32)')
    const hwnd = windowHandle(win)
    const saved = Buffer.alloc(16)
    const display = monitor(hwnd, 0)
    const resolution = dpi(hwnd)
    if (!display || !resolution || !get(hwnd, saved)) return
    const x = saved.readInt32LE(0),
      y = saved.readInt32LE(4)
    const width = saved.readInt32LE(8) - x,
      height = saved.readInt32LE(12) - y
    return () => {
      if (win.isDestroyed() || monitor(hwnd, 0) !== display || dpi(hwnd) !== resolution) return false
      const current = Buffer.alloc(16)
      if (get(hwnd, current) && saved.equals(current)) return true
      // SWP_NOACTIVATE | SWP_NOZORDER
      return !!move(hwnd, 0, x, y, width, height, 0x14)
    }
  } catch {
    return undefined
  }
}

// An opaque frameless window still has invisible resize margins. Its region
// uses window-relative physical pixels, not the origin of the Chromium view.
export function clientCorners(
  win: BrowserWindow,
  mode: 'main' | 'transparentMain' | 'mini' | 'transparentMini'
) {
  if (process.platform !== 'win32' || !win.getNativeWindowHandle) return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const user = ffi.load('user32.dll')
    const gdi = ffi.load('gdi32.dll')
    const windowRect = user.func('int __stdcall GetWindowRect(uintptr_t, void *)')
    const clientRect = user.func('int __stdcall GetClientRect(uintptr_t, void *)')
    const toScreen = user.func('int __stdcall ClientToScreen(uintptr_t, void *)')
    const regionBox = user.func('int __stdcall GetWindowRgnBox(uintptr_t, void *)')
    const main = mode === 'main' || mode === 'transparentMain'
    const fringe = mode === 'transparentMini' ? 1 : mode === 'transparentMain' ? 0.5 : 0
    const apply = user.func('int __stdcall SetWindowRgn(uintptr_t, uintptr_t, int)')
    const set = gdi.func('int __stdcall SetRectRgn(uintptr_t, int, int, int, int)')
    const rect = gdi.func('uintptr_t __stdcall CreateRectRgn(int, int, int, int)')
    const combine = gdi.func('int __stdcall CombineRgn(uintptr_t, uintptr_t, uintptr_t, int)')
    const release = gdi.func('int __stdcall DeleteObject(uintptr_t)')
    const hwnd = windowHandle(win)
    const frame = Buffer.alloc(16),
      client = Buffer.alloc(16),
      point = Buffer.alloc(8)
    let last = ''
    return (radius: number, force: boolean, reveal?: number) => {
      if (!radius) {
        if (last && apply(hwnd, 0, 1)) last = ''
        return
      }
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
      const outerHeight = frame.readInt32LE(12) - frame.readInt32LE(4)
      const key = [x, y, width, height, outerWidth, outerHeight, curve].join(',')
      // Chrome or the shell can remove a region without changing the
      // client geometry on restore. Do not trust a stale geometry key.
      if (!force && key === last && (!main || regionBox(hwnd, frame) === 3)) return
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
      const ok = miniShape(width, height, curve, fringe).every((b) =>
        add(x + b.x, y + b.y, x + b.x + b.width, y + b.y + b.height)
      )
      // HTLEFT and HTRIGHT live just outside the client on opaque windows.
      // The main window also resizes vertically. Extend the straight edges
      // through the invisible frame, keeping all four cutouts outside hit testing.
      const grips =
        (outerWidth <= width || add(0, y + curve, outerWidth, y + height - curve)) &&
        (!main || outerHeight <= height || add(x + curve, 0, x + width - curve, outerHeight))
      release(band)
      if (!ok || !grips) {
        release(region)
        return
      }
      // On success Windows takes ownership, including disposal at next resize.
      if (apply(hwnd, region, 1)) last = key
      else release(region)
    }
  } catch {
    // Keep the OS frame if native regions are unavailable.
  }
}
