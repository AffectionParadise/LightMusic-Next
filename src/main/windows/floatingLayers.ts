import type { BrowserWindow } from 'electron'
import { restoreTaskbarLayer, watchIslandForeground } from './islandTaskbar'
import { backgroundTest } from './testWindow'
import { desktopPaused } from './windowRecovery'

// All pinned players share a foreground observer. A fullscreen transition
// can resize the same foreground HWND without firing a foreground event.
const windows = new Map<BrowserWindow, () => boolean>()
let unwatch: (() => void) | undefined
let interval: NodeJS.Timeout | undefined
let pending: NodeJS.Immediate | undefined

function sync() {
  if (desktopPaused()) return
  for (const [win, pinned] of windows) {
    if (!win.isDestroyed() && win.isVisible() && !win.isMinimized() && pinned())
      restoreTaskbarLayer(win, false)
  }
}

function schedule() {
  pending ??= setImmediate(() => {
    pending = undefined
    sync()
  })
}

// Settings broadcasts and the two wake passes must use the same policy.
// Calling setAlwaysOnTop(true) before yielding would flash over a video.
export function setFloatingPin(win: BrowserWindow | undefined, enabled: boolean) {
  if (!win || backgroundTest || win.isDestroyed() || desktopPaused()) return
  if (enabled && process.platform === 'win32' && win.isVisible() && !win.isMinimized()) {
    if (restoreTaskbarLayer(win, false) !== undefined) return
  }
  if (enabled !== win.isAlwaysOnTop()) win.setAlwaysOnTop(enabled)
}

export function watchFloatingLayer(win: BrowserWindow, pinned: () => boolean) {
  if (process.platform !== 'win32' || backgroundTest) return
  function show() {
    if (!windows.size) {
      unwatch = watchIslandForeground(schedule)
      interval = setInterval(sync, 250)
    }
    windows.set(win, pinned)
    schedule()
  }
  function hide() {
    if (!windows.delete(win) || windows.size) return
    unwatch?.()
    unwatch = undefined
    clearInterval(interval)
    clearImmediate(pending)
    interval = pending = undefined
  }
  win.on('show', show)
  win.on('restore', show)
  win.on('always-on-top-changed', schedule)
  win.on('hide', hide)
  win.on('minimize', hide)
  win.once('closed', hide)
  if (win.isVisible()) show()
}
