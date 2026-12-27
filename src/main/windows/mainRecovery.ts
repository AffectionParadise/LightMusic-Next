import { screen, type BrowserWindow, type Rectangle } from 'electron'
import { fitWindow } from '../../core/layout'
import { desktopPaused, usableDisplay, watchWindowDisplays } from './windowRecovery'
import { present } from './testWindow'

type Placement = { box: Rectangle; display: number; area: Rectangle }
type Options = {
  normal: () => boolean
  active: () => boolean
  interrupt: () => void
  save: (box: Rectangle) => void
}

const same = (a: Rectangle, b: Rectangle) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

// The shell can park a window offscreen before announcing suspend.
function onScreen({ box, area }: Placement) {
  return (
    area.width > 0 &&
    area.height > 0 &&
    box.width > 0 &&
    box.height > 0 &&
    box.x < area.x + area.width &&
    box.x + box.width > area.x &&
    box.y < area.y + area.height &&
    box.y + box.height > area.y
  )
}

function target(saved: Placement) {
  const displays = screen.getAllDisplays().filter(usableDisplay)
  if (!displays.length) return
  const primary = screen.getPrimaryDisplay()
  const fallback = usableDisplay(primary) ? primary.workArea : displays[0].workArea
  const area = displays.find((d) => d.id === saved.display)?.workArea
  const { box, area: old } = saved
  if (!area)
    return fitWindow(
      box,
      fallback,
      displays.map((d) => d.workArea),
      690,
      490
    )
  const offset = (position: number, span: number, next: number) =>
    Math.round(Math.max(0, next) * (span > 0 ? Math.max(0, Math.min(1, position / span)) : 0.5))
  return fitWindow(
    {
      ...box,
      x: area.x + offset(box.x - old.x, old.width - box.width, area.width - box.width),
      y: area.y + offset(box.y - old.y, old.height - box.height, area.height - box.height)
    },
    area,
    [area],
    690,
    490
  )
}

export function watchMainWindow(win: BrowserWindow, options: Options) {
  // A dock can report an empty monitor list before the replacement
  // work areas arrive. Do not ask the shell for a match in that gap.
  const canMeasure = () => options.normal() && screen.getAllDisplays().some(usableDisplay)
  function placement(): Placement {
    const box = win.getNormalBounds()
    const display = screen.getDisplayMatching(box)
    return { box, display: display.id, area: display.workArea }
  }
  let preferred = placement()
  let measured = preferred.box
  let pending = false
  let reveal = false
  let applying = false
  function hold() {
    if (win.isDestroyed()) return
    // Programmatic placement doesn't always produce a trailing moved event.
    // setBounds can synchronously emit another metrics event, before
    // measured is updated. A rounded recovery frame is never a new choice.
    if (!applying && !pending && canMeasure()) {
      const next = placement()
      if (!same(measured, next.box) && onScreen(next)) {
        preferred = next
        measured = next.box
      }
    }
    if (desktopPaused()) {
      win.webContents.send('desktop-paused')
      options.interrupt()
      reveal = options.active() && win.isVisible() && !win.isMinimized()
    } else win.webContents.send('desktop-changing')
    pending = true
  }
  function restore(final: boolean) {
    if (win.isDestroyed() || win.isMinimized() || desktopPaused()) return
    if (options.normal()) {
      const bounds = target(preferred)
      if (!bounds) return
      pending = false
      applying = true
      try {
        const [width, height] = win.getMinimumSize()
        const minWidth = Math.min(690, bounds.width)
        const minHeight = Math.min(490, bounds.height)
        if (width !== minWidth || height !== minHeight) win.setMinimumSize(minWidth, minHeight)
        const current = win.getNormalBounds()
        const tolerance = process.platform === 'win32' ? 2 : 0
        if (
          Math.abs(current.x - bounds.x) > tolerance ||
          Math.abs(current.y - bounds.y) > tolerance ||
          Math.abs(current.width - bounds.width) > tolerance ||
          Math.abs(current.height - bounds.height) > tolerance
        )
          win.setBounds(bounds)
        measured = win.getNormalBounds()
      } finally {
        applying = false
      }
    }
    if (win.isAlwaysOnTop()) win.setAlwaysOnTop(false)
    if (reveal && options.active() && !win.isVisible()) present(win, 'inactive')
    if (final) reveal = false
    if (win.isVisible()) {
      // A resumed desktop or a new work area need not change the CSS viewport.
      win.webContents.send('desktop-recovered')
      win.webContents.invalidate()
    }
  }
  const recovery = watchWindowDisplays(win, hold, restore)
  function manual() {
    if (applying || desktopPaused()) return
    recovery.cancel()
    pending = reveal = false
  }
  function remember() {
    if (applying || recovery.busy() || !canMeasure()) return
    const next = placement()
    if (same(measured, next.box) || !onScreen(next)) return
    const crossed = next.display !== preferred.display
    preferred = next
    measured = next.box
    if (crossed) restore(true)
    options.save(measured)
  }
  // Unmaximize and leave-full-screen run before the transparent frame's
  // saved bounds have been applied. Recheck after the native restore.
  function afterRestore() {
    if (!pending) return
    setImmediate(() => {
      if (pending && !desktopPaused()) restore(true)
    })
  }
  win.on('will-move', manual)
  win.on('will-resize', manual)
  win.on('moved', remember)
  win.on('resized', remember)
  win.on('restore', afterRestore)
  win.on('unmaximize', afterRestore)
  win.on('leave-full-screen', afterRestore)
  return {
    manual,
    remember,
    hide: () => {
      reveal = false
    }
  }
}
