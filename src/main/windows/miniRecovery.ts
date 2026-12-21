import { powerMonitor, screen, type BrowserWindow } from 'electron'
import { miniDisplayReady } from '../../core/mini'

// A single dock/undock can emit several changes, with an empty desktop or
// stale DPI in between. Keep native moves out of the saved layout until the
// shell has also finished restoring its own window positions.
export function watchMiniDisplays(w: BrowserWindow, hold: () => void, recover: (final: boolean) => void) {
  let locked = false, suspended = false
  let timer: NodeJS.Timeout | undefined
  const paused = () => locked || suspended
  function cancel() {
    clearTimeout(timer)
    timer = undefined
  }
  function restore(final: boolean) {
    timer = undefined
    if (paused() || w.isDestroyed() || w.isMinimized()) return
    if (!screen.getAllDisplays().some(miniDisplayReady)) {
      timer = setTimeout(restore, 650, final)
      return
    }
    if (!final) timer = setTimeout(restore, 900, true)
    recover(final)
  }
  function changed() {
    cancel()
    hold()
    if (!paused()) timer = setTimeout(restore, 160, false)
  }
  function lock() { locked = true; changed() }
  function unlock() { locked = false; changed() }
  function sleep() { suspended = true; changed() }
  function wake() { suspended = false; changed() }
  screen.on('display-added', changed)
  screen.on('display-removed', changed)
  screen.on('display-metrics-changed', changed)
  powerMonitor.on('suspend', sleep)
  powerMonitor.on('resume', wake)
  powerMonitor.on('lock-screen', lock)
  powerMonitor.on('unlock-screen', unlock)
  w.once('closed', () => {
    cancel()
    screen.off('display-added', changed)
    screen.off('display-removed', changed)
    screen.off('display-metrics-changed', changed)
    powerMonitor.off('suspend', sleep)
    powerMonitor.off('resume', wake)
    powerMonitor.off('lock-screen', lock)
    powerMonitor.off('unlock-screen', unlock)
  })
  return { paused, busy: () => paused() || !!timer, cancel, changed }
}
