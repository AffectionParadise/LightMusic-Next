import { type BrowserWindow, screen } from 'electron'
import type { Prefs } from '../../shared/model'
import {
  miniFrame,
  miniHeightStep,
  miniFrameInterval,
  type MiniPanel,
  collapsedBounds,
  miniAnchor,
  miniBounds,
  miniPlacement,
  miniVisible,
  intersects,
  type MiniAnchor
} from '../../core/mini'
import { resizeMotion } from './resize'
import type { Rect } from '../../core/layout'

type MiniSurface = { transparent: boolean; fallback: () => Rect; failed: () => void }

export function dock(w: BrowserWindow, prefs: () => Prefs, remember: (b: Rect, a: MiniAnchor) => void, surface?: MiniSurface) {
  let base = w.getBounds(),
    monitor = screen.getDisplayMatching(base),
    last = Date.now(),
    hover = 0,
    progress = 0,
    menu: MiniPanel | null = null,
    above = false,
    queueLength = 0,
    keyboard = false,
    offset: number | undefined
  // Keep logical animation frames separate from the OS bounds, which Windows
  // rounds outwards at fractional scale factors and uses in move/resize events.
  let requested = base,
    known = base,
    applying = false,
    settle: NodeJS.Timeout | undefined,
    motion: NodeJS.Timeout | undefined
  // On Windows a growing HWND can expose its unpainted bottom edge between
  // Chromium frames. Keep the backing window still and reveal its region.
  let backing: Rect | undefined
  let revision = 0
  let pending: { start: () => void; timeout: NodeJS.Timeout } | undefined
  function clip({ width, height }: Rect) {
    w.setShape([{ x: 0, y: 0, width, height }])
  }
  function cancelPending() {
    clearTimeout(pending?.timeout)
    pending = undefined
  }
  function clearClip() {
    cancelPending()
    if (backing) w.setShape([])
    backing = undefined
  }
  w.webContents.ipc.on('mini-frame', (event, id: unknown) => {
    if (pending && id === revision && event.senderFrame === w.webContents.mainFrame) pending.start()
  })
  const equal = (a: Rect, b: Rect) =>
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  function place(b: Rect) {
    if (offset) b = { ...b, y: b.y + offset }
    known = w.getBounds()
    if (equal(known, b)) return
    // Some platforms report a rounded resize inside setBounds. It is not
    // a user drag and must not cancel the current animation.
    applying = true
    try {
      w.setBounds(b)
      known = w.getBounds()
    } finally {
      applying = false
    }
  }
  // Apply transient switch offsets to the logical bounds only, so the dock
  // position and the saved width never accumulate display rounding.
  function shift(dy?: number) {
    if (w.isDestroyed() || offset === dy) return
    offset = dy
    last = Date.now()
    if (progress) reset()
    else place(backing ?? requested)
    if (dy === undefined) verify()
  }
  function move(b: Rect) {
    if (w.isDestroyed()) return
    // Whole-pixel snapping can produce identical consecutive frames.
    if (resize.active() && equal(requested, b)) return
    requested = b
    if (backing && resize.active()) return clip(b)
    // Apply the final constraint before positioning the frame. Changing it
    // afterwards can leave an extra physical pixel at the bottom on Windows.
    const atRest = !resize.active() || (!menu && b.height === base.height)
    if (atRest && w.getMaximumSize()[1] !== b.height) w.setMaximumSize(640, b.height)
    place(b)
    if (backing) clearClip()
  }
  const resize = resizeMotion(w, move)
  function layout(animate = true) {
    const display = screen.getDisplayMatching(base)
    const frame = miniFrame(display.workArea, base, menu, queueLength, prefs().miniQueueRows)
    if (menu) above = frame.above
    w.webContents.send('mini-layout', { panel: menu, above, panelHeight: frame.rect.height - base.height })
    if (menu && w.getMaximumSize()[1] < frame.rect.height) w.setMaximumSize(640, frame.rect.height)
    const target = frame.rect
    const moving = animate && !prefs().reduce && w.isVisible()
    const start = () => {
      cancelPending()
      resize.to(target, moving, {
        from: requested,
        interval: miniFrameInterval(display.displayFrequency),
        step: above ? miniHeightStep(display.scaleFactor) : 1
      })
    }
    if (!moving || equal(requested, target)) return start()
    if (
      process.platform !== 'win32' ||
      surface?.transparent === false ||
      above ||
      requested.width !== target.width ||
      requested.x !== target.x ||
      requested.y !== target.y
    ) {
      clearClip()
      return start()
    }
    // Reversals start at the visible edge, even if the full surface is larger.
    backing ??= requested
    if (target.height <= backing.height && !pending) return start()
    resize.stop()
    cancelPending()
    clip(requested)
    backing = target
    place(backing)
    // A hidden or stalled renderer may not schedule another animation frame.
    pending = { start, timeout: setTimeout(start, 120) }
    w.webContents.send('mini-frame', ++revision)
  }
  function panel(value: MiniPanel | null, count = 0) {
    queueLength = count
    if (w.isDestroyed()) return
    menu = value
    keyboard = false
    reset()
  }
  function stop() {
    clearInterval(motion)
    motion = undefined
  }
  function reset(rect = base, animate = true) {
    stop()
    clearTimeout(settle)
    settle = undefined
    hover = progress = 0
    last = Date.now()
    monitor = screen.getDisplayMatching(rect)
    base = miniBounds(monitor.workArea, rect, prefs())
    layout(animate)
  }
  function relocate() {
    if (!surface || w.isDestroyed()) return
    const rect = miniPlacement(base, screen.getAllDisplays(), surface.fallback(), prefs(), monitor)
    resize.stop()
    clearClip()
    reset(rect, false)
    verify()
  }
  // A visible HWND can still be off-screen or have an empty compositor
  // surface. Inspect only a small alpha sample after the switch, never on
  // playback ticks. Discard replies from a prior show or a new drag.
  let check: NodeJS.Timeout | undefined
  let generation = 0
  function cancelCheck() {
    clearTimeout(check)
    check = undefined
    generation++
  }
  function verify() {
    cancelCheck()
    if (!surface || !w.isVisible() || w.isMinimized() || offset !== undefined) return
    const token = generation
    const ready = () => token === generation && !w.isDestroyed() && w.isVisible() && !w.isMinimized() &&
      !menu && !progress && !motion && !settle && offset === undefined
    const inspect = async (retry: boolean) => {
      if (token !== generation) return
      check = undefined
      if (!ready()) return
      const bounds = w.getBounds()
      const displays = screen.getAllDisplays()
      const placed = miniVisible(bounds, displays)
      let ok = placed
      if (ok && surface.transparent) {
        // A graphics driver reset can leave a readback pending indefinitely.
        // Cancel this generation before replacing the backing window.
        check = setTimeout(() => {
          if (token !== generation) return
          check = undefined
          if (ready()) {
            cancelCheck()
            surface.failed()
          }
        }, 1800)
        try {
          const pixels = (await w.webContents.capturePage({
            x: Math.floor(bounds.width / 2), y: 40, width: 4, height: 4
          })).toBitmap()
          ok = pixels.some((value, index) => index % 4 === 3 && value > 0)
        } catch {
          ok = false
        }
        if (token !== generation) return
        clearTimeout(check)
        check = undefined
      }
      if (!ready() || ok) return
      if (retry) return surface.failed()
      if (!placed) reset(miniPlacement(undefined, displays, surface.fallback(), prefs()), false)
      w.webContents.invalidate()
      check = setTimeout(() => void inspect(true), 160)
    }
    check = setTimeout(() => void inspect(false), 100)
  }
  function changed() {
    if (applying || w.isDestroyed() || offset !== undefined || !w.isVisible() || w.isMinimized() || equal(known, w.getBounds())) return
    cancelCheck()
    stop()
    resize.stop()
    clearClip()
    progress = 0
    last = Date.now()
    clearTimeout(settle)
    settle = setTimeout(() => {
      settle = undefined
      if (w.isDestroyed() || w.isMinimized()) return
      const bounds = w.getBounds()
      const rect = {
          ...bounds,
          y: bounds.y + (above ? bounds.height - base.height : 0),
          height: base.height
        },
        display = screen.getDisplayMatching(rect)
      const area = display.workArea
      const anchor = miniAnchor(area, rect)
      monitor = display
      // Windows can round both edges outwards on fractional display scales.
      if (Math.abs(rect.width - known.width) <= 2) anchor.miniWidth = prefs().miniWidth
      base = miniBounds(area, rect, anchor)
      layout(false)
      remember(base, anchor)
    }, 120)
  }
  function slide(end: number) {
    stop()
    const start = performance.now(),
      from = progress,
      edge = prefs().miniEdge
    const frame = () => {
      const t = prefs().reduce ? 1 : Math.min(1, (performance.now() - start) / 180)
      progress = from + (end - from) * t
      move(collapsedBounds(base, edge, progress, prefs().miniPeekSize))
      if (t === 1) stop()
    }
    const display = screen.getDisplayMatching(base)
    motion = setInterval(frame, miniFrameInterval(display.displayFrequency))
    frame()
  }
  const timer = setInterval(() => {
    if (
      w.isDestroyed() ||
      !w.isVisible() ||
      w.isMinimized() ||
      offset !== undefined ||
      check ||
      settle ||
      motion ||
      resize.active() ||
      pending
    )
      return
    const now = Date.now(),
      p = prefs()
    if (!p.miniHide || p.miniEdge === 'free' || menu || keyboard) {
      if (progress) slide(0)
      last = now
      return
    }
    const cursor = screen.getCursorScreenPoint()
    if (intersects(w.getBounds(), { ...cursor, width: 1, height: 1 })) {
      last = now
      if (!hover) hover = now
      if (progress && now - hover >= 80) slide(0)
      return
    }
    hover = 0
    if (progress || now - last < p.miniHideDelay) return
    const hidden = collapsedBounds(base, p.miniEdge, 1, p.miniPeekSize)
    const current = screen.getDisplayMatching(base)
    if (screen.getAllDisplays().some((d) => d.id !== current.id && intersects(hidden, d.bounds))) return
    slide(1)
  }, 80)
  w.on('moved', changed)
  w.on('resized', changed)
  w.on('focus', () => {
    if (progress) reset()
    last = Date.now()
  })
  w.on('blur', () => {
    if (menu && offset === undefined) panel(null)
    keyboard = false
    last = Date.now()
  })
  w.webContents.on('before-input-event', (_, input) => {
    if (input.type === 'keyDown') {
      keyboard = true
      if (progress) reset()
    }
  })
  w.on('hide', () => {
    cancelCheck()
    offset = undefined
    panel(null)
  })
  const reveal = () => surface ? relocate() : reset()
  w.on('show', reveal)
  // A minimized or edge-hidden window can be restored onto a different work
  // area without a show event. Reveal the strip before restarting auto-hide.
  w.on('restore', reveal)
  w.once('closed', () => {
    cancelCheck()
    cancelPending()
    clearInterval(timer)
    clearTimeout(settle)
    stop()
  })
  reset()
  return { reset, panel, shift, relocate, transparent: surface?.transparent }
}
