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

const players = new WeakSet<BrowserWindow>()

function restore(win: BrowserWindow) {
  return players.has(win) ? restoreTaskbarLayer(win, false, true) : restoreTaskbarLayer(win, false)
}

function sync() {
  if (desktopPaused()) return
  for (const [win, pinned] of windows) {
    if (!win.isDestroyed() && win.isVisible() && !win.isMinimized() && pinned())
      restore(win)
  }
}

function onForeground(activation = true) {
  // The native observer already coalesced moves outside the WinEvent hook.
  // A second event-loop turn here can leave lyrics or PiP over the first
  // frame when a game changes its display mode without losing focus.
  if (activation) return schedule()
  clearImmediate(pending)
  pending = undefined
  sync()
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
    if (restore(win) !== undefined) return
  }
  if (enabled !== win.isAlwaysOnTop()) win.setAlwaysOnTop(enabled)
}

export function watchFloatingLayer(win: BrowserWindow, pinned: () => boolean, role?: 'player') {
  if (process.platform !== 'win32' || backgroundTest) return
  if (role === 'player') players.add(win)
  function show() {
    if (!windows.size) {
      unwatch = watchIslandForeground(onForeground)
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
