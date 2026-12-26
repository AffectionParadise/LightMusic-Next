import { powerMonitor, screen, type BrowserWindow, type Display } from 'electron'

type Subscriber = { pause: () => void; resume: () => void }
const listeners = new Set<Subscriber>()
let locked = false
let sleeping = false
export const desktopPaused = () => locked || sleeping

// These are independent OS states. A window created during a lock must
// inherit the existing state, even when suspend and unlock arrive out of order.
function update(lock: boolean, sleep: boolean) {
  const wasPaused = desktopPaused()
  locked = lock
  sleeping = sleep
  if (wasPaused && desktopPaused()) return
  for (const observer of listeners) {
    if (desktopPaused()) observer.pause()
    else observer.resume()
  }
}
const lock = () => update(true, sleeping)
const unlock = () => update(false, sleeping)
const suspend = () => update(locked, true)
const resume = () => update(locked, false)

export function watchDesktopPower(observer: Subscriber) {
  if (!listeners.size) {
    powerMonitor.on('lock-screen', lock)
    powerMonitor.on('unlock-screen', unlock)
    powerMonitor.on('suspend', suspend)
    powerMonitor.on('resume', resume)
  }
  listeners.add(observer)
  return () => {
    if (!listeners.delete(observer) || listeners.size) return
    powerMonitor.off('lock-screen', lock)
    powerMonitor.off('unlock-screen', unlock)
    powerMonitor.off('suspend', suspend)
    powerMonitor.off('resume', resume)
    locked = sleeping = false
  }
}

export const usableDisplay = ({ workArea }: Display) => workArea.width > 0 && workArea.height > 0

// Coalesce changes and repeat once after the OS finishes repositioning
// windows. A deliberate drag cancels the pending correction.
export function watchWindowDisplays(
  win: BrowserWindow,
  hold: () => void,
  recover: (final: boolean) => void,
  ready: (display: Display) => boolean = usableDisplay
) {
  let timer: NodeJS.Timeout | undefined
  let firstPending = false
  function cancel() {
    clearTimeout(timer)
    firstPending = false
    timer = undefined
  }
  function restore(final: boolean) {
    timer = undefined
    firstPending = false
    if (desktopPaused() || win.isDestroyed() || win.isMinimized()) return
    if (!screen.getAllDisplays().some(ready)) {
      timer = setTimeout(restore, 650, final)
      return
    }
    if (!final) timer = setTimeout(restore, 900, true)
    recover(final)
  }
  function pause() {
    cancel()
    hold()
  }
  function changed() {
    // Metrics from the lock screen must not replace the pre-lock snapshot.
    // Do not let a continuous stream of DPI notifications starve the first pass.
    if (desktopPaused() || firstPending) return
    pause()
    firstPending = true
    timer = setTimeout(restore, 160, false)
  }
  const stop = watchDesktopPower({ pause, resume: changed })
  screen.on('display-added', changed)
  screen.on('display-removed', changed)
  screen.on('display-metrics-changed', changed)
  win.once('closed', () => {
    cancel()
    stop()
    screen.off('display-added', changed)
    screen.off('display-removed', changed)
    screen.off('display-metrics-changed', changed)
  })
  return { paused: desktopPaused, busy: () => desktopPaused() || !!timer, cancel, changed }
}
