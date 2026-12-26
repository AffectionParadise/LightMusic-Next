import { screen, systemPreferences, type BrowserWindow, type Rectangle } from 'electron'
import { pipLimits, restorePip, settlePip, type PipDisplay, type PipPlacement } from '../../core/videoPip'
import { motionPlan } from '../../shared/graphics'
import type { Command, Prefs } from '../../shared/model'
import { playerUI } from './displaySession'
import { followPlayerDesktop } from './virtualDesktop'
import { setFloatingPin, watchFloatingLayer } from './floatingLayers'
import { desktopPaused, watchWindowDisplays } from './windowRecovery'
import { resizeMotion } from './resize'
import { backgroundTest, present, testWindowOptions } from './testWindow'

type Store = {
  prefs: () => Prefs
  read: () => PipPlacement | undefined
  write: (value?: PipPlacement) => void
}
const monitor = ({ id, workArea }: PipDisplay): PipDisplay => ({ id, workArea })
const same = (a: Rectangle, b: Rectangle) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
const still = (p: Prefs) => p.powerSave || motionPlan(p, systemPreferences.getAnimationSettings().prefersReducedMotion).overlays

function layout(main: BrowserWindow, aspect: number, store: Store, saved?: PipPlacement) {
  const fallback = screen.getDisplayMatching(main.getBounds())
  const usable = screen.getAllDisplays().filter(d => d.workArea.width >= 320 && d.workArea.height >= 180)
  return restorePip(usable.map(monitor), monitor(usable.find(d => d.id === fallback.id) ?? usable[0] ?? fallback),
    aspect, store.prefs().pipLock, saved)
}

