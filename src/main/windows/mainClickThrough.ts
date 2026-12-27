import type { BrowserWindow, Point } from 'electron'
import { overUnlockStrip } from '../../shared/desktop'

// This is a property of one visible window. Never persist it or carry it into a new renderer.
export function mainClickThrough(
  cursor: () => Point,
  supported: () => boolean,
  changed: (enabled: boolean) => void
) {
  let release: (() => void) | undefined
  function stop() {
    release?.()
  }
  function start(win: BrowserWindow) {
    if (release) return true
    const valid = () => supported() && !win.isDestroyed() && win.isVisible() && !win.isMinimized() &&
      !win.webContents.isDestroyed() && !win.webContents.isLoadingMainFrame()
    if (!valid()) return false
    const page = win.webContents
    let ignored = false
    function poll() {
      try {
        if (!valid()) return stop()
        const zoom = page.getZoomFactor()
        if (!Number.isFinite(zoom) || zoom <= 0) return stop()
        const next = !overUnlockStrip(win.getContentBounds(), cursor(), zoom)
        if (next !== ignored) {
          win.setIgnoreMouseEvents(next)
          ignored = next
        }
      } catch {
        stop()
      }
    }
    // A window ignoring mouse input cannot rely on DOM pointerleave to rearm itself.
    const timer = setInterval(poll, 32)
    win.on('hide', stop)
    win.on('minimize', stop)
    win.on('closed', stop)
    win.on('unresponsive', stop)
    const navigate = (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
      if (details.isMainFrame && !details.isSameDocument) stop()
    }
    page.on('did-start-navigation', navigate)
    page.on('render-process-gone', stop)
    release = () => {
      release = undefined
      clearInterval(timer)
      win.removeListener('hide', stop)
      win.removeListener('minimize', stop)
      win.removeListener('closed', stop)
      win.removeListener('unresponsive', stop)
      page.removeListener('did-start-navigation', navigate)
      page.removeListener('render-process-gone', stop)
      try {
        if (!win.isDestroyed()) win.setIgnoreMouseEvents(false)
      } finally {
        changed(false)
      }
    }
    poll()
    if (!release) return false
    changed(true)
    return true
  }
  return { start, stop }
}
