import { windowTheme } from './windowTheme'
import { sceneSource } from '../../shared/sceneSource'
import { BrowserWindow, powerMonitor, screen, type Display, type Rectangle } from 'electron'
import { islandMedia, type LyricsLookup } from './islandMedia'
import {
  autoHideHeight,
  blockIslandActivation,
  restoreTaskbarLayer,
  watchIslandForeground
} from './islandTaskbar'
import { cardBounds, islandBounds, islandSize, taskbarRoom } from '../../core/island'
import { fitWindow } from '../../core/layout'
import { miniWheelVolume } from '../../core/mini'
import { islandActions, islandSnapshot, type IslandAction, type IslandLayout } from '../../shared/island'
import { active, type Clock, type Command, type State } from '../../shared/model'
import { displayPartition } from './displaySession'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { attachHintRegions } from './hintRegions'

type Source = {
  url: string
  preload: string
  state: () => State
  lookup: LyricsLookup
  send: (command: Command) => Promise<string>
  closed: () => void
}

// Keep the gap around the card clickable in other apps. Both surfaces share
// one selected session and neither gets access to the main player bridge.
export function musicIsland(source: Source, display: Display) {
  let card: BrowserWindow | undefined
  let portrait = false,
    docked = false
  let beforeFocus: Rectangle | undefined
  let placement: { requested: Rectangle; actual: Rectangle } | undefined
  let moveTimer: NodeJS.Timeout | undefined
  let recovery: NodeJS.Timeout | undefined
  let recoverySoon: NodeJS.Timeout | undefined
  let switching: NodeJS.Timeout | undefined
  let unwatch: (() => void) | undefined
  let metricsTimer: NodeJS.Timeout | undefined
  let restoring = false
  let locked = false,
    suspended = false
  const windows = process.platform === 'win32'
  const inactive = () => disposed || locked || suspended
  let bar: { display: number; height: number; expires: number } | undefined
  let external: ReturnType<typeof islandMedia> | undefined
  let externalPrefs = ''
  let dragStartY: number | undefined
  let disposed = false
  const ready = new Set<BrowserWindow>()
  const deferredFocus = new Set<BrowserWindow>()
  const strip = create('island', islandBounds(display, false))
  const monitor = () => screen.getDisplayMatching(strip.getBounds())
  function reserved(d: Display) {
    if (!windows || backgroundTest) return 0
    if (!bar || d.id !== bar.display || performance.now() >= bar.expires) {
      const height = autoHideHeight(strip, d.scaleFactor)
      bar = { display: d.id, height, expires: performance.now() + 3000 }
    }
    return bar.height
  }
  function canDock() {
    if (!windows) return false
    const d = monitor()
    return taskbarRoom(d) >= islandSize.height || reserved(d) > 0
  }
  function dialogScene(s: State) {
    // An external session must not expose the main player's cover.
    return s.materialActive
      ? undefined
      : sceneSource(s, windowTheme(s), 'dialog', external ? undefined : active(s)?.cover)
  }
  function snapshot() {
    const s = source.state()
    const base = islandSnapshot(s)
    return { ...(external?.snapshot(base) || base), dialog: dialogScene(s) }
  }
  function update() {
    const view = snapshot()
    externalPrefs = external ? JSON.stringify([view.prefs, view.dialog]) : ''
    for (const w of ready) w.webContents.send('island-state', view)
  }
  function recover() {
    if (
      inactive() ||
      metricsTimer ||
      dragStartY !== undefined ||
      beforeFocus ||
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
    if (!docked) return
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
  function foregroundChanged() {
    if (inactive() || !docked || beforeFocus) return
    // Explorer can raise its own taskbar several frames after Win+D without
    // moving the strip or removing WS_EX_TOPMOST. Check just this transition.
    clearInterval(switching)
    recoverSoon()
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
    if (windows && !inactive() && !recovery) recovery = setInterval(recover, 250)
  }
  function setDocked(next: boolean) {
    docked = next
    if (docked && !backgroundTest) {
      unwatch ??= watchIslandForeground(foregroundChanged)
    } else {
      unwatch?.()
      unwatch = undefined
      clearInterval(switching)
      switching = undefined
    }
  }
  function stopRecovery() {
    clearInterval(recovery)
    clearInterval(switching)
    switching = undefined
    clearTimeout(recoverySoon)
    clearTimeout(metricsTimer)
    clearTimeout(moveTimer)
    recovery = recoverySoon = metricsTimer = moveTimer = undefined
    dragStartY = undefined
  }
  function metricsChanged() {
    if (inactive() || metricsTimer) return
    // Keep the first deadline so a long burst cannot starve recovery.
    metricsTimer = setTimeout(() => {
      metricsTimer = undefined
      if (inactive() || strip.isDestroyed()) return
      bar = undefined
      reposition()
      recover()
      // Let Windows choose the foreground window before accepting keyboard focus again.
      for (const w of deferredFocus) blockIslandActivation(w, false)
      deferredFocus.clear()
    }, 140)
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
  function lock() {
    locked = true
    pauseForDesktopSwitch()
  }
  function suspend() {
    suspended = true
    pauseForDesktopSwitch()
  }
  function unlock() {
    locked = false
    startRecovery()
    metricsChanged()
  }
  function resume() {
    suspended = false
    startRecovery()
    metricsChanged()
  }

  function layout() {
    const info: IslandLayout = {
      expanded: !!card,
      portrait,
      focus: !!beforeFocus,
      docked,
      windows,
      autoHide: windows && reserved(monitor()) > 0,
      canDock: docked || canDock(),
      multi: screen.getAllDisplays().length > 1
    }
    for (const w of ready) w.webContents.send('island-layout', info)
  }
  function placeCard(requested = cardBounds(monitor().workArea, strip.getBounds(), portrait)) {
    if (!card || beforeFocus || inactive()) return
    if (
      placement &&
      sameBounds(requested, placement.requested) &&
      sameBounds(card.getBounds(), placement.actual)
    )
      return
    card.setBounds(requested)
    placement = { requested, actual: card.getBounds() }
  }
  function sameBounds(a: Rectangle, b: Rectangle) {
    return (
      Math.abs(a.x - b.x) <= 1 &&
      Math.abs(a.y - b.y) <= 1 &&
      Math.abs(a.width - b.width) <= 1 &&
      Math.abs(a.height - b.height) <= 1
    )
  }
  function restore() {
    if (!card || !beforeFocus) return
    const area = screen.getDisplayMatching(beforeFocus).workArea
    const saved = beforeFocus
    beforeFocus = undefined
    placeCard(fitWindow(saved, area, [area], 1, 1))
    recoverSoon()
    layout()
  }
  function reposition() {
    const d = monitor()
    const b = strip.getBounds()
    const height = reserved(d)
    const area = { ...d.workArea, height: d.workArea.height - Math.max(0, height - taskbarRoom(d)) }
    const next = docked
      ? islandBounds(d, true, b.x, height)
      : fitWindow({ ...b, ...islandSize }, area, [area], 1, 1)!
    const moved = !sameBounds(b, next)
    if (moved) strip.setBounds(next)
    if (beforeFocus && card) {
      const bounds = card.getBounds()
      const screenBounds = screen.getDisplayMatching(bounds).bounds
      if (!sameBounds(bounds, screenBounds)) card.setBounds(screenBounds)
    } else if (card) {
      const actual = card.getBounds()
      if (moved || !sameBounds(actual, fitWindow(actual, area, [area], 1, 1)!)) placeCard()
    }
    layout()
  }
  function collapse(returnFocus = false) {
    const previous = card
    card = undefined
    placement = undefined
    beforeFocus = undefined
    if (previous) {
      ready.delete(previous)
      if (!previous.isDestroyed()) previous.destroy()
    }
    if (!disposed) {
      layout()
      if (returnFocus && !inactive()) present(strip, 'focus')
      else recoverSoon()
    }
  }
  function close() {
    if (disposed) return
    disposed = true
    external?.close()
    stopRecovery()
    setDocked(false)
    deferredFocus.clear()
    powerMonitor.off('lock-screen', lock)
    powerMonitor.off('suspend', suspend)
    powerMonitor.off('resume', resume)
    powerMonitor.off('unlock-screen', unlock)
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
        const requested = cardBounds(monitor().workArea, strip.getBounds(), portrait)
        card = create('island-card', requested)
        placement = { requested, actual: card.getBounds() }
        return layout()
      }
      case 'collapse':
        return collapse(true)
      case 'close':
        return close()
      case 'portrait':
        if (!card || beforeFocus) return
        portrait = !portrait
        placeCard()
        return layout()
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
        card.setBounds(screen.getDisplayMatching(beforeFocus).bounds)
        return layout()
      }
      case 'display': {
        if (!card || !beforeFocus) return
        const displays = screen.getAllDisplays()
        const id = screen.getDisplayMatching(card.getBounds()).id
        const index = displays.findIndex((d) => d.id === id)
        if (displays.length > 1) card.setBounds(displays[(index + 1) % displays.length].bounds)
        return
      }
      case 'dock': {
        if (beforeFocus || (!docked && !canDock())) return
        setDocked(!docked)
        const d = monitor()
        strip.setBounds(islandBounds(d, docked, strip.getBounds().x, reserved(d)))
        recoverSoon()
        placeCard()
        return layout()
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
  function create(role: 'island' | 'island-card', bounds: Rectangle) {
    const url = source.url + '#' + role
    const fromStrip = role === 'island-card' && strip.isFocused()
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
        partition: displayPartition,
        preload: source.preload,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    if (!backgroundTest && windows) {
      w.setAlwaysOnTop(true, 'pop-up-menu')
      // Explorer can lower a window without an Electron move/visibility
      // event. Defer work until after the native Z-order change completes.
      w.hookWindowMessage(0x0047, () => {
        // WM_WINDOWPOSCHANGED
        if (ready.has(w)) recoverSoon()
      })
    }
    attachHintRegions(w)
    const web = w.webContents
    web.setWindowOpenHandler(() => ({ action: 'deny' }))
    web.on('will-navigate', (e) => e.preventDefault())
    web.on('will-attach-webview', (e) => e.preventDefault())
    web.ipc.on('island-action', (e, action: IslandAction, session?: number, time?: number) => {
      if (
        disposed ||
        e.sender !== web ||
        !e.senderFrame ||
        e.senderFrame !== web.mainFrame ||
        e.senderFrame.url !== url ||
        !islandActions.includes(action) ||
        (role === 'island-card' && card !== w) ||
        ((action === 'source' || action === 'online') &&
          (role !== 'island-card' || process.platform !== 'win32')) ||
        (action === 'source'
          ? !Number.isSafeInteger(time) || time! < -1 || time! > 2147483647
          : action === 'seek'
            ? !Number.isFinite(time)
            : time !== undefined)
      )
        return
      if (action === 'ready') {
        const first = !ready.has(w)
        ready.add(w)
        if (first && role === 'island') {
          const d = monitor()
          if (reserved(d)) strip.setBounds(islandBounds(d, false, strip.getBounds().x, reserved(d)))
          startRecovery()
        }
        layout()
        web.send('island-state', snapshot())
        if (!first || inactive()) return
        // The user might already have switched applications while the
        // renderer loaded. Respect fullscreen before the very first show.
        if (windows && !backgroundTest && (role === 'island' || (fromStrip && !strip.isFocused())))
          recover()
        else present(w, role === 'island' ? 'inactive' : 'focus')
      } else if (ready.has(w) && session === (external?.session ?? source.state().session)) {
        void act(action, time)?.catch(() => {
          if (ready.has(w)) web.send('island-state', snapshot())
        })
      }
    })
    const failed = () => {
      ready.delete(w)
      if (role === 'island') close()
      else if (card === w) collapse()
    }
    w.once('closed', failed)
    web.once('render-process-gone', failed)
    void w.loadURL(url).catch(failed)
    return w
  }
  function settleMove() {
    if (inactive()) return
    clearTimeout(moveTimer)
    moveTimer = setTimeout(() => {
      if (inactive()) return
      const start = dragStartY
      dragStartY = undefined
      const d = monitor()
      const y = strip.getBounds().y
      if (
        docked &&
        start !== undefined &&
        y < start &&
        y < islandBounds(d, true, strip.getBounds().x, reserved(d)).y - 5 &&
        canDock()
      ) {
        setDocked(false)
      }
      recover()
      placeCard()
      layout()
    }, 90)
  }
  strip.on('will-move', () => {
    if (inactive()) return
    dragStartY ??= strip.getBounds().y
    // Cancelled native drags need not emit 'move'. Always release the guard.
    settleMove()
  })
  strip.on('move', settleMove)
  strip.on('hide', recoverSoon)
  strip.on('blur', recoverSoon)
  strip.on('always-on-top-changed', recoverSoon)
  if (windows) {
    powerMonitor.on('lock-screen', lock)
    powerMonitor.on('suspend', suspend)
    powerMonitor.on('resume', resume)
    powerMonitor.on('unlock-screen', unlock)
  }
  screen.on('display-removed', metricsChanged)
  screen.on('display-added', metricsChanged)
  screen.on('display-metrics-changed', metricsChanged)

  return {
    close,
    broadcast(channel: string, value: unknown) {
      if (!ready.size) return
      const s = source.state()
      if (channel === 'state') {
        // Main-player state changes must not resend a Windows thumbnail and
        // lyric document, or interrupt a drag in the external session.
        if (external && externalPrefs === JSON.stringify([islandSnapshot(s).prefs, dialogScene(s)])) return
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
