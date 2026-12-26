import { createRequire } from 'node:module'
import { app, nativeTheme, screen, type BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'
import { clientCorners, windowHandle } from './windowRegion'
import { monitorGrips } from './monitorGrips'

// Windows 10 paints the classic resize margins inside a custom window
// region. Start with only the client surface, then opt into native sizing.
export function needsClientFrame() {
  return process.platform === 'win32' && Number(process.getSystemVersion?.().split('.')[2]) < 22000
}

// Electron opts regular Windows 11 frames into DWM rounding. This attribute
// expresses a preference, not proof of the compositor's final pixels.
function frameMetrics(win: BrowserWindow, transparent: boolean) {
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
    const modern = !needsClientFrame()
    const style = user.func('uint32 __stdcall GetWindowLongW(uintptr_t, int)')
    const setStyle = user.func('uint32 __stdcall SetWindowLongW(uintptr_t, int, uint32)')
    const updateFrame = user.func(
      'int __stdcall SetWindowPos(uintptr_t, uintptr_t, int, int, int, int, uint32)'
    )
    let hidden = false
    return {
      scale: () => dpi(hwnd) / 96,
      rounded: () =>
        modern &&
        !metrics(0x1000) && // SM_REMOTESESSION
        get(hwnd, 33, value, 4) === 0 && // DWMWA_WINDOW_CORNER_PREFERENCE
        [2, 3].includes(value.readInt32LE()), // DWMWCP_ROUND / DWMWCP_ROUNDSMALL
      refresh(full: boolean) {
        // Client-only frames can lack WS_THICKFRAME. Windows then allows
        // dragging them off screen but never offers the shell's snap preview.
        if ((!modern || (transparent && win.isResizable())) && !full) {
          const bits = style(hwnd, -16)
          if (bits && !(bits & 0x40000) && setStyle(hwnd, -16, bits | 0x40000)) {
            updateFrame(hwnd, 0, 0, 0, 0, 0, 0x37) // FRAMECHANGED without moving, sizing or activating
          }
        }
        // A layered window can briefly expose a white strip as it grows.
        // Opaque windows still need DWM to compose the area opposite the
        // dragged edge until Chromium submits the next frame.
        if (transparent) {
          value.writeUInt32LE(1) // DWMNCRP_DISABLED
          set(hwnd, 2, value, 4) // DWMWA_NCRENDERING_POLICY
        }
        if (!modern) return
        // Showing a frameless window can reset a previously hidden DWM line.
        const hide = !nativeTheme.shouldUseHighContrastColors
        if (!hide && !hidden) return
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
  const metrics = frameMetrics(win, transparent)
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
  // Start coalescing as soon as a sizing gesture is reported. Never call
  // SetWindowRgn synchronously inside the WM_SIZE / maximize dispatch.
  win.on('will-resize', queue)
  win.on('resize', queue)
  win.on('restore', queue)
  win.on('maximize', queue)
  win.on('enter-full-screen', queue)
  const refresh = () => {
    if (win.isDestroyed()) return
    metrics?.refresh(fillsScreen())
    queue()
  }
  win.on('show', refresh)
  win.on('focus', refresh)
  win.on('blur', refresh)
  win.on('leave-full-screen', refresh)
  win.on('unmaximize', refresh)
  nativeTheme.on('updated', refresh)
  win.once('closed', () => nativeTheme.removeListener('updated', refresh))
  win.once('closed', () => clearImmediate(pending))
  sync()
  return sync
}
