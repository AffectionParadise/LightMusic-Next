import { systemPreferences, type BrowserWindow, type Rectangle } from 'electron'
import { correctPipFrame, pipLimits, pipRoundingLimit, restorePip, settlePip, type PipDisplay, type PipPlacement } from '../../core/videoPip'
import { motionPlan } from '../../shared/graphics'
import type { Command, Prefs } from '../../shared/model'
import { playerUI } from './displaySession'
import { followPlayerDesktop } from './virtualDesktop'
import { setFloatingPin, watchFloatingLayer } from './floatingLayers'
import { desktopPaused, matchingDisplay, watchWindowDisplays, windowDisplays } from './windowRecovery'
import { resizeMotion } from './resize'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { bindAuxiliaryBorder } from './windowBorder'

type Store = {
  prefs: () => Prefs
  read: () => PipPlacement | undefined
  write: (value?: PipPlacement) => void
}
const monitor = ({ id, workArea }: PipDisplay): PipDisplay => ({ id, workArea })
const same = (a: Rectangle, b: Rectangle) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
const still = (p: Prefs) => p.powerSave || motionPlan(p, systemPreferences.getAnimationSettings().prefersReducedMotion).overlays

const fitsPip = ({ workArea }: PipDisplay) => workArea.width >= 320 && workArea.height >= 180
// Windows 会先把 setBounds 请求钳到原生下限，再向外取整窗口和客户区。
// 屏幕接近逻辑最小尺寸时，须给末帧反向校正留出原生舍入余量。存盘、拖动和比例仍用原下限。
function nativeLimits(area: Rectangle, aspect: number) {
  const limits = pipLimits(area, aspect)
  if (process.platform !== 'win32') return limits
  return {
    ...limits,
    minWidth: Math.min(limits.minWidth, area.width - pipRoundingLimit),
    minHeight: Math.min(limits.minHeight, area.height - pipRoundingLimit)
  }
}

function layout(main: BrowserWindow, aspect: number, store: Store, saved?: PipPlacement) {
  const usable = windowDisplays().filter(fitsPip)
  const fallback = matchingDisplay(main.isMinimized() ? main.getNormalBounds() : main.getBounds(), usable)
  if (!fallback) return
  return restorePip(usable.map(monitor), monitor(fallback),
    aspect, store.prefs().pipLock, saved)
}

function manage(win: BrowserWindow, main: BrowserWindow, store: Store, initial: PipPlacement, aspect: number) {
  // 请求的 DIP 几何与系统向外舍入的矩形分开，反复重开时回填后者会让 125% 缩放的窗口变大。
  let base = initial
  let detached: PipPlacement | undefined
  let restored: Rectangle | undefined
  let known = win.getBounds()
  let lastMove: Rectangle | undefined
  let applying = false
  let settling: NodeJS.Timeout | undefined
  let dragging = false
  let presented = false
  followPlayerDesktop(win)
  watchFloatingLayer(win, () => presented)
  const adjustment = (area: Rectangle, target: Rectangle, request = target) =>
    correctPipFrame(area, target, known, process.platform === 'win32' ? win.getContentBounds() : known, request)
  const draw = (bounds: Rectangle, area = base.display.workArea) => {
    applying = true
    try {
      let request = bounds
      // 移动 1 DIP 可能改变另一条边的物理像素舍入。只在末帧同步复核，不启动第二段动画。
      for (let pass = 0; pass < 3; pass++) {
        win.setBounds(request)
        known = win.getBounds()
        if (motion.active() || pass === 2) break
        const next = adjustment(area, bounds, request)
        if (!next || same(next, bounds)) break
        request = next
      }
    } finally {
      applying = false
    }
  }
  const motion = resizeMotion(win, draw)
  const save = () => {
    if (!detached && store.prefs().rememberPip) store.write(base)
  }
  const lock = (display = base.display) => {
    const { minWidth, minHeight, ratio } = nativeLimits(display.workArea, aspect)
    win.setMinimumSize(minWidth, minHeight)
    win.setAspectRatio(store.prefs().pipLock ? ratio : 0)
  }
  lock()
  // Windows 构造窗口时对非客户区采用不同舍入规则，首次显示前沿用后续移动的边界设置路径。
  if (!same(known, base.bounds) || adjustment(base.display.workArea, base.bounds)) draw(base.bounds)
  const hold = () => {
    clearTimeout(settling)
    motion.stop()
    lastMove = undefined
    dragging = false
  }
  const recover = (final: boolean) => {
    // 扩展坞断连可能远超稳定计时器期限，仅在备用屏幕上主动移动才替换偏好。
    const preferred = detached ?? base
    const next = layout(main, aspect, store, preferred)
    if (!next) return recovery.changed()
    if (final) {
      // 原屏重连后也可能暂时只上报低分辨率，不能把受限尺寸当成用户缩放。
      const constrained = preferred.bounds.width > next.display.workArea.width ||
        preferred.bounds.height > next.display.workArea.height
      detached = next.display.id === preferred.display.id && !constrained ? undefined : preferred
      base = next
      restored = next.bounds
    }
    lock(next.display)
    // 首次恢复时 base 仍保留原屏偏好，校正必须使用本轮实际落点的工作区。
    draw(next.bounds, next.display.workArea)
    if (presented) {
      setFloatingPin(win, true)
      if (!win.isVisible()) present(win, 'inactive')
      win.webContents.invalidate()
    }
    if (final) save()
  }
  const recovery = watchWindowDisplays(win, hold, recover, fitsPip)
  function settle(flush = false) {
    clearTimeout(settling)
    if (recovery.busy() || motion.active()) return
    const actual = win.isDestroyed() ? lastMove : win.getBounds()
    lastMove = undefined
    if (!actual || same(actual, known)) return
    // X11 的原生尺寸回报可能晚于最后一次重排。不能因舍入差异触发吸附并覆盖断开前的屏幕。
    if (restored && Math.abs(actual.x - restored.x) <= 2 && Math.abs(actual.y - restored.y) <= 2 &&
        Math.abs(actual.width - restored.width) <= 2 && Math.abs(actual.height - restored.height) <= 2) {
      known = actual
      if (!flush && adjustment(base.display.workArea, restored)) draw(restored)
      return
    }
    restored = undefined
    const current = matchingDisplay(actual, windowDisplays().filter(fitsPip))
    if (!current) {
      if (!flush) recovery.changed()
      return
    }
    const display = monitor(current)
    const area = display.workArea
    const box = { ...actual }
    // 目标 DPI 生效前 Windows 可能先按旧比例报告移动，跨屏时保持逻辑尺寸。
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
    if (!same(box, bounds) || crossed || adjustment(area, bounds)) {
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
    restored = undefined
    recovery.cancel()
    hold()
    // Windows 报告原生移动或缩放循环的实际结束，其他平台可能只有连续移动或尺寸通知。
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
    // 打开方关闭 WindowProxy 可能跳过原生关闭事件。即使与防抖或会话结束重合，也要保留最终移动。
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
    const next = layout(main, aspect, store, base)
    if (!next) return recovery.changed()
    base = next
    restored = next.bounds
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

// 主框架仅为当前视频开放一个命名空窗，不加载应用预加载脚本。控件和视频画面由打开方挂载。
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
    if (!placement) return { action: 'deny' }
    const { minWidth, minHeight } = nativeLimits(placement.display.workArea, token.aspect)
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
    bindAuxiliaryBorder(win, 'system')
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
    // 渲染端初始化失败时不得遗留隐藏孤窗。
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
