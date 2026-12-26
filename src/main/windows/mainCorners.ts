import { createRequire } from 'node:module'
import { screen, type BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'
import { clientCorners, windowHandle } from './windowRegion'

// Electron opts regular Windows 11 frames into DWM rounding. This attribute
// expresses a preference, not proof of the compositor's final pixels.
function systemCorners(win: BrowserWindow) {
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const get = ffi
      .load('dwmapi.dll')
      .func('int32 __stdcall DwmGetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const metrics = ffi.load('user32.dll').func('int __stdcall GetSystemMetrics(int)')
    const hwnd = windowHandle(win)
    const value = Buffer.alloc(4)
    return () =>
      !metrics(0x1000) && // SM_REMOTESESSION
      get(hwnd, 33, value, 4) === 0 && // DWMWA_WINDOW_CORNER_PREFERENCE, Windows 11+
      [2, 3].includes(value.readInt32LE()) // DWMWCP_ROUND / DWMWCP_ROUNDSMALL
  } catch {
    return () => false
  }
}

export function mainCorners(
  win: BrowserWindow,
  transparent: boolean,
  fillsScreen: () => boolean,
  compatibility: () => boolean
) {
  if (process.platform !== 'win32') return
  const native = transparent ? () => false : systemCorners(win)
  const clip = clientCorners(win, 'main')
  let pending: NodeJS.Immediate | undefined
  let fallback = ''
  const sync = () => {
    if (win.isDestroyed() || win.isMinimized()) return
    // Only the normal window has an exposed perimeter. Never cut holes in
    // a maximized, full-screen or tiled desktop, even in compatibility mode.
    const square = fillsScreen() || win.isSnapped()
    const radius = square || (!compatibility() && native()) ? 0 : 8
    if (clip) {
      const scale = radius ? screen.getDisplayMatching(win.getBounds()).scaleFactor : 1
      clip(radius * scale, false)
    } else {
      // Electron's shape API accepts DIP rectangles if Win32 FFI is missing.
      const [width, height] = win.getContentSize()
      const key = radius ? width + ',' + height : ''
      if (fallback === key || !width || !height) return
      fallback = key
      win.setShape(radius ? miniShape(width, height, radius) : [])
    }
  }
  // SetWindowRgn generates synchronous window position notifications.
  // Coalesce them after the current native sizing message.
  const queue = () => {
    pending ??= setImmediate(() => {
      pending = undefined
      sync()
    })
  }
  win.on('move', queue)
  win.on('resize', queue)
  win.on('restore', queue)
  win.on('maximize', queue)
  win.on('unmaximize', queue)
  win.on('enter-full-screen', queue)
  win.on('leave-full-screen', queue)
  win.on('show', queue)
  win.once('closed', () => clearImmediate(pending))
  sync()
  return sync
}
