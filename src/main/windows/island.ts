import { windowTheme } from './windowTheme'
import { sceneSource } from '../../shared/sceneSource'
import { BrowserWindow, screen, type Display, type Rectangle } from 'electron'
import { followPlayerDesktop } from './virtualDesktop'
import { desktopPaused, usableDisplay, watchDesktopPower } from './windowRecovery'
import { islandMedia, type LyricsLookup } from './islandMedia'
import {
  autoHideHeight,
  correctStripSize,
  crossIslandSeam,
  blockIslandActivation,
  currentForeground,
  trackPopup,
  restoreTaskbarLayer,
  watchIslandForeground
} from './islandTaskbar'
import { islandBounds, islandMenuBounds } from '../../core/island'
import { IslandLayoutManager } from './islandLayout'
import { moveSchema, type IslandMemory } from './islandMemory'
import type { Surface } from '../../core/islandPlacement'
import type { IslandMove, IslandSetting } from '../../shared/island'
import { miniWheelVolume } from '../../core/mini'
import { islandActions, islandSnapshot, type IslandAction, type IslandLayout } from '../../shared/island'
import { active, type Clock, type Command, type State } from '../../shared/model'
import { creditAt, type VisitCredit } from '../../shared/trackCredits'
import { displayPartition, playerUI } from './displaySession'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { attachHintRegions } from './hintRegions'
import { islandWindowPolicy } from '../../core/islandPolicy'

type Source = {
  memory: IslandMemory
  home: () => Display
  url: string
  preload: string
  state: () => State
  lookup: LyricsLookup
  send: (command: Command) => Promise<string>
  visit: VisitCredit
  closed: () => void
}

