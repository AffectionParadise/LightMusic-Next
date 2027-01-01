import { createIslandPlayback } from './islandPlayback'
import type { BrowserWindow, Display, Rectangle } from 'electron'
import { desktopPaused, matchingDisplay } from './windowRecovery'
import { watchIslandRecovery } from './islandRecovery'
import type { LyricsLookup } from './islandMedia'
import {
  autoHideHeight,
  currentForeground,
  trackPopup
} from './islandTaskbar'
import { islandBounds, islandMenuBounds } from '../../core/island'
import { islandDisplays, IslandLayoutManager } from './islandLayout'
import { moveSchema, type IslandMemory } from './islandMemory'
import type { Surface } from '../../core/islandPlacement'
import type { IslandMove, IslandSetting } from '../../shared/island'
import type { IslandAction, IslandLayout } from '../../shared/island'
import type { Command, State } from '../../shared/model'
import type { VisitCredit } from '../../shared/trackCredits'
import { createIslandBounds, createIslandWindow, sameBounds, type IslandRole } from './islandWindow'
import { backgroundTest, present } from './testWindow'
import { attachHintRegions } from './hintRegions'
import { acceptsIslandAction } from './islandProtocol'

type Source = {
  memory: IslandMemory
  home: () => Display
  url: string
  preload: string
  state: () => State
  lookup: LyricsLookup
  send: (command: Command) => Promise<string>
  visit: VisitCredit
  permission: (online: boolean | undefined) => void
  closed: () => void
}

