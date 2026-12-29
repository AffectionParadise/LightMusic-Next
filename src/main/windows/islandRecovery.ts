import { screen, type BrowserWindow } from 'electron'
import { islandWindowPolicy } from '../../core/islandPolicy'
import { blockIslandActivation, restoreTaskbarLayer, watchIslandForeground } from './islandTaskbar'
import { backgroundTest, present } from './testWindow'
import { desktopPaused, usableDisplay, watchDesktopPower } from './windowRecovery'

type IslandSurfaces = {
  ready: ReadonlySet<BrowserWindow>
  card: () => BrowserWindow | undefined
  moving: () => boolean
  docked: () => boolean
  interrupt: () => void
  alignDock: () => void
  restoreLayout: () => void
}

// 条带和卡片共用一次桌面恢复。条带关闭后，旧的前台回调不得再启动轮询或恢复焦点。
export function watchIslandRecovery(
  strip: BrowserWindow,
  surfaces: IslandSurfaces,
  platform: NodeJS.Platform = process.platform
) {
  const windows = platform === 'win32'
  const { ready } = surfaces
  const deferredFocus = new WeakSet<BrowserWindow>()
  let closed = false
  let epoch = 0
  let restoring = false
  let recovery: NodeJS.Timeout | undefined
  let recoverySoon: NodeJS.Timeout | undefined
  let switching: NodeJS.Timeout | undefined
  let metricsTimer: NodeJS.Timeout | undefined
  let settleTimer: NodeJS.Timeout | undefined
  let unwatch: (() => void) | undefined

  const inactive = () => closed || desktopPaused() || strip.isDestroyed()
  function recover() {
    if (inactive() || restoring || metricsTimer || surfaces.moving() || !ready.has(strip)) return
    if (windows && !backgroundTest) {
      restoring = true
      try {
        const available = restoreTaskbarLayer(strip)
        const card = surfaces.card()
        if (!inactive() && card && ready.has(card)) restoreTaskbarLayer(card)
        if (!available) return
      } finally {
        restoring = false
      }
    }
    if (!inactive() && surfaces.docked()) surfaces.alignDock()
  }
  function recoverSoon() {
    if (!windows || inactive() || restoring || recoverySoon) return
    // 等待 Windows 完成当前激活或可见性变更。
    recoverySoon = setTimeout(() => {
      recoverySoon = undefined
      recover()
    }, 0)
  }
  function stopSwitching() {
    clearInterval(switching)
    switching = undefined
  }
  function foregroundChanged(activation: boolean, token: number) {
    if (token !== epoch || inactive()) return
    // 已退出原生回调，浮动条和独立卡片与停靠组件一样需要立即让出全屏。
    recover()
    if (token !== epoch || inactive() || !activation || !surfaces.docked()) return
    // 按 Win+D 数帧后，资源管理器可能再次抬高任务栏，仅检查此次过渡。
    stopSwitching()
    let remaining = 8
    switching = setInterval(() => {
      if (!--remaining) stopSwitching()
      recover()
    }, 16)
  }
  function start() {
    if (!windows || inactive() || recovery) return
    recovery = setInterval(recover, 250)
    const token = epoch
    if (!backgroundTest) unwatch = watchIslandForeground((active) => foregroundChanged(active, token))
  }
  function stop() {
    epoch++
    unwatch?.()
    unwatch = undefined
    clearInterval(recovery)
    stopSwitching()
    clearTimeout(recoverySoon)
    clearTimeout(metricsTimer)
    clearTimeout(settleTimer)
    recovery = recoverySoon = metricsTimer = settleTimer = undefined
    surfaces.interrupt()
  }
  function metricsChanged() {
    if (inactive() || metricsTimer) return
    const token = epoch
    clearTimeout(settleTimer)
    settleTimer = undefined
    // 保留首次截止时间，防止长时间密集事件无限推迟恢复。
    metricsTimer = setTimeout(() => {
      metricsTimer = undefined
      if (token !== epoch || inactive()) return
      if (!screen.getAllDisplays().some(usableDisplay)) return metricsChanged()
      reconcile()
      // 设置原生边界可同步触发关闭、锁屏或下一轮显示事件。
      if (token !== epoch || inactive() || metricsTimer) return
      settleTimer = setTimeout(reconcile, 900)
      // 让 Windows 先确定前台窗口，已关闭的卡片无需恢复焦点。
      for (const w of ready) {
        if (token !== epoch || inactive()) return
        if (deferredFocus.delete(w)) blockIslandActivation(w, false)
      }
    }, 140)
    surfaces.interrupt()
  }
  function reconcile() {
    if (inactive() || metricsTimer || surfaces.moving() || !screen.getAllDisplays().some(usableDisplay)) return
    surfaces.restoreLayout()
    for (const win of [strip, surfaces.card()]) {
      if (inactive()) return
      if (!win || win.isDestroyed() || !ready.has(win) || win.isMinimized()) continue
      // 专注模式保留全屏尺寸，但仍须让位于游戏。
      if (!windows || backgroundTest) {
        if (!backgroundTest && !win.isAlwaysOnTop()) win.setAlwaysOnTop(true, islandWindowPolicy(platform).level)
        if (!win.isVisible()) present(win, 'inactive')
      }
      win.webContents.invalidate()
    }
    recover()
  }
  const stopPower = watchDesktopPower({
    pause() {
      stop()
      for (const w of ready) {
        if (!w.isDestroyed() && w.isFocusable()) {
          deferredFocus.add(w)
          blockIslandActivation(w, true)
        }
      }
    },
    resume() {
      start()
      metricsChanged()
    }
  })
  screen.on('display-removed', metricsChanged)
  screen.on('display-added', metricsChanged)
  screen.on('display-metrics-changed', metricsChanged)

  function close() {
    if (closed) return
    closed = true
    stop()
    stopPower()
    screen.off('display-removed', metricsChanged)
    screen.off('display-added', metricsChanged)
    screen.off('display-metrics-changed', metricsChanged)
  }
  return { start, close, recover, recoverSoon, stopSwitching, pending: () => !!metricsTimer }
}
