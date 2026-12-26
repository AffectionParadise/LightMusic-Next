import { type BrowserWindow, screen } from 'electron'
import type { Prefs } from '../../shared/model'
import {
  miniFrame,
  miniShape,
  miniContains,
  miniRadius,
  miniHeightStep,
  miniFrameInterval,
  type MiniPanel,
  collapsedBounds,
  miniAnchor,
  miniBounds,
  miniDisplayReady,
  miniPlacement,
  miniVisible,
  intersects,
  type MiniAnchor
} from '../../core/mini'
import { clientCorners } from './windowRegion'
import { resizeMotion } from './resize'
import { setFloatingPin, watchFloatingLayer } from './floatingLayers'
import { watchWindowDisplays } from './windowRecovery'
import { present } from './testWindow'
import type { Rect } from '../../core/layout'

type MiniSurface = { transparent: boolean; fallback: () => Rect; failed: () => void; active?: () => boolean }

export function dock(w: BrowserWindow, prefs: () => Prefs, remember: (b: Rect, a: MiniAnchor) => void, surface?: MiniSurface) {
  if (surface) watchFloatingLayer(w, () => prefs().miniTop && !!surface.active?.(), 'player')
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
    userWidth: number | undefined,
    settle: NodeJS.Timeout | undefined,
    motion: NodeJS.Timeout | undefined
  // On Windows a growing HWND can expose its unpainted bottom edge between
  // Chromium frames. Keep the backing window still and reveal its region.
  let backing: Rect | undefined
  let revision = 0
  let repaint: number | undefined
  let pending: { start: () => void; timeout: NodeJS.Timeout } | undefined
  // Chromium paints the antialiased transparent edge. Opaque windows
  // rely on the native region for both the outline and hit testing.
  const opaque = surface?.transparent === false
  const roundClient = surface && clientCorners(w, surface.transparent ? 'transparentMini' : 'mini')
  const nativeCorners = opaque && (!!roundClient || process.platform === 'linux')
  function clip({ width, height }: Rect) {
    if (opaque && roundClient) {
      const scale = screen.getDisplayMatching(w.getBounds()).scaleFactor
      roundClient(miniRadius * scale, false, Math.round(height * scale))
    } else w.setShape(miniShape(width, height))
  }
  let shaped: { width: number; height: number } | undefined
  function syncCorners(force = false) {
    if (backing || (!nativeCorners && !roundClient) || w.isDestroyed() || w.isMinimized()) return
    const bounds = w.getBounds()
    if (roundClient) {
      roundClient(miniRadius * screen.getDisplayMatching(bounds).scaleFactor, force)
    } else if (force || shaped?.width !== bounds.width || shaped.height !== bounds.height) {
      shaped = bounds
      clip(bounds)
    }
  }
  if (nativeCorners || roundClient) {
    // SetWindowRgn sends synchronous position notifications. Let Windows
    // finish the current sizing message before updating the hit region.
    let refresh: NodeJS.Immediate | undefined
    const update = () => {
      if (applying || refresh) return
      refresh = setImmediate(() => {
        refresh = undefined
        syncCorners()
      })
    }
    w.once('closed', () => clearImmediate(refresh))
    w.on('move', update)
    w.on('resize', update)
  }
  function cancelPending() {
    clearTimeout(pending?.timeout)
    pending = undefined
  }
  function clearClip() {
    cancelPending()
    if (!backing) return
    if (!opaque) w.setShape([])
    backing = undefined
    syncCorners(true)
    // Request a fresh frame after swapping the cropped surface for its
    // final size, even if the player is paused and has no other invalidation.
    if (surface) {
      repaint = ++revision
      w.webContents.send('mini-frame', repaint)
    }
  }
  w.webContents.ipc.on('mini-frame', (event, id: unknown) => {
    if (typeof id !== 'number' || id !== revision || event.senderFrame !== w.webContents.mainFrame) return
    if (pending) pending.start()
    else if (id === repaint) {
      repaint = undefined
      w.webContents.invalidate()
    }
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
    if (w.isDestroyed()) return
    // Even an instant handoff calls shift() at completion. Some shells
    // accept show() during a display change without actually showing a window.
    if (dy === undefined && !w.isVisible() && !w.isMinimized() && surface?.active?.()) recovery?.changed()
    if (offset === dy) return
    offset = dy
    last = Date.now()
    if (progress) reset()
    else place(backing ?? requested)
    if (dy === undefined) verify()
  }
  function constrain(height: number) {
    // Windows may resize synchronously while applying a smaller maximum.
    applying = true
    try {
      w.setMaximumSize(640, height)
    } finally {
      applying = false
    }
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
    if (atRest && w.getMaximumSize()[1] !== b.height) constrain(b.height)
    place(b)
    if (backing) clearClip()
    else syncCorners()
  }
  const resize = resizeMotion(w, move)
  function layout(animate = true) {
    const display = screen.getDisplayMatching(base)
    const frame = miniFrame(display.workArea, base, menu, queueLength, prefs().miniQueueRows)
    if (menu) above = frame.above
    w.webContents.send('mini-layout', { panel: menu, above, panelHeight: frame.rect.height - base.height, nativeCorners })
    if (menu && w.getMaximumSize()[1] < frame.rect.height) constrain(frame.rect.height)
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
      (opaque && !roundClient) ||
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
    // A second request may arrive before the first compositor acknowledgement.
    // Never shrink the underlying surface past the currently visible edge.
    if (target.height > backing.height) {
      backing = target
      place(backing)
    }
    // A hidden or stalled renderer may not schedule another animation frame.
    pending = { start, timeout: setTimeout(start, 120) }
    w.webContents.send('mini-frame', ++revision)
  }
  function panel(value: MiniPanel | null, count = 0) {
    if (w.isDestroyed()) return
    // A click may arrive before the final native move/resize has settled.
    // Capture that frame with the previous drawer orientation still intact.
    if (settle && w.isVisible() && !w.isMinimized() && !acceptBounds()) return
    queueLength = count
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
    userWidth = undefined
    hover = progress = 0
    last = Date.now()
    monitor = screen.getDisplayMatching(rect)
    base = miniBounds(monitor.workArea, rect, prefs())
    layout(animate)
  }
  // Remember the last chosen screen across a temporary disconnect. The
  // fallback is a safe landing place, not a new user-selected position.
  let detached: { monitor: typeof monitor; base: Rect } | undefined
  function hold() {
    cancelCheck()
    clearTimeout(settle)
    settle = undefined
    userWidth = undefined
    stop()
    resize.stop()
    cancelPending()
  }
  const recovery = surface && watchWindowDisplays(w, hold, (final) => {
    if (!w.isVisible()) {
      if (!surface.active?.()) return
      present(w, 'inactive')
      if (!w.isVisible()) {
        if (final && !w.isMinimized()) surface.failed()
        return
      }
    }
    relocate()
    if (surface.active?.()) setFloatingPin(w, prefs().miniTop)
    if (final && offset === undefined) {
      if (surface.transparent) w.webContents.send('mini-opacity', 1)
      w.webContents.invalidate()
    }
  }, miniDisplayReady)
  function relocate() {
    if (!surface || w.isDestroyed() || recovery?.paused() || w.isMinimized()) return
    const displays = screen.getAllDisplays().filter(miniDisplayReady)
    if (!displays.length) return recovery?.changed()
    if (detached && displays.some((d) => d.id === detached?.monitor.id)) {
      base = detached.base
      monitor = detached.monitor
      detached = undefined
    } else if (!displays.some((d) => d.id === monitor.id)) {
      detached ??= { monitor, base }
    }
    const rect = miniPlacement(base, displays, surface.fallback(), prefs(), monitor)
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
    if (!surface || recovery?.busy() || !w.isVisible() || w.isMinimized() || offset !== undefined) return
    const token = generation
    const ready = () => token === generation && !w.isDestroyed() && w.isVisible() && !w.isMinimized() &&
      !resize.active() && !pending && !progress && !motion && !settle && offset === undefined
    const inspect = async (retry: boolean) => {
      if (token !== generation) return
      check = undefined
      if (!ready()) return
      // On fractional DPI Windows can round the invisible resize margins
      // outward a second time. Verify the painted client, not those margins.
      const bounds = w.getContentBounds?.() ?? w.getBounds()
      const displays = screen.getAllDisplays()
      if (!displays.some(miniDisplayReady)) return recovery?.changed()
      const placed = miniVisible(bounds, displays) &&
        Math.abs(bounds.width - requested.width) <= 2 && Math.abs(bounds.height - requested.height) <= 2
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
            x: Math.floor(bounds.width / 2), y: above ? bounds.height - 48 : 40, width: 4, height: 4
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
  function acceptBounds() {
    clearTimeout(settle)
    settle = undefined
    const bounds = w.getBounds()
    // Only the width is user-resizable. Outward rounding of the HWND
    // height must not push an upward-opening strip down a DIP on each drag.
    const drawer = above ? requested.height - base.height : 0
    const rect = { ...bounds, y: bounds.y + drawer, height: base.height }
    const display = screen.getDisplayMatching(rect)
    const area = display.workArea
    if (recovery && (!miniDisplayReady(display) || !intersects(area, rect))) {
      recovery.changed()
      return false
    }
    detached = undefined
    // Prefer an explicit resize over a transient width reported during
    // WM_DPICHANGED. A move on its own must preserve the saved logical width.
    if (userWidth !== undefined) rect.width = userWidth
    else if (display.scaleFactor !== monitor.scaleFactor || Math.abs(rect.width - known.width) <= 2)
      rect.width = prefs().miniWidth
    userWidth = undefined
    const anchor = miniAnchor(area, rect)
    monitor = display
    base = miniBounds(area, rect, anchor)
    requested = { ...base, y: base.y - drawer, height: requested.height }
    remember(base, anchor)
    return true
  }
  function changed() {
    if (applying || recovery?.busy() || w.isDestroyed() || offset !== undefined || !w.isVisible() || w.isMinimized() || equal(known, w.getBounds())) return
    cancelCheck()
    stop()
    resize.stop()
    // A drag can interrupt the wait for a compositor frame. Keep the visible
    // crop until layout commits the new width, rather than flashing the whole drawer.
    if (backing) {
      cancelPending()
      clip({ ...requested, width: w.getBounds().width })
    }
    progress = 0
    last = Date.now()
    clearTimeout(settle)
    settle = setTimeout(() => {
      settle = undefined
      if (w.isDestroyed() || !w.isVisible() || w.isMinimized()) return
      if (!acceptBounds()) return
      layout(false)
      verify()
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
      recovery?.busy() ||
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
    if (!p.miniHide || p.miniClickThrough || p.miniEdge === 'free' || menu || keyboard) {
      if (progress) slide(0)
      last = now
      return
    }
    const cursor = screen.getCursorScreenPoint()
    const visible = w.getContentBounds?.() ?? w.getBounds()
    // The shell can move a tucked window back onto its work area without
    // sending a user move or changing the monitor. Repair only that snap-back.
    if (progress === 1 && Math.abs(visible.x - base.x) <= 2 && Math.abs(visible.y - base.y) <= 2 &&
        !equal(known, w.getBounds())) {
      move(requested)
      hover = 0
      return
    }
    if (miniContains(visible, cursor)) {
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
  // A deliberate drag takes priority over the delayed OS restore pass.
  const userMove = () => {
    if (applying || recovery?.paused()) return
    recovery?.cancel()
    if (progress) {
      stop()
      progress = 0
      last = Date.now()
    }
  }
  w.on('will-move', userMove)
  w.on('will-resize', (_, bounds) => {
    if (!applying && !recovery?.paused()) userWidth = bounds?.width
    userMove()
  })
  w.on('moved', changed)
  w.on('resized', changed)
  w.on('focus', () => {
    if (progress) reset()
    last = Date.now()
  })
  w.on('blur', () => {
    if (menu && offset === undefined) {
      if (recovery?.busy()) menu = null
      else panel(null)
    }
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
    if (!w.isMinimized() && surface?.active?.() && !recovery?.busy()) recovery?.changed()
    if (recovery?.busy()) {
      menu = null
      return
    }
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
  return {
    reset(rect?: Rect) {
      detached = undefined
      reset(rect)
    },
    panel, shift, transparent: surface?.transparent
  }
}
