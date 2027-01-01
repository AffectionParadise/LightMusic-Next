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
  intersects,
  type MiniAnchor
} from '../../core/mini'
import { miniSurfaceCheck } from './miniSurfaceCheck'
import { bindClientClip, clientCorners, watchClientSize } from './windowRegion'
import { resizeMotion } from './resize'
import { setFloatingPin, watchFloatingLayer } from './floatingLayers'
import { matchingDisplay, watchWindowDisplays, windowDisplays } from './windowRecovery'
import { present } from './testWindow'
import type { Rect } from '../../core/layout'

type MiniSurface = { transparent: boolean; fallback: () => Rect; failed: () => void; active?: () => boolean }

export function dock(w: BrowserWindow, prefs: () => Prefs, remember: (b: Rect, a: MiniAnchor) => void, surface?: MiniSurface) {
  if (surface) watchFloatingLayer(w, () => prefs().miniTop && !!surface.active?.(), 'player')
  // 系统的窗口匹配结果可能比屏幕枚举晚一拍，重新吸附和裁剪必须使用仍在线的工作区。
  const match = (rect: Rect) => matchingDisplay(rect, windowDisplays().filter(miniDisplayReady))
  let base = w.getBounds(),
    monitor = match(base),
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
  const publishSize = !opaque && roundClient ? bindClientClip(w, 'mini-client-size', () => syncCorners(true)) : undefined
  const nativeCorners = opaque && (!!roundClient || process.platform === 'linux')
  const radius = () => miniCornerRadius(prefs().corners)
  function clip({ width, height }: Rect) {
    if (opaque && roundClient) {
      const scale = match(w.getBounds())?.scaleFactor ?? monitor?.scaleFactor ?? 1
      roundClient(radius() * scale, false, Math.round(height * scale))
    } else w.setShape(miniShape(width, height, radius()))
  }
  let shaped: { width: number; height: number } | undefined
  function syncCorners(force = false) {
    if (backing || (!nativeCorners && !roundClient) || w.isDestroyed() || w.isMinimized()) return
    const bounds = w.getBounds()
    if (roundClient) {
      const display = match(bounds)
      if (display) {
        const curve = radius()
        const client = roundClient(curve * display.scaleFactor, force)
        publishSize?.(curve, display.scaleFactor, client)
      }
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
    watchClientSize(w, update)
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
  let aligned: { target: Rect; native: Rect } | undefined
  function place(b: Rect) {
    if (offset) b = { ...b, y: b.y + offset }
    // 主动隐藏和交接允许越过工作区。抽屉逐帧变化时复用不变轴的校正，避免每帧先向外跳再收回。
    const area = process.platform === 'win32' && !progress && offset === undefined ? monitor?.workArea : undefined
    const prior = area && aligned
    let native = { ...b }
    if (prior && prior.target.x === b.x && prior.target.width === b.width) native.x = prior.native.x
    if (prior && prior.target.y === b.y && prior.target.height === b.height) native.y = prior.native.y
    aligned = undefined
    known = w.getBounds()
    // 部分平台在 setBounds 内报告舍入后的尺寸变化，不能当作用户拖动并取消当前动画。
    applying = true
    try {
      for (let pass = 0; pass < 3; pass++) {
        if (!equal(known, native)) {
          w.setBounds(native)
          known = w.getBounds()
        }
        if (!area || pass === 2 || resize.active()) break
        const client = w.getContentBounds?.() ?? known
        // 条带高度和原生裁剪区固定，只平移舍入造成的越界，不改写停靠宽度或追逐迟到的旧屏坐标。
        const shift = (axis: 'x' | 'y', size: 'width' | 'height') => {
          const start = Math.min(known[axis], client[axis])
          const end = Math.max(known[axis] + known[size], client[axis] + client[size])
          const lo = area[axis] - start, hi = area[axis] + area[size] - end
          const delta = Math.max(lo, Math.min(hi, 0))
          return lo <= hi && Math.abs(delta) <= 3 ? delta : 0
        }
        const dx = shift('x', 'width'), dy = shift('y', 'height')
        if (!dx && !dy) break
        native = { ...native, x: native.x + dx, y: native.y + dy }
      }
      if (area) aligned = { target: b, native }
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
    if (dy === undefined) inspection.verify()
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
    const display = monitor
    if (!display) return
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
    const display = match(rect)
    if (!display) return recovery?.changed()
    monitor = display
    base = miniBounds(monitor.workArea, rect, prefs())
    layout(animate)
  }
  // 临时断连时记住最后选定的屏幕，备用屏幕只供安全安置，不视作新选择。
  let detached: { monitor: NonNullable<typeof monitor>; base: Rect } | undefined
  function hold() {
    aligned = undefined
    inspection.cancel()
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
    const displays = windowDisplays().filter(miniDisplayReady)
    if (!displays.length) return recovery?.changed()
    if (detached && displays.some((d) => d.id === detached?.monitor.id)) {
      base = detached.base
      monitor = detached.monitor
      detached = undefined
    } else if (monitor && !displays.some((d) => d.id === monitor?.id)) {
      detached ??= { monitor, base }
    }
    const rect = miniPlacement(base, displays, surface.fallback(), prefs(), monitor)
    resize.stop()
    clearClip()
    reset(rect, false)
    inspection.verify()
  }
  const inspection = miniSurfaceCheck(w, surface, {
    available: () => !recovery?.busy() && offset === undefined,
    stable: () => !resize.active() && !pending && !progress && !motion && !settle,
    geometry: () => ({ requested, above }),
    displaysChanged: () => recovery?.changed(),
    recenter: (displays) => {
      if (surface) reset(miniPlacement(undefined, displays, surface.fallback(), prefs()), false)
    }
  })
  function acceptBounds() {
    clearTimeout(settle)
    settle = undefined
    const bounds = w.getBounds()
    // 用户仅可调整宽度。HWND 高度向外舍入不能让向上展开的条带每次拖动都下移 1 DIP。
    const drawer = above ? requested.height - base.height : 0
    const rect = { ...bounds, y: bounds.y + drawer, height: base.height }
    const display = match(rect)
    if (!display || (recovery && !intersects(display.workArea, rect))) {
      recovery?.changed()
      return false
    }
    const area = display.workArea
    detached = undefined
    // 明确缩放优先于 WM_DPICHANGED 期间的暂时宽度。单独移动须保留已存逻辑宽度。
    if (userWidth !== undefined) rect.width = userWidth
    else if (display.scaleFactor !== monitor?.scaleFactor || Math.abs(rect.width - known.width) <= 2)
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
    inspection.cancel()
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
      inspection.verify()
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
    if (!monitor) return
    motion = setInterval(frame, miniFrameInterval(monitor.displayFrequency))
    frame()
  }
  const timer = setInterval(() => {
    if (
      w.isDestroyed() ||
      recovery?.busy() ||
      !w.isVisible() ||
      w.isMinimized() ||
      offset !== undefined ||
      inspection.pending() ||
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
    if (!monitor || screen.getAllDisplays().some((d) => d.id !== monitor?.id && intersects(hidden, d.bounds))) return
    slide(1)
  }, 80)
  // 用户主动拖动优先于延迟的系统恢复操作。
  const userMove = () => {
    if (applying || recovery?.paused()) return
    inspection.cancel()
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
    inspection.cancel()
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
    inspection.cancel()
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