function manage(win: BrowserWindow, main: BrowserWindow, store: Store, initial: PipPlacement, aspect: number) {
  // Keep the requested DIP geometry separate from the outward-rounded OS
  // rectangle. Feeding the latter back on every re-open grows a 125% window.
  let base = initial
  let detached: PipPlacement | undefined
  let known = win.getBounds()
  let lastMove: Rectangle | undefined
  let applying = false
  let settling: NodeJS.Timeout | undefined
  let dragging = false
  let presented = false
  followPlayerDesktop(win)
  watchFloatingLayer(win, () => presented)
  // Chromium rounds the two outer edges independently. Correct a small
  // outward rounding error once on the final frame, never on every move.
  function correct(bounds: Rectangle) {
    const dw = known.width - bounds.width
    const dh = known.height - bounds.height
    if (dw <= 1 && dh <= 1 || Math.abs(dw) > 5 || Math.abs(dh) > 5) return
    win.setBounds({ ...bounds, width: bounds.width - Math.max(0, dw - 1), height: bounds.height - Math.max(0, dh - 1) })
    known = win.getBounds()
  }
  const draw = (bounds: Rectangle) => {
    applying = true
    try {
      win.setBounds(bounds)
      known = win.getBounds()
      if (!motion.active()) correct(bounds)
    } finally {
      applying = false
    }
  }
  const motion = resizeMotion(win, draw)
  const save = () => {
    if (!detached && store.prefs().rememberPip) store.write(base)
  }
  const lock = (display = base.display) => {
    const { minWidth, minHeight, ratio } = pipLimits(display.workArea, aspect)
    win.setMinimumSize(minWidth, minHeight)
    win.setAspectRatio(store.prefs().pipLock ? ratio : 0)
  }
  lock()
  // Windows applies different non-client rounding during construction.
  // Use the same bounds path as subsequent moves before the first reveal.
  if (!same(known, base.bounds)) draw(base.bounds)
  const hold = () => {
    clearTimeout(settling)
    motion.stop()
    lastMove = undefined
    dragging = false
  }
  const recover = (final: boolean) => {
    // A disconnected dock may stay absent well beyond the settle timer.
    // Only a deliberate move on the fallback display replaces the preference.
    const preferred = detached ?? base
    const next = layout(main, aspect, store, preferred)
    if (final) {
      detached = next.display.id === preferred.display.id ? undefined : preferred
      base = next
    }
    lock(next.display)
    draw(next.bounds)
    if (presented) {
      setFloatingPin(win, true)
      if (!win.isVisible()) present(win, 'inactive')
      win.webContents.invalidate()
    }
    if (final) save()
  }
  const recovery = watchWindowDisplays(win, hold, recover, ({ workArea }) =>
    workArea.width >= 320 && workArea.height >= 180)
  function settle(flush = false) {
    clearTimeout(settling)
    if (recovery.busy() || motion.active()) return
    const actual = win.isDestroyed() ? lastMove : win.getBounds()
    lastMove = undefined
    if (!actual || same(actual, known)) return
    const display = monitor(screen.getDisplayMatching(actual))
    const area = display.workArea
    if (area.width < 320 || area.height < 180) {
      if (!flush) recovery.changed()
      return
    }
    const box = { ...actual }
    // Windows can deliver a move in the old scale before the destination DPI
    // takes effect. Preserve the logical size when crossing monitors.
    const crossed = display.id !== base.display.id
    if (crossed || Math.abs(box.width - known.width) <= 2) box.width = base.bounds.width
    if (crossed || Math.abs(box.height - known.height) <= 2) box.height = base.bounds.height
    const p = store.prefs()
    const bounds = settlePip(area, aspect, box, p.pipLock, p.pipSnap, base.bounds)
    detached = undefined
    base = { display, bounds }
    known = actual
    save()
    if (flush) return
    if (crossed) lock()
    if (!same(box, bounds) || crossed || Math.abs(actual.width - bounds.width) > 2 || Math.abs(actual.height - bounds.height) > 2) {
      const snap = Math.abs(actual.x - bounds.x) + Math.abs(actual.y - bounds.y)
      motion.to(bounds, snap > 0 && snap <= 48 && !still(p), undefined, true)
    }
  }
  const changed = () => {
    if (applying || recovery.busy() || !win.isVisible()) return
    const actual = win.getBounds()
    if (same(known, actual)) return
    if (motion.active()) motion.stop()
    lastMove = actual
    if (dragging) return
    clearTimeout(settling)
    settling = setTimeout(settle, 120)
  }
  const begin = () => {
    if (applying || recovery.paused()) return
    recovery.cancel()
    hold()
    // Windows reports the actual end of the native move/size loop. Other
    // platforms can emit only continuous move or resize notifications.
    dragging = process.platform === 'win32'
  }
  const end = () => {
    dragging = false
    changed()
  }
  win.on('will-move', begin)
  win.on('will-resize', begin)
  win.on('move', changed)
  win.on('resize', changed)
  win.on('moved', end)
  win.on('resized', end)
  win.on('close', () => settle(true))
  win.once('closed', () => {
    // Closing a WindowProxy from the opener can skip the native close event.
    // Preserve the final move even if it raced the debounce or session end.
    if (lastMove) settle(true)
    hold()
  })
  function refresh(nextAspect = aspect) {
    if (recovery.busy()) {
      aspect = nextAspect
      return
    }
    const interrupted = motion.active() || !same(known, win.getBounds())
    settle(true)
    hold()
    aspect = nextAspect
    const old = base.bounds
    base = layout(main, aspect, store, base)
    lock()
    if (interrupted || !same(old, base.bounds) || !same(known, win.getBounds())) draw(base.bounds)
    save()
  }
  return {
    refresh,
    format: (ratio: number) => { if (ratio !== aspect) refresh(ratio) },
    presented: (visible: boolean) => { presented = visible },
    flush: () => settle(true)
  }
}

