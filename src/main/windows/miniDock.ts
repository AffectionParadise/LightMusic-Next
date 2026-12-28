import { type BrowserWindow, screen } from 'electron'
import type { Prefs } from '../../shared/model'
import {
  miniFrame,
  miniShape,
  miniContains,
  miniCornerRadius,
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
  // 逻辑动画帧与系统边界分开维护。分数缩放时 Windows 对边界向外舍入，并在移动和缩放事件中使用该值。
  let requested = base,
    known = base,
    applying = false,
    userWidth: number | undefined,
    settle: NodeJS.Timeout | undefined,
    motion: NodeJS.Timeout | undefined
  // Windows 下 HWND 增高时，Chromium 帧间可能露出未绘制的底边。保持底层窗口静止，逐步显示其区域。
  let backing: Rect | undefined
  let revision = 0
  let repaint: number | undefined
  let pending: { start: () => void; timeout: NodeJS.Timeout } | undefined
  // 透明边缘由 Chromium 抗锯齿绘制，不透明窗口的轮廓与命中检测均依赖原生区域。
  const opaque = surface?.transparent === false
  const roundClient = surface && clientCorners(w, surface.transparent ? 'transparentMini' : 'mini')
  const nativeCorners = opaque && (!!roundClient || process.platform === 'linux')
  const radius = () => miniCornerRadius(prefs().corners)
  function clip({ width, height }: Rect) {
    if (opaque && roundClient) {
      const scale = screen.getDisplayMatching(w.getBounds()).scaleFactor
      roundClient(radius() * scale, false, Math.round(height * scale))
    } else w.setShape(miniShape(width, height, radius()))
  }
  let shaped: { width: number; height: number } | undefined
  function syncCorners(force = false) {
    if (backing || (!nativeCorners && !roundClient) || w.isDestroyed() || w.isMinimized()) return
    const bounds = w.getBounds()
    if (roundClient) {
      roundClient(radius() * screen.getDisplayMatching(bounds).scaleFactor, force)
    } else if (force || shaped?.width !== bounds.width || shaped.height !== bounds.height) {
      shaped = bounds
      clip(bounds)
    }
  }
  if (nativeCorners || roundClient) {
    // SetWindowRgn 同步发送位置通知，等 Windows 处理完当前缩放消息再更新命中区域。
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
    // 裁剪画面切到最终尺寸后主动请求新帧，即使播放器暂停且没有其他重绘触发条件。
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
    // 部分平台在 setBounds 内报告舍入后的尺寸变化，不能当作用户拖动并取消当前动画。
    applying = true
    try {
      w.setBounds(b)
      known = w.getBounds()
    } finally {
      applying = false
    }
  }
  // 临时切换偏移仅作用于逻辑边界，防止停靠位置和已存宽度累积屏幕舍入误差。
  function shift(dy?: number) {
    if (w.isDestroyed()) return
    // 即使瞬时交接也会在完成时调用 shift()。屏幕变化期间部分系统接受 show() 却未实际显示窗口。
    if (dy === undefined && !w.isVisible() && !w.isMinimized() && surface?.active?.()) recovery?.changed()
    if (offset === dy) return
    offset = dy
    last = Date.now()
    if (progress) reset()
    else place(backing ?? requested)
    if (dy === undefined) verify()
  }
  function constrain(height: number) {
    // Windows 应用更小上限时可能同步改变尺寸。
    applying = true
    try {
      w.setMaximumSize(640, height)
    } finally {
      applying = false
    }
  }
  function move(b: Rect) {
    if (w.isDestroyed()) return
    // 整像素吸附可使相邻帧相同。
    if (resize.active() && equal(requested, b)) return
    requested = b
    if (backing && resize.active()) return clip(b)
    // 定位前先应用最终约束，Windows 下事后更改可能在底部多留一个物理像素。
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
    // 反向从可见边缘开始，即使完整画面更大。
    backing ??= requested
    if (target.height <= backing.height && !pending) return start()
    resize.stop()
    cancelPending()
    clip(requested)
    // 第二次请求可能早于首次合成确认，底层画面不能缩至当前可见边缘以内。
    if (target.height > backing.height) {
      backing = target
      place(backing)
    }
    // 隐藏或停滞的渲染端可能不再调度下一动画帧。
    pending = { start, timeout: setTimeout(start, 120) }
    w.webContents.send('mini-frame', ++revision)
  }
  function panel(value: MiniPanel | null, count = 0) {
    if (w.isDestroyed()) return
    // 点击可能早于原生移动或缩放稳定，须在抽屉仍沿用旧方向时记录该帧。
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
  // 临时断连时记住最后选定的屏幕，备用屏幕只供安全安置，不视作新选择。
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
  // 可见 HWND 仍可能在屏幕外或合成表面为空。仅切换后抽取少量透明度样本，不随播放计时检查。
  // 再次显示或开始拖动时丢弃旧回复。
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
      // 分数 DPI 下 Windows 可能再次向外舍入不可见缩放边距，应核对已绘制的客户区。
      const bounds = w.getContentBounds?.() ?? w.getBounds()
      const displays = screen.getAllDisplays()
      if (!displays.some(miniDisplayReady)) return recovery?.changed()
      const placed = miniVisible(bounds, displays) &&
        Math.abs(bounds.width - requested.width) <= 2 && Math.abs(bounds.height - requested.height) <= 2
      let ok = placed
      if (ok && surface.transparent) {
        // 显卡驱动重置可能使回读无限等待，替换底层窗口前取消本轮任务。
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
    // 用户仅可调整宽度。HWND 高度向外舍入不能让向上展开的条带每次拖动都下移 1 DIP。
    const drawer = above ? requested.height - base.height : 0
    const rect = { ...bounds, y: bounds.y + drawer, height: base.height }
    const display = screen.getDisplayMatching(rect)
    const area = display.workArea
    if (recovery && (!miniDisplayReady(display) || !intersects(area, rect))) {
      recovery.changed()
      return false
    }
    detached = undefined
    // 明确缩放优先于 WM_DPICHANGED 期间的暂时宽度。单独移动须保留已存逻辑宽度。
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
    // 拖动可能中断等待合成帧。布局提交新宽度前保留可见裁剪区，避免整个抽屉闪现。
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
    // 系统可能在无用户移动事件且屏幕未变时将收起的窗口移回工作区，仅修复这种回弹。
    if (progress === 1 && Math.abs(visible.x - base.x) <= 2 && Math.abs(visible.y - base.y) <= 2 &&
        !equal(known, w.getBounds())) {
      move(requested)
      hover = 0
      return
    }
    if (miniContains(visible, cursor, radius())) {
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
  // 用户主动拖动优先于延迟的系统恢复操作。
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
  // 最小化或贴边隐藏的窗口可能在另一工作区恢复且不触发显示事件。先露出条带再恢复自动隐藏。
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
    refreshCorners() {
      if (w.isDestroyed() || w.isMinimized()) return
      // 展开期间窗口可能高于实际可见区域，保持当前帧的裁切和动画方向。
      if (backing) clip(requested)
      else syncCorners(true)
    },
    panel, shift, transparent: surface?.transparent
  }
}