// 卡片周围间隙允许点击其他应用。两个界面共用所选会话，均无法访问主播放器桥接。
export function musicIsland(source: Source) {
  let card: BrowserWindow | undefined
  const manager = new IslandLayoutManager(source.memory, source.home, reserved)
  let docked = false
  let popup: BrowserWindow | undefined
  let menuAbove = false
  let menuPointer = false
  let origin: BrowserWindow | undefined
  let moving: BrowserWindow | undefined
  let noticeTimer: NodeJS.Timeout | undefined
  const lastIds = new WeakMap<BrowserWindow, number>()
  let beforeFocus: Rectangle | undefined
  let focusDisplay: number | undefined
  const windows = process.platform === 'win32'
  const inactive = () => disposed || desktopPaused()
  let bar: { display: number; height: number; expires: number } | undefined
  let disposed = false
  const ready = new Set<BrowserWindow>()
  const playback = createIslandPlayback(source, (event, value) => {
    for (const w of ready) {
      if (!disposed && !w.isDestroyed() && !w.webContents.isDestroyed()) w.webContents.send(event, value)
    }
  })
  let initialized = false
  const initial = manager.solve(false)?.strip || islandBounds(source.home(), false)
  const strip = create('island', initial)
  initialized = true
  const bounds = createIslandBounds(strip, initial, currentSurface, w => {
    const move = manager.move
    return move?.active && w === moving && !move.keyboard && !move.dock ? move.display : undefined
  })
  const { box } = bounds
  function reserved(d: Display) {
    if (!initialized || !windows || backgroundTest || strip.isDestroyed()) return 0
    if (!bar || d.id !== bar.display || performance.now() >= bar.expires) {
      const height = autoHideHeight(strip, d.scaleFactor)
      bar = { display: d.id, height, expires: performance.now() + 3000 }
    }
    return bar.height
  }
  const recovery = watchIslandRecovery(strip, {
    ready,
    card: () => card,
    moving: () => !!manager.move,
    docked: () => docked && !beforeFocus,
    interrupt() {
      cancelMove()
      dismiss(false)
    },
    alignDock() {
      const b = strip.getBounds()
      const d = matchingDisplay(b, islandDisplays())
      if (!d) return
      const target = islandBounds(d, true, b.x, reserved(d))
      if (Math.abs(target.y - b.y) > 1 || Math.abs(target.x - b.x) > 1) reposition()
    },
    restoreLayout() {
      bar = undefined
      reposition()
    }
  })
  const { recoverSoon } = recovery

  const published = new WeakMap<BrowserWindow, string>()
  function layout() {
    if (disposed) return
    const displays = islandDisplays()
    if (!displays.length) return
    const info = {
      expanded: !!card,
      portrait: manager.portrait,
      focus: !!beforeFocus,
      docked,
      windows,
      multi: displays.length > 1
    }
    for (const w of ready) {
      const role = (w === popup ? origin : w) === strip ? 'strip' : 'card'
      const data: IslandLayout = {
        ...info,
        ...manager.info(role, displays),
        positionOpen: w === origin,
        ...(w === popup ? { menu: role, menuAbove, menuPointer } : {})
      }
      const key = JSON.stringify(data)
      if (published.get(w) !== key && !w.isDestroyed() && !w.webContents.isDestroyed()) {
        published.set(w, key)
        w.webContents.send('island-layout', data)
      }
    }
  }
  // 原生定位返回前可能处理消息并关闭窗口。立即终止本轮，避免读取失效 HWND 或发布过期位置。
  function currentSurface(w: BrowserWindow) {
    return !inactive() && !w.isDestroyed() && (w === strip || w === card)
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
    if (!bounds.apply(strip, result.strip)) return
    if (docked && !result.docked) recovery.stopSwitching()
    docked = result.docked
    if (beforeFocus && card) {
      const bounds = card.getBounds()
      const displays = islandDisplays()
      const screenBounds = (displays.find(d => d.id === focusDisplay) ?? matchingDisplay(bounds, displays))?.bounds
      if (!screenBounds) return
      if (!sameBounds(bounds, screenBounds)) card.setBounds(screenBounds)
    } else if (card && result.card) {
      if (!bounds.apply(card, result.card)) return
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
    // 设置页只能撤销，重复点击或连接切换后不得把新连接的许可打开。
    if (action === 'revokeOnline') {
      if (playback.snapshot().media?.online) playback.act('online')
      return
    }
    dismiss(false)
    cancelMove()
    if (['find', 'reset', 'undo', 'return'].includes(action)) beforeFocus = undefined
    manager.setting(action, !!card)
    reposition()
    recoverSoon()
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
    if (c.kind === 'lyrics') {
      // 仅当前菜单能修改这些偏好。保留菜单焦点，按常规设置广播更新条带、卡片及主窗口。
      if (menu && windows)
        void source.send({ type: 'settings', patch: c.patch }).catch(() => {
          if (popup === w && !w.isDestroyed()) w.webContents.send('island-state', playback.snapshot())
        })
      return
    }
    if (c.kind === 'menu') {
      if (menu || beforeFocus || manager.move) return
      if (w === origin && c.anchor?.height) return dismiss()
      dismiss(false)
      const b = box(w)
      const displays = islandDisplays()
      const area = matchingDisplay(b, displays)?.workArea
      if (!area) return
      const info = manager.info(role, displays)
      const rows =
        4 +
        Number(windows) +
        Number(!!card) +
        Number(info.canDock) +
        (info.displays.length > 1 ? info.displays.length : 0) +
        Number(info.undo) +
        Number(info.back) +
        (info.found ? 2 : 0)
      const requested = islandMenuBounds(area, b, rows, c.anchor, windows && source.state().prefs.islandLyricOnly)
      menuAbove = requested.above
      menuPointer = !!c.pointer
      origin = w
      popup = create('island-menu', requested.bounds)
      return
    }
    if (menu) {
      if ('id' in c) return
      // 勾选立即生效，保持菜单及其键盘焦点。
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
      if (c.id <= (lastIds.get(w) || 0) || manager.move || recovery.pending()) return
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
    playback.close()
    recovery.close()
    collapse()
    if (!strip.isDestroyed()) strip.destroy()
    source.closed()
  }
  function act(action: IslandAction, time?: number) {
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
        if (!bounds.remember(card, requested)) return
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
        if (!card || !currentSurface(card)) return
        if (beforeFocus) return restore()
        // 分数 DPI 会将原生边缘向外舍入，反复应用 getBounds() 会让卡片逐次增大。
        // 保留请求尺寸及用户拖动增量。
        const current = box(card)
        const display = matchingDisplay(current, islandDisplays())
        if (!display) return
        beforeFocus = current
        focusDisplay = display.id
        card.setBounds(display.bounds)
        return layout()
      }
      case 'display': {
        if (!card || !beforeFocus) return
        const displays = islandDisplays()
        const id = matchingDisplay(card.getBounds(), displays)?.id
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
        const origin = card
        if (!origin || time == null || manager.move) return
        return playback.visitArtist(time, target => {
          if (disposed || card !== origin || origin.isDestroyed() || manager.move) return
          collapse()
          if (!disposed) source.visit(target)
        })
      }
      case 'main':
        if (card) collapse()
        return source.send({ type: 'main' })
      default:
        return playback.act(action, time)
    }
  }
  function create(role: IslandRole, bounds: Rectangle) {
    const url = source.url + '#' + role
    const fromStrip = role === 'island-card' && strip.isFocused()
    let opener = role === 'island' || backgroundTest ? undefined : currentForeground()
    const w = createIslandWindow(role, bounds, source.preload, (win) => {
      if (ready.has(win)) recoverSoon()
    })
    if (role === 'island-menu' && !backgroundTest) trackPopup(w, () => {
      if (popup === w) dismiss(false)
    })
    attachHintRegions(w, () => moving === w && !manager.move?.keyboard)
    const web = w.webContents
    const current = () => !disposed && !w.isDestroyed() && !web.isDestroyed() &&
      (role === 'island-menu' ? popup === w : role === 'island-card' ? card === w : strip === w)
    w.on('blur', () => {
      if (w === popup) dismiss(false)
      else if (w === moving && manager.move?.keyboard) {
        cancelMove()
        reposition()
      }
    })
    web.ipc.on(
      'island-action',
      (e, action: IslandAction | 'position', session?: unknown, time?: number) => {
        if (
          !current() ||
          e.sender !== web ||
          !e.senderFrame ||
          e.senderFrame !== web.mainFrame ||
          e.senderFrame.url !== url
        )
          return
        if (action === 'position') {
          if (time !== undefined) return
          const data = moveSchema.safeParse(session)
          if (data.success) position(w, data.data)
          return
        }
        if (!acceptsIslandAction(role, action, time)) return
        if (action === 'ready') {
          const first = !ready.has(w)
          published.delete(w)
          ready.add(w)
          if (first && role === 'island') {
            reposition()
            if (disposed || w.isDestroyed()) return
            recovery.start()
          }
          layout()
          if (!current() || !ready.has(w)) return
          web.send('island-state', playback.snapshot())
          if (!first || inactive()) return
          // 渲染加载期间用户可能已切换应用，首次显示前就要检查全屏状态。
          const stale = opener !== undefined && opener !== currentForeground()
          opener = undefined
          if (role === 'island-menu' && stale) return dismiss(false)
          if (windows && !backgroundTest && (role === 'island' || stale || (fromStrip && !strip.isFocused())))
            recovery.recover()
          else present(w, role === 'island' ? 'inactive' : 'focus')
        } else if (ready.has(w) && playback.accepts(action, session)) {
          if (manager.move && ['expand', 'portrait', 'focus', 'dock', 'quieter', 'louder'].includes(action))
            return
          void act(action, time)?.catch(() => {
            if (current() && ready.has(w)) web.send('island-state', playback.snapshot())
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
    // 隐藏条带即使已正确调整尺寸，showInactive 仍可能重新套用主屏最小跟踪高度。显示时同步修正，
    // 不移动、激活或保存窗口。
    strip.on('show', () => {
      if (!manager.move) bounds.correct()
    })
  }

  return {
    close,
    setting,
    layout,
    broadcast(channel: string, value: unknown) {
      if (ready.size) playback.broadcast(channel, value)
    }
  }
}