// The main frame grants one named, empty window for the current video. It gets
// no app preload. Controls and the video surface are mounted by the opener.
export function videoPip(main: BrowserWindow, videoSession: () => number | undefined, sync: () => void, store: Store) {
  const web = main.webContents
  let grant: { id: string; session: number; aspect: number; expires: number } | undefined
  let child: BrowserWindow | undefined
  let opening: { placement: PipPlacement; aspect: number } | undefined
  let geometry: ReturnType<typeof manage> | undefined
  let pending: NodeJS.Timeout | undefined
  let fade: NodeJS.Timeout | undefined
  let dismissing = false
  const close = () => {
    grant = undefined
    if (child && !child.isDestroyed()) {
      geometry?.flush()
      child.destroy()
    }
  }
  const transition = (win: BrowserWindow, exit: boolean) => {
    clearInterval(fade)
    const native = !backgroundTest && process.platform !== 'linux'
    const animate = !still(store.prefs())
    const start = performance.now()
    const from = native ? (exit ? win.getOpacity() : 0) : 1
    if (!exit) {
      if (native && animate) win.setOpacity(0)
      present(win, 'inactive')
    }
    if (!animate) {
      if (exit) win.close()
      return
    }
    fade = setInterval(() => {
      if (win.isDestroyed()) return clearInterval(fade)
      const t = Math.min(1, (performance.now() - start) / (exit ? 150 : 210))
      if (native) win.setOpacity(exit ? from * (1 - t * t) : 1 - (1 - t) ** 3)
      if (t === 1) {
        clearInterval(fade)
        if (exit) win.close()
      }
    }, 15)
  }
  web.setWindowOpenHandler(({ url, frameName, disposition, features, postBody }) => {
    const token = grant
    if (!token || child || opening || url !== 'about:blank' || disposition !== 'foreground-tab' || features || postBody ||
      frameName !== token.id || token.session !== videoSession() || token.expires < Date.now())
      return { action: 'deny' }
    grant = undefined
    const saved = store.prefs().rememberPip ? store.read() : undefined
    const placement = layout(main, token.aspect, store, saved)
    const { minWidth, minHeight } = pipLimits(placement.display.workArea, token.aspect)
    opening = { placement, aspect: token.aspect }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...placement.bounds,
        frame: false, show: false, resizable: true, alwaysOnTop: true, skipTaskbar: true,
        minimizable: false, maximizable: false, fullscreenable: false, autoHideMenuBar: true,
        minWidth, minHeight, backgroundColor: '#080a0e',
        ...testWindowOptions,
        webPreferences: {
          ...playerUI,
          contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
          backgroundThrottling: false
        }
      }
    }
  })
  web.on('did-create-window', win => {
    if (!opening) return win.destroy()
    child = win
    const content = win.webContents
    content.setWindowOpenHandler(() => ({ action: 'deny' }))
    content.on('will-navigate', event => event.preventDefault())
    content.on('will-frame-navigate', event => event.preventDefault())
    content.on('will-attach-webview', event => event.preventDefault())
    geometry = manage(win, main, store, opening.placement, opening.aspect)
    opening = undefined
    win.once('closed', () => {
      clearTimeout(pending)
      clearInterval(fade)
      geometry = undefined
      child = undefined
      dismissing = false
      sync()
    })
    // Never leave a hidden orphan if the renderer fails during setup.
    pending = setTimeout(close, 5000)
    sync()
  })
  web.on('render-process-gone', close)
  web.on('did-start-navigation', event => {
    if (event.isMainFrame && !event.isSameDocument) close()
  })
  main.once('closed', close)
  return {
    active: () => !!child,
    flush: () => geometry?.flush(),
    settings() {
      if (!store.prefs().rememberPip) store.write(undefined)
      geometry?.refresh()
    },
    prepare(id: string, session: number, aspect: number) {
      if (child || videoSession() !== session) return false
      grant = { id, session, aspect, expires: Date.now() + 2000 }
      return true
    },
    control(c: Extract<Command, { type: 'videoPip' }>) {
      if (!child || child.isDestroyed() || videoSession() !== c.session || dismissing) return false
      if (c.action === 'format') geometry?.format(c.aspect)
      else if (c.action === 'show') {
        clearTimeout(pending)
        geometry?.presented(true)
        if (!desktopPaused() && !child.isVisible()) transition(child, false)
      } else if (c.action === 'dismiss') {
        dismissing = true
        geometry?.presented(false)
        transition(child, true)
      }
      return true
    }
  }
}
