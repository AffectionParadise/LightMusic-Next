import { createRequire } from 'node:module'
import { app, screen, type BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'
import { clientCorners, windowHandle } from './windowRegion'
import { monitorGrips } from './monitorGrips'

// Electron opts regular Windows 11 frames into DWM rounding. This attribute
// expresses a preference, not proof of the compositor's final pixels.
function frameMetrics(win: BrowserWindow) {
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const dwm = ffi.load('dwmapi.dll')
    const get = dwm.func('int32 __stdcall DwmGetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const set = dwm.func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const user = ffi.load('user32.dll')
    const metrics = user.func('int __stdcall GetSystemMetrics(int)')
    const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
    const hwnd = windowHandle(win)
    const value = Buffer.alloc(4)
    const modern = Number(process.getSystemVersion().split('.')[2]) >= 22000
    let hidden = false
    return {
      scale: () => dpi(hwnd) / 96,
      rounded: () =>
        modern &&
        !metrics(0x1000) && // SM_REMOTESESSION
        get(hwnd, 33, value, 4) === 0 && // DWMWA_WINDOW_CORNER_PREFERENCE
        [2, 3].includes(value.readInt32LE()), // DWMWCP_ROUND / DWMWCP_ROUNDSMALL
      border(hide: boolean) {
        if (!modern || hidden === hide) return
        // A second DWM outline can leave a pale line around an application region.
        value.writeUInt32LE(hide ? 0xfffffffe : 0xffffffff) // NONE / DEFAULT
        if (set(hwnd, 34, value, 4) === 0) hidden = hide
      }
    }
  } catch {
    return undefined
  }
}

export function mainCorners(
  win: BrowserWindow,
  transparent: boolean,
  fillsScreen: () => boolean,
  compatibility: () => boolean
) {
  if (process.platform !== 'win32') return
  const metrics = frameMetrics(win)
  const clip = clientCorners(win, transparent ? 'transparentMain' : 'main')
  const forcedScale = Number(app.commandLine.getSwitchValue('force-device-scale-factor'))
  let grips: ReturnType<typeof monitorGrips> | null | undefined
  let painted: number | undefined
  let ready = false
  let pending: NodeJS.Immediate | undefined
  let fallback = ''
  const sync = () => {
    if (win.isDestroyed() || win.isMinimized()) return
    // Only the normal window has an exposed perimeter. Never cut holes in
    // a maximized, full-screen or tiled desktop, even in compatibility mode.
    const square = fillsScreen() || win.isSnapped()
    const dpi = forcedScale || metrics?.scale()
    const logical = screen.getDisplayMatching(win.getBounds()).scaleFactor
    const mismatch = !square && !forcedScale && dpi && Math.abs(dpi - logical) > 0.01
    if (mismatch && grips === undefined) {
      try {
        grips = monitorGrips(win)
      } catch {
        grips = null
      }
    }
    grips?.(mismatch ? dpi : 0)
    const system = !transparent && !compatibility() && metrics?.rounded()
    const radius = square || system ? 0 : 8
    metrics?.border(!system && !square)
    if (transparent && ready && !win.webContents.isDestroyed()) {
      const css = radius / win.webContents.getZoomFactor()
      if (painted !== css) {
        painted = css
        win.webContents.send('main-corner-radius', css)
      }
    }
    if (clip) {
      // A window straddling two displays can match a different logical
      // rectangle before Windows actually sends WM_DPICHANGED.
      const scale = dpi || logical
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
  if (transparent) {
    win.webContents.on('dom-ready', () => {
      ready = true
      painted = undefined
      sync()
    })
  }
  win.on('move', queue)
  win.on('moved', queue)
  win.on('resized', queue)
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