// Keep the gap around the card clickable in other apps. Both surfaces share
// one selected session and neither gets access to the main player bridge.
export function musicIsland(source: Source) {
  let card: BrowserWindow | undefined
  const manager = new IslandLayoutManager(source.memory, source.home, reserved)
  let docked = false
  let popup: BrowserWindow | undefined
  let menuAbove = false
  let menuPointer = false
  let origin: BrowserWindow | undefined
  let stripPlacement: { requested: Rectangle; actual: Rectangle } | undefined
  let moving: BrowserWindow | undefined
  let noticeTimer: NodeJS.Timeout | undefined
  const lastIds = new WeakMap<BrowserWindow, number>()
  let beforeFocus: Rectangle | undefined
  let placement: { requested: Rectangle; actual: Rectangle } | undefined
  let recovery: NodeJS.Timeout | undefined
  let recoverySoon: NodeJS.Timeout | undefined
  let switching: NodeJS.Timeout | undefined
  let unwatch: (() => void) | undefined
  let metricsTimer: NodeJS.Timeout | undefined
  let restoring = false
  let settleTimer: NodeJS.Timeout | undefined
  let focusDisplay: number | undefined
  const windows = process.platform === 'win32'
  const inactive = () => disposed || desktopPaused()
  let bar: { display: number; height: number; expires: number } | undefined
  let external: ReturnType<typeof islandMedia> | undefined
  let externalPrefs = ''
  let disposed = false
  const windowPolicy = islandWindowPolicy()
  const ready = new Set<BrowserWindow>()
  const deferredFocus = new Set<BrowserWindow>()
  let initialized = false
  const initial = manager.solve(false)?.strip || islandBounds(source.home(), false)
  const strip = create('island', initial)
  initialized = true
  stripPlacement = { requested: initial, actual: strip.getBounds() }
  function reserved(d: Display) {
    if (!initialized || !windows || backgroundTest || strip.isDestroyed()) return 0
    if (!bar || d.id !== bar.display || performance.now() >= bar.expires) {
      const height = autoHideHeight(strip, d.scaleFactor)
      bar = { display: d.id, height, expires: performance.now() + 3000 }
    }
    return bar.height
  }
  function islandSurface(s: State) {
    const theme = windowTheme(s)
    if (s.materialActive)
      return {
        menuColors: { base: theme.background, fg: theme.colors.textPrimary, accent: theme.colors.accent }
      }
    // An external session must not expose the main player's cover.
    return { dialog: sceneSource(s, theme, 'dialog', external ? undefined : active(s)?.cover) }
  }
  function snapshot() {
    const s = source.state()
    const base = islandSnapshot(s)
    return { ...(external?.snapshot(base) || base), ...islandSurface(s) }
  }
  function update() {
    const view = snapshot()
    externalPrefs = external ? JSON.stringify([view.prefs, view.dialog ?? view.menuColors]) : ''
    for (const w of ready) w.webContents.send('island-state', view)
  }
  function recover() {
    if (
      inactive() ||
      metricsTimer ||
      manager.move ||
      !ready.has(strip) ||
      strip.isDestroyed()
    )
      return
    if (windows && !backgroundTest) {
      restoring = true
      try {
        const available = restoreTaskbarLayer(strip)
        if (card && ready.has(card)) restoreTaskbarLayer(card)
        if (!available) return
      } finally {
        restoring = false
      }
    }
    if (beforeFocus || !docked || inactive() || strip.isDestroyed()) return
    const b = strip.getBounds()
    const d = screen.getDisplayMatching(b)
    const target = islandBounds(d, true, b.x, reserved(d))
    if (Math.abs(target.y - b.y) > 1 || Math.abs(target.x - b.x) > 1) reposition()
  }
  function recoverSoon() {
    if (!windows || inactive() || restoring || recoverySoon) return
    // Let Windows finish the current activation or visibility transaction.
    recoverySoon = setTimeout(() => {
      recoverySoon = undefined
      recover()
    }, 0)
  }
  function foregroundChanged(activation: boolean) {
    if (inactive()) return
    // Already outside the native callback. Floating strips and detached
    // cards need the same immediate fullscreen handoff as docked ones.
    recover()
    if (!activation || !docked || beforeFocus) return
    // Explorer can raise its own taskbar several frames after Win+D without
    // moving the strip or removing WS_EX_TOPMOST. Check just this transition.
    clearInterval(switching)
    let remaining = 8
    switching = setInterval(() => {
      recover()
      if (!--remaining) {
        clearInterval(switching)
        switching = undefined
      }
    }, 16)
  }
  function startRecovery() {
    if (!windows || inactive() || recovery) return
    recovery = setInterval(recover, 250)
    if (!backgroundTest) unwatch ??= watchIslandForeground(foregroundChanged)
  }
  function setDocked(next: boolean) {
    docked = next
    if (!docked) {
      clearInterval(switching)
      switching = undefined
    }
  }
  function stopRecovery() {
    unwatch?.()
    unwatch = undefined
    clearInterval(recovery)
    clearInterval(switching)
    switching = undefined
    clearTimeout(recoverySoon)
    clearTimeout(metricsTimer)
    clearTimeout(settleTimer)
    settleTimer = undefined
    recovery = recoverySoon = metricsTimer = undefined
    cancelMove()
    dismiss(false)
  }
  function metricsChanged() {
    if (inactive() || metricsTimer) return
    cancelMove()
    dismiss(false)
    // Keep the first deadline so a long burst cannot starve recovery.
    metricsTimer = setTimeout(() => {
      metricsTimer = undefined
      if (inactive() || strip.isDestroyed()) return
      if (!screen.getAllDisplays().some(usableDisplay)) {
        metricsChanged()
        return
      }
      reconcile()
      clearTimeout(settleTimer)
      settleTimer = setTimeout(reconcile, 900)
      // Let Windows choose the foreground window before accepting keyboard focus again.
      for (const w of deferredFocus) blockIslandActivation(w, false)
      deferredFocus.clear()
    }, 140)
  }
  function reconcile() {
    if (inactive() || metricsTimer || manager.move || strip.isDestroyed() ||
        !screen.getAllDisplays().some(usableDisplay)) return
    bar = undefined
    reposition()
    for (const win of [strip, card]) {
      if (!win || win.isDestroyed() || !ready.has(win) || win.isMinimized()) continue
      // Focus keeps its fullscreen geometry but must still yield to games.
      if (!windows || backgroundTest) {
        if (!backgroundTest && !win.isAlwaysOnTop()) win.setAlwaysOnTop(true, windowPolicy.level)
        if (!win.isVisible()) present(win, 'inactive')
      }
      win.webContents.invalidate()
    }
    recover()
  }
  function pauseForDesktopSwitch() {
    stopRecovery()
    for (const w of ready) {
      if (!w.isDestroyed() && w.isFocusable()) {
        deferredFocus.add(w)
        blockIslandActivation(w, true)
      }
    }
  }
  const stopPower = watchDesktopPower({
    pause: pauseForDesktopSwitch,
    resume() {
      startRecovery()
      metricsChanged()
    }
  })

  const published = new WeakMap<BrowserWindow, string>()
  function layout() {
    if (disposed) return
    const info = {
      expanded: !!card,
      portrait: manager.portrait,
      focus: !!beforeFocus,
      docked,
      windows,
      multi: screen.getAllDisplays().length > 1
    }
    for (const w of ready) {
      const role = (w === popup ? origin : w) === strip ? 'strip' : 'card'
      const data: IslandLayout = {
        ...info,
        ...manager.info(role),
        positionOpen: w === origin,
        ...(w === popup ? { menu: role, menuAbove, menuPointer } : {})
      }
      const key = JSON.stringify(data)
      if (published.get(w) !== key && !w.isDestroyed()) {
        published.set(w, key)
        w.webContents.send('island-layout', data)
      }
    }
  }
  // Native positioning can pump messages and close the window before returning.
  // Stop this pass rather than reading a dead HWND or publishing stale placement.
  function currentSurface(w: BrowserWindow) {
    return !inactive() && !w.isDestroyed() && (w === strip || w === card)
  }
  function applyBounds(w: BrowserWindow, requested: Rectangle, previous?: typeof placement) {
    if (!currentSurface(w)) return
    const b = w.getBounds()
    const move = manager.move
    if (windows && move?.active && w === moving && !move.keyboard && !move.dock) {
      const d = move.display,
        a = d.bounds
      if (
        (requested.x < a.x ||
          requested.y < a.y ||
          requested.x + requested.width > a.x + a.width ||
          requested.y + requested.height > a.y + a.height) &&
        crossIslandSeam(w, requested, d)
      )
        return currentSurface(w) ? { requested, actual: w.getBounds() } : undefined
      if (!currentSurface(w)) return
    }
    if (previous && sameBounds(requested, previous.requested) && sameBounds(b, previous.actual))
      return previous
    if (!sameBounds(b, requested) || (previous && !sameBounds(previous.requested, requested))) {
      w.setBounds(requested)
      if (!currentSurface(w)) return
    }
    if (w === strip && windows) {
      correctStripSize(w, requested, screen.getDisplayMatching(requested).scaleFactor)
      if (!currentSurface(w)) return
    }
    return { requested, actual: w.getBounds() }
  }
  function sameBounds(a: Rectangle, b: Rectangle) {
    return (
      a.x === b.x && a.y === b.y && Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1
    )
  }
  function restore() {
    if (!card || !beforeFocus) return
    beforeFocus = undefined
    reposition()
    recoverSoon()
  }
  function reposition() {
    if (inactive() || strip.isDestroyed()) return
    const result = manager.solve(!!card)
    if (!result) return
    const nextStrip = applyBounds(strip, result.strip, stripPlacement)
    if (!nextStrip) return
    stripPlacement = nextStrip
    if (result.docked !== docked) setDocked(result.docked)
    if (beforeFocus && card) {
      const bounds = card.getBounds()
      const screenBounds = (screen.getAllDisplays().find(d => d.id === focusDisplay && usableDisplay(d)) ??
        screen.getDisplayMatching(bounds)).bounds
      if (!sameBounds(bounds, screenBounds)) card.setBounds(screenBounds)
    } else if (card && result.card) {
      const nextCard = applyBounds(card, result.card, placement)
      if (!nextCard) return
      placement = nextCard
    } else if (card && !manager.move) {
      manager.notice = 'small'
      collapse()
      return
    }
    layout()
  }
  function cancelMove() {
    moving = undefined
    manager.cancel()
  }
  function dismiss(restoreFocus = true) {
    const menu = popup,
      from = origin
    popup = origin = undefined
    if (menu) {
      ready.delete(menu)
      if (!menu.isDestroyed()) menu.destroy()
      if (!inactive()) layout()
      if (restoreFocus && from && !from.isDestroyed() && !inactive()) present(from, 'focus')
    }
  }
  function setting(action: IslandSetting) {
    if (disposed) return
    dismiss(false)
    cancelMove()
    if (['find', 'reset', 'undo', 'return'].includes(action)) beforeFocus = undefined
    manager.setting(action, !!card)
    reposition()
    recoverSoon()
  }
  function box(w: BrowserWindow) {
    const saved = w === strip ? stripPlacement : placement
    const b = w.getBounds()
    if (!saved) return b
    const { actual, requested } = saved
    return { ...requested, x: requested.x + b.x - actual.x, y: requested.y + b.y - actual.y }
  }
  function position(w: BrowserWindow, c: IslandMove) {
    if (inactive() || !ready.has(w)) return
    const menu = w === popup
    const from = menu ? origin : w
    if (!from || from.isDestroyed()) return
    const role: Surface = from === strip ? 'strip' : 'card'
    if (c.kind === 'dismiss') {
      if (menu || w === origin) dismiss()
      return
    }
    if (c.kind === 'menu') {
      if (menu || beforeFocus || manager.move) return
      if (w === origin && c.anchor?.height) return dismiss()
      dismiss(false)
      const b = box(w),
        area = screen.getDisplayMatching(b).workArea
      const info = manager.info(role)
      const rows =
        4 +
        Number(!!card) +
        Number(info.canDock) +
        (info.displays.length > 1 ? info.displays.length : 0) +
        Number(info.undo) +
        Number(info.back) +
        (info.found ? 2 : 0)
      const requested = islandMenuBounds(area, b, rows, c.anchor)
      menuAbove = requested.above
      menuPointer = !!c.pointer
      origin = w
      popup = create('island-menu', requested.bounds)
      return
    }
    if (menu) {
      if ('id' in c) return
      // Checkboxes apply immediately. Keep the menu and its keyboard focus.
      if (c.kind === 'lock') {
        manager.setting(source.memory.value.locked ? 'unlock' : 'lock')
        reposition()
        return
      }
      if (c.kind === 'pin' || c.kind === 'follow') {
        if (card && currentSurface(card)) {
          manager.command(c, 'card', box(card))
          reposition()
        }
        return
      }
      dismiss(c.kind !== 'move')
    }
    if (c.kind === 'musicAccounts') {
      if (menu) void source.send({ type: 'musicAccounts' })
      return
    }
    if (c.kind === 'main') {
      if (w === strip && manager.notice === 'small') void source.send({ type: 'main' })
      return
    }
    if (['find', 'revert', 'keep', 'reset', 'undo', 'return', 'retry'].includes(c.kind)) {
      if (menu || w === strip) setting(c.kind as IslandSetting)
      return
    }
    if (beforeFocus) return
    if (c.kind === 'start') {
      if (c.id <= (lastIds.get(w) || 0) || manager.move || metricsTimer) return
      lastIds.set(w, c.id)
      const b = box(w)
      manager.begin(role, b, c)
      if (manager.move) moving = w
      return
    }
    if ('id' in c) {
      const active = manager.move
      if (!active || w !== moving || active.id !== c.id) return
      if (c.kind === 'cancel') cancelMove()
      else {
        if (active.keyboard !== (c.kind === 'step' || c.kind === 'confirm')) return
        if (c.kind === 'drag' || c.kind === 'end' || c.kind === 'step') manager.update(c)
        if (c.kind === 'end' || c.kind === 'confirm') {
          moving = undefined
          manager.finish()
          clearTimeout(noticeTimer)
          if (manager.notice === 'independent')
            noticeTimer = setTimeout(() => {
              if (manager.notice === 'independent') {
                manager.notice = ''
                layout()
              }
            }, 4000)
        }
      }
    } else if (c.kind === 'move' && menu) {
      const target = c.target === 'strip' ? strip : card
      if (!target) return
      present(target, 'focus')
      manager.begin(c.target, box(target))
      if (manager.move) moving = target
    } else if (menu || (c.kind === 'follow' && w === strip)) {
      cancelMove()
      manager.command(c, role, box(c.kind === 'dock' ? strip : from))
    } else return
    reposition()
  }
  function collapse(returnFocus = false) {
    dismiss(false)
    cancelMove()
    const previous = card
    card = undefined
    placement = undefined
    beforeFocus = undefined
    if (previous) {
      ready.delete(previous)
      if (!previous.isDestroyed()) previous.destroy()
    }
    if (!disposed) {
      if (manager.notice === 'independent') manager.notice = ''
      reposition()
      if (returnFocus && !inactive()) present(strip, 'focus')
      else recoverSoon()
    }
  }
  function close() {
    if (disposed) return
    disposed = true
    clearTimeout(noticeTimer)
    source.memory.close()
    external?.close()
    stopRecovery()
    setDocked(false)
    deferredFocus.clear()
    stopPower()
    screen.off('display-removed', metricsChanged)
    screen.off('display-added', metricsChanged)
    screen.off('display-metrics-changed', metricsChanged)
    collapse()
    if (!strip.isDestroyed()) strip.destroy()
    source.closed()
  }
  function act(action: IslandAction, time?: number) {
    const s = source.state(),
      p = s.prefs
    if (action === 'source' && time !== undefined) {
      if (time === -1) {
        external?.close()
        external = undefined
      } else if (time || (external && !external.unavailable)) {
        return external?.select(time)
      } else {
        external?.close()
        external = islandMedia(source.lookup, update, (clock) => {
          for (const w of ready) w.webContents.send('island-clock', clock)
        })
      }
      return update()
    }
    if (
      external &&
      ['toggle', 'next', 'previous', 'seek', 'mute', 'louder', 'quieter', 'like', 'online'].includes(action)
    )
      return external.act(action, time)
    switch (action) {
      case 'expand': {
        if (card) return collapse(true)
        const requested = manager.solve(true)?.card
        if (!requested) {
          manager.notice = 'small'
          layout()
          return
        }
        card = create('island-card', requested)
        placement = { requested, actual: card.getBounds() }
        return reposition()
      }
      case 'collapse':
        return collapse(true)
      case 'close':
        return close()
      case 'portrait':
        if (!card || beforeFocus) return
        manager.orient()
        return reposition()
      case 'focus': {
        if (!card || !placement) return
        if (beforeFocus) return restore()
        // Fractional DPI rounds both native edges outwards. Reapplying getBounds()
        // grows the card each time. Preserve the requested size plus any user drag.
        const { requested, actual } = placement
        const current = card.getBounds()
        beforeFocus = {
          ...requested,
          x: requested.x + current.x - actual.x,
          y: requested.y + current.y - actual.y
        }
        const display = screen.getDisplayMatching(beforeFocus)
        focusDisplay = display.id
        card.setBounds(display.bounds)
        return layout()
      }
      case 'display': {
        if (!card || !beforeFocus) return
        const displays = screen.getAllDisplays()
        const id = screen.getDisplayMatching(card.getBounds()).id
        const index = displays.findIndex((d) => d.id === id)
        if (displays.length > 1) {
          const next = displays[(index + 1) % displays.length]
          focusDisplay = next.id
          card.setBounds(next.bounds)
        }
        return
      }
      case 'dock': {
        if (beforeFocus) return
        manager.command({ kind: 'dock' }, 'strip', box(strip))
        reposition()
        return recoverSoon()
      }
      case 'credit': {
        if (!card || time == null || manager.move) return
        if (external) {
          const origin = card
          return external.visitArtist(time, target => {
            if (disposed || card !== origin || origin.isDestroyed() || manager.move) return
            collapse()
            source.visit(target)
          })
        }
        const track = active(s)
        const target = track && creditAt(track, time)
        if (!target) return
        collapse()
        source.visit(target)
        return
      }
      case 'main':
        if (card) collapse()
        return source.send({ type: 'main' })
      case 'like': {
        const track = active(s)
        if (track) return source.send({ type: 'like', ids: [track.id] })
        return
      }
      case 'seek':
        if (time !== undefined && Number.isFinite(time) && time >= 0 && time <= s.duration)
          return source.send({ type: 'seek', session: s.session, time })
        return
      case 'mute':
        return source.send({ type: 'settings', patch: { mute: !p.mute } })
      case 'louder':
      case 'quieter': {
        const key = active(s)?.video && p.separateVideoVolume ? 'videoVolume' : 'volume'
        const value = miniWheelVolume(p[key], action === 'louder' ? -1 : 1, p.miniVolumeStep)
        if (value !== undefined)
          return source.send({ type: 'settings', patch: { [key]: value, mute: false } })
        return
      }
      case 'remaining': {
        const key = !external && active(s)?.video ? 'videoRemaining' : 'remaining'
        return source.send({ type: 'settings', patch: { [key]: !p[key] } })
      }
      case 'toggle':
      case 'previous':
      case 'next':
        return source.send({ type: action })
    }
  }
  function create(role: 'island' | 'island-card' | 'island-menu', bounds: Rectangle) {
    const url = source.url + '#' + role
    const fromStrip = role === 'island-card' && strip.isFocused()
    let opener = role === 'island' || backgroundTest ? undefined : currentForeground()
    const w = new BrowserWindow({
      ...bounds,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      thickFrame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      ...testWindowOptions,
      webPreferences: {
        ...playerUI,
        partition: displayPartition,
        preload: source.preload,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    // Chromium rounds the constructor's DIP extents differently at fractional
    // scale. Normalize once, while hidden, using the same path as later moves.
    if (!sameBounds(w.getBounds(), bounds)) w.setBounds(bounds)
    if (role === 'island' && windows)
      correctStripSize(w, bounds, screen.getDisplayMatching(bounds).scaleFactor)
    if (process.platform === 'darwin') {
      try {
        w.setAlwaysOnTop(true, windowPolicy.level)
        w.setVisibleOnAllWorkspaces(windowPolicy.visibleOnAllWorkspaces, {
          visibleOnFullScreen: windowPolicy.visibleOnFullScreen
        })
      } catch {
        // Older macOS window servers may reject the workspace option.
      }
    } else if (process.platform === 'linux') {
      try {
        w.setAlwaysOnTop(true, windowPolicy.level)
      } catch {
        // Some Wayland compositors ignore native always-on-top levels.
      }
    }
    if (!backgroundTest && windows) {
      w.setAlwaysOnTop(true, windowPolicy.level)
      // Explorer can lower a window without an Electron move/visibility
      // event. Defer work until after the native Z-order change completes.
      w.hookWindowMessage(0x0047, () => {
        // WM_WINDOWPOSCHANGED
        if (ready.has(w)) recoverSoon()
      })
    }
    if (role !== 'island-menu') followPlayerDesktop(w)
    if (role === 'island-menu' && !backgroundTest) trackPopup(w, () => {
      if (popup === w) dismiss(false)
    })
    attachHintRegions(w)
    const web = w.webContents
    w.on('blur', () => {
      if (w === popup) dismiss(false)
      else if (w === moving && manager.move?.keyboard) {
        cancelMove()
        reposition()
      }
    })
    web.setWindowOpenHandler(() => ({ action: 'deny' }))
    web.on('will-navigate', (e) => e.preventDefault())
    web.on('will-attach-webview', (e) => e.preventDefault())
    web.ipc.on(
      'island-action',
      (e, action: IslandAction | 'position', session?: unknown, time?: number) => {
        if (
          disposed ||
          e.sender !== web ||
          !e.senderFrame ||
          e.senderFrame !== web.mainFrame ||
          e.senderFrame.url !== url ||
          (role === 'island-menu' && popup !== w) ||
          (role === 'island-card' && card !== w)
        )
          return
        if (action === 'position') {
          if (time !== undefined) return
          const data = moveSchema.safeParse(session)
          if (data.success) position(w, data.data)
          return
        }
        if (
          (role === 'island-menu' && action !== 'ready') ||
          !islandActions.includes(action) ||
          (role === 'island' && ['focus', 'portrait', 'display', 'dock'].includes(action)) ||
          (role === 'island-card' && action === 'expand') ||
          ((action === 'source' || action === 'online') &&
            (role !== 'island-card' || process.platform !== 'win32')) ||
          (action === 'source'
            ? !Number.isSafeInteger(time) || time! < -1 || time! > 2147483647
            : action === 'credit'
              ? role !== 'island-card' || !Number.isSafeInteger(time) || time! < 0 || time! >= 30
            : action === 'seek'
              ? !Number.isFinite(time)
              : time !== undefined)
        )
          return
        if (action === 'ready') {
          const first = !ready.has(w)
          published.delete(w)
          ready.add(w)
          if (first && role === 'island') {
            reposition()
            if (disposed || w.isDestroyed()) return
            startRecovery()
          }
          layout()
          web.send('island-state', snapshot())
          if (!first || inactive()) return
          // The user might already have switched applications while the
          // renderer loaded. Respect fullscreen before the very first show.
          const stale = opener !== undefined && opener !== currentForeground()
          opener = undefined
          if (role === 'island-menu' && stale) return dismiss(false)
          if (windows && !backgroundTest && (role === 'island' || stale || (fromStrip && !strip.isFocused())))
            recover()
          else present(w, role === 'island' ? 'inactive' : 'focus')
        } else if (ready.has(w) && (external ? external.accepts(action, session) : session === source.state().session)) {
          if (manager.move && ['expand', 'portrait', 'focus', 'dock', 'quieter', 'louder'].includes(action))
            return
          void act(action, time)?.catch(() => {
            if (ready.has(w)) web.send('island-state', snapshot())
          })
        }
      }
    )
    const failed = () => {
      ready.delete(w)
      if (role === 'island') close()
      else if (card === w) collapse()
      else if (popup === w) dismiss(false)
    }
    w.once('closed', failed)
    web.once('render-process-gone', failed)
    void w.loadURL(url).catch(failed)
    return w
  }
  strip.on('move', recoverSoon)
  strip.on('hide', recoverSoon)
  strip.on('blur', recoverSoon)
  strip.on('always-on-top-changed', recoverSoon)
  if (windows) {
    // showInactive can reapply the primary monitor's minimum tracking height
    // after the hidden strip was sized correctly. Correct it synchronously
    // on show, without moving, activating or saving the window.
    strip.on('show', () => {
      if (inactive() || manager.move || !stripPlacement || strip.isDestroyed()) return
      const { requested } = stripPlacement
      correctStripSize(strip, requested, screen.getDisplayMatching(requested).scaleFactor)
    })
  }
  screen.on('display-removed', metricsChanged)
  screen.on('display-added', metricsChanged)
  screen.on('display-metrics-changed', metricsChanged)

  return {
    close,
    setting,
    layout,
    broadcast(channel: string, value: unknown) {
      if (!ready.size) return
      const s = source.state()
      if (channel === 'state') {
        // Main-player state changes must not resend a Windows thumbnail and
        // lyric document, or interrupt a drag in the external session.
        if (external) {
          const surface = islandSurface(s)
          if (
            externalPrefs ===
            JSON.stringify([islandSnapshot(s).prefs, surface.dialog ?? surface.menuColors])
          )
            return
        }
        update()
      } else if (!external && channel === 'clock' && s.playing) {
        const { session, time, duration, bins } = value as Clock
        if (session !== s.session) return
        const levels = [2, 4, 8, 16, 32].map((i) => (bins[i] || 0) / 255)
        for (const w of ready) w.webContents.send('island-clock', { session, time, duration, levels })
      }
    }
  }
}
