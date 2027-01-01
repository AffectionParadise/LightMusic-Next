import { createRequire } from 'node:module'
import { desktopPaused } from './windowRecovery'
import { coversOutput } from './fullscreenBounds'
import { onOtherDesktop, watchMenuDesktop } from './virtualDesktop'
import { app, screen, type BrowserWindow } from 'electron'

const requireNative = createRequire(import.meta.url)
const shellWindow = /^(?:Shell_(?:Secondary)?TrayWnd|WorkerW|Progman|SHELLDLL_DefView)$/i
const noActivate = 0x13 // 保持位置和尺寸且不激活（SWP_NOMOVE、SWP_NOSIZE、SWP_NOACTIVATE）。
const layerOnly = noActivate | 0x0200 | 0x0400 // 保持所有者层级并禁止发送变更前通知（SWP_NOOWNERZORDER、SWP_NOSENDCHANGING）。
const topmost = 0x0008 // 窗口置顶样式（WS_EX_TOPMOST）。
function handle(win: BrowserWindow) {
  const bytes = win.getNativeWindowHandle()
  return bytes.length === 8 ? bytes.readBigUInt64LE() : bytes.readUInt32LE()
}
function shell() {
  const ffi = requireNative('koffi') as typeof import('koffi')
  const user = ffi.load('user32.dll')
  const foreground = user.func('intptr_t __stdcall GetForegroundWindow()')
  const eventProc = ffi.proto(
    'void __stdcall IslandWinEvent(intptr_t, uint32, intptr_t, int32, int32, uint32, uint32)'
  )
  const subscribe = user.func(
    'intptr_t __stdcall SetWinEventHook(uint32, uint32, intptr_t, IslandWinEvent *, uint32, uint32, uint32)'
  )
  const unsubscribe = user.func('int __stdcall UnhookWinEvent(intptr_t)')
  // 游戏可在不切换前台窗口时更改模式，仅监听该线程的几何变化，不监听整个桌面。
  const threadOf = user.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t, void *)')
  const observers = new Set<(activation: boolean) => void>()
  let retarget: ((hwnd: number | bigint) => void) | undefined
  let stop: (() => void) | undefined
  function observe() {
    let target = 0n
    let geometry: number | bigint = 0
    let activation = false
    let pending: NodeJS.Immediate | undefined
    let disposed = false
    const dispatch = () => {
      pending = undefined
      if (disposed) return
      const switched = activation
      activation = false
      retarget?.(foreground())
      for (const listener of observers) listener(switched)
    }
    const callback = ffi.register(
      (_hook: number | bigint, event: number, hwnd: number | bigint, object: number, child: number) => {
        if (disposed) return
        if (event === 3) activation = true
        else if (object || child || !hwnd || BigInt(hwnd) !== target) return
        // 无边框游戏首次 Present 可能早于下一轮 libuv。在此仅降低符合条件的原生窗口，
        // Electron 回调、激活和恢复留在钩子外。
        if (hwnd) yieldEarly(hwnd)
        pending ??= setImmediate(dispatch)
      },
      ffi.pointer(eventProc)
    )
    const hook = subscribe(3, 3, 0, callback, 0, 0, 0) // 系统前台变更事件（EVENT_SYSTEM_FOREGROUND）。
    if (!hook) {
      ffi.unregister(callback)
      return
    }
    retarget = (hwnd) => {
      if (BigInt(hwnd) === target) return
      if (geometry && !unsubscribe(geometry)) return
      geometry = 0
      target = BigInt(hwnd)
      const thread = hwnd && threadOf(hwnd, null)
      // 在上下文外监听对象位置变更（EVENT_OBJECT_LOCATIONCHANGE、WINEVENT_OUTOFCONTEXT）。
      if (thread) geometry = subscribe(0x800b, 0x800b, 0, callback, 0, thread, 0)
    }
    retarget(foreground())
    return () => {
      disposed = true
      retarget = undefined
      clearImmediate(pending)
      const freed = !geometry || unsubscribe(geometry)
      if (unsubscribe(hook) && freed) ffi.unregister(callback)
    }
  }
  function watchForeground(changed: (activation: boolean) => void) {
    stop ??= observe()
    if (!stop) return
    observers.add(changed)
    return () => {
      if (!observers.delete(changed) || observers.size) return
      stop?.()
      stop = undefined
    }
  }
  const monitor = user.func('intptr_t __stdcall MonitorFromWindow(intptr_t, uint32)')
  const monitorInfo = user.func('int __stdcall GetMonitorInfoW(intptr_t, void *)')
  const style = user.func('int32 __stdcall GetWindowLongW(intptr_t, int)')
  const setStyle = user.func('int32 __stdcall SetWindowLongW(intptr_t, int, int32)')
  function blockActivation(win: BrowserWindow, block: boolean) {
    // Electron 的 setFocusable 还会取消窗口激活并改变任务栏行为，
    // 仅修改音乐岛自身 HWND 的 WS_EX_NOACTIVATE。
    const hwnd = handle(win)
    const mask = 0x08000000
    const current = style(hwnd, -20)
    const next = block ? current | mask : current & ~mask
    if (next !== current) setStyle(hwnd, -20, next)
    return !!(style(hwnd, -20) & mask) === block
  }
  const appbar = ffi.load('shell32.dll').func('uintptr_t __stdcall SHAppBarMessage(uint32, void *)')
  // POINT 由两个按值传递的 32 位 LONG 构成，支持负屏幕原点。
  const at = user.func('intptr_t __stdcall WindowFromPoint(int64_t)')
  const bounds = user.func('int __stdcall GetWindowRect(intptr_t, void *)')
  const ancestor = user.func('intptr_t __stdcall GetAncestor(intptr_t, uint32)')
  const getName = user.func('int __stdcall GetClassNameW(intptr_t, void *, int)')
  const show = user.func('int __stdcall ShowWindow(intptr_t, int)')
  const position = user.func('int __stdcall SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint32)')
  const rect = Buffer.alloc(16),
    point = Buffer.alloc(8),
    name = Buffer.alloc(128)
  const info = Buffer.alloc(40)
  info.writeUInt32LE(info.length)
  const yielded = new WeakMap<BrowserWindow, number | bigint>()
  function windowClass(hwnd: number | bigint) {
    const size = getName(hwnd, name, 64)
    return name.toString('utf16le', 0, size * 2)
  }
  function explorer(hwnd: number | bigint) {
    return shellWindow.test(windowClass(hwnd))
  }
  // 资源管理器在全屏尺寸的表面上承载小浮窗。动画期间保持当前层级，不盖过它，
  // 也不把宿主当作独占游戏或桌面背景。
  function shellOverlay(hwnd: number | bigint) {
    return /^(?:XamlExplorerHostIslandWindow|VirtualDesktopHotkeySwitcher)$/i.test(windowClass(hwnd))
  }
  const zoomed = user.func('int __stdcall IsZoomed(intptr_t)')
  const outputAt = user.func('intptr_t __stdcall MonitorFromPoint(int64_t, uint32)')
  function spansDisplays() {
    // RECT 不包含下边界和右边界坐标。
    point.writeInt32LE(rect.readInt32LE(8) - 1)
    point.writeInt32LE(rect.readInt32LE(12) - 1, 4)
    return outputAt(rect.readBigInt64LE(), 2) !== outputAt(point.readBigInt64LE(), 2)
  }
  function fullscreen(hwnd: number | bigint, active: number | bigint) {
    if (!active || BigInt(active) === BigInt(hwnd)) return
    const display = monitor(hwnd, 2)
    if (!display || !monitorInfo(display, info) || !bounds(active, rect)) return
    // 根据此组件所在的物理输出判断游戏位置，跨多屏游戏调用 MonitorFromWindow 只能选出一个屏幕。
    const caption = !!(style(active, -16) & 0x00c00000)
    if (coversOutput(rect, info, !!zoomed(active), caption, spansDisplays) && !explorer(active)) return active
  }
  const previous = user.func('intptr_t __stdcall GetWindow(intptr_t, uint32)')
  // 仅比较本应用弹窗与可能被遮挡窗口的句柄，不采集前台标题、进程元数据或输入。
  function above(top: number | bigint, other: number | bigint) {
    for (let w = previous(other, 3), i = 0; w && i < 256; w = previous(w, 3), i++) {
      if (BigInt(w) === BigInt(top)) return true
    }
    return false
  }
  function blocks(hwnd: number | bigint, full: number | bigint) {
    // 调整尺寸可让非置顶窗口升至自身层级最前，仅比较 WS_EX_TOPMOST 会漏掉此类变化。
    const ownBand = style(hwnd, -20) & topmost
    const gameBand = style(full, -20) & topmost
    return ownBand === gameBand ? above(hwnd, full) : !!ownBand
  }
  function guardMenu(win: BrowserWindow, menu: BrowserWindow) {
    const target = handle(menu)
    if (BigInt(foreground()) !== BigInt(target)) return
    // 恢复一组组件时复用菜单可能丢失置顶位，在置顶层比较同级窗口前先检查该位。
    if (!(style(target, -20) & topmost) || above(handle(win), target))
      position(target, -1, 0, 0, 0, 0, layerOnly)
  }
  const surfaces = new Map<BrowserWindow, { hwnd: number | bigint; player: boolean }>()
  const visible = user.func('int __stdcall IsWindowVisible(intptr_t)')
  const minimized = user.func('int __stdcall IsIconic(intptr_t)')
  let lowering = false
  function lower(win: BrowserWindow, hwnd: number | bigint, player: boolean, full: number | bigint) {
    // 游戏退出时 Windows 激活下个符合条件的 HWND。播放器保留在切换顺序中，辅助界面置于 HWND_BOTTOM。
    if (position(hwnd, player ? full : 1, 0, 0, 0, 0, layerOnly)) yielded.set(win, full)
  }
  function yieldEarly(target: number | bigint) {
    if (lowering || desktopPaused() || !surfaces.size || BigInt(foreground()) !== BigInt(target)) return
    if (shellOverlay(target)) return
    lowering = true
    try {
      for (const [win, { hwnd, player }] of surfaces) {
        if (onOtherDesktop(win) || !(style(hwnd, -20) & topmost) || !visible(hwnd) || minimized(hwnd)) continue
        const full = fullscreen(hwnd, target)
        if (!full || (yielded.get(win) === full && (style(full, -20) & topmost) && !above(hwnd, full))) continue
        lower(win, hwnd, player, full)
      }
    } finally {
      lowering = false
    }
  }
  function sync(strip: BrowserWindow, taskbar: boolean, player: boolean) {
    const hwnd = handle(strip)
    if (!surfaces.has(strip)) {
      surfaces.set(strip, { hwnd, player })
      strip.once('closed', () => surfaces.delete(strip))
    }
    const active = foreground()
    retarget?.(active)
    // Alt+Tab 期间 Windows 可能短暂无前台，下一目标未定时不得将已让位的窗口抬至游戏上方。
    // 强制释放 DXGI 也可能仅缩小或最小化游戏，此时须恢复置顶。
    if (active && shellOverlay(active)) return false
    const prior = yielded.get(strip)
    if (!active && prior && visible(prior) && !minimized(prior) && fullscreen(hwnd, prior)) return false
    const full = fullscreen(hwnd, active)
    if (full) {
      // Alt+Tab 时只降低层级一次，避免反复显隐。
      // DPI 变化或刷新偏好可能把已让位的窗口重新抬到同一全屏界面上方。
      if (strip.isVisible() && !strip.isMinimized() && (yielded.get(strip) !== full || blocks(hwnd, full))) {
        lower(strip, hwnd, player, full)
      }
      return false
    }
    const returning = yielded.delete(strip)
    if (!taskbar && (!strip.isVisible() || strip.isMinimized())) return false
    if (strip.isMinimized())
      show(hwnd, 4) // 显示但不激活（SW_SHOWNOACTIVATE）。
    else if (!strip.isVisible()) strip.showInactive()
    // 资源管理器可在 Electron 不知情时移除 WS_EX_TOPMOST。
    if (returning || !(style(hwnd, -20) & topmost)) {
      position(hwnd, -1, 0, 0, 0, 0, noActivate)
      // 显示桌面后，即使 SetWindowPos 返回成功，WM_WINDOWPOSCHANGING 仍可能使后台窗口未置顶。
      // 复核样式后仅重试层级变更。
      if (!(style(hwnd, -20) & topmost)) position(hwnd, -1, 0, 0, 0, 0, layerOnly)
      return true
    }
    // 显示桌面可能在保留 WS_EX_TOPMOST 时将桌面盖到置顶工具窗之上。保持最小化窗口不动。
    if (!taskbar && (!explorer(foreground()) || (style(hwnd, -20) & 0x20))) return true
    // GetWindowRect 和 WindowFromPoint 共用调用线程的 DPI 上下文。
    if (!bounds(hwnd, rect)) return true
    point.writeInt32LE(Math.floor((rect.readInt32LE() + rect.readInt32LE(8)) / 2))
    point.writeInt32LE(Math.floor((rect.readInt32LE(4) + rect.readInt32LE(12)) / 2), 4)
    const top = ancestor(at(point.readBigInt64LE()), 2)
    if (top && BigInt(top) !== BigInt(hwnd) && explorer(top)) position(hwnd, -1, 0, 0, 0, 0, layerOnly)
    return true
  }
  function autoHideHeight(strip: BrowserWindow, scale: number) {
    const display = monitor(handle(strip), 2)
    if (!display || !monitorInfo(display, info)) return 0
    // APPBARDATA 的 HWND 和 LPARAM 字段长度与指针相同。
    const request = Buffer.alloc(process.arch === 'ia32' ? 36 : 48)
    const edge = request.length === 36 ? 12 : 20
    request.writeUInt32LE(request.length)
    request.writeUInt32LE(3, edge) // 底部边缘（ABE_BOTTOM）。
    info.copy(request, edge + 4, 4, 20)
    const bar = appbar(11, request) // 查询当前屏幕的自动隐藏栏（ABM_GETAUTOHIDEBAREX）。
    if (!bar || !bounds(bar, rect)) return 0
    const height = Math.ceil((rect.readInt32LE(12) - rect.readInt32LE(4)) / scale)
    return height > 0 && height <= 200 ? height : 0
  }
  function cross(win: BrowserWindow, x: number, y: number, width: number, height: number) {
    // 即使 HWND 大部分仍在另一屏幕，也保持抓取点位于光标下，不改变激活或层叠顺序。
    return position(handle(win), 0, x, y, width, height, 0x0614)
  }
  function sizeStrip(win: BrowserWindow, width: number, height: number) {
    // 100% 缩放时 Electron 可能套用主屏最小跟踪高度（125% 主屏为 47 像素），
    // 仅调整自有无边框条带且不激活。
    return position(handle(win), 0, 0, 0, width, height, 0x0616)
  }
  return { sync, autoHideHeight, watchForeground, blockActivation, sizeStrip, cross, foreground, guardMenu, explorer, fullscreen }
}
let check: ReturnType<typeof shell> | undefined
export function blockIslandActivation(win: BrowserWindow, block: boolean) {
  if (win.isDestroyed()) return
  try {
    check ??= shell()
    if (check.blockActivation(win, block)) return
  } catch {
    // 无法修改原生样式时保留常规 showInactive 路径。
  }
  if (!block && !win.isFocusable()) {
    win.setFocusable(true)
    win.setSkipTaskbar(true)
  }
}
export function watchIslandForeground(changed: (activation: boolean) => void) {
  try {
    check ??= shell()
    return check.watchForeground(changed)
  } catch {
    // 没有原生通知时常规恢复定时器仍可用。
    return undefined
  }
}
// 新渲染端加载完时用户可能已切走，仅为这一次待显示操作做比较。
export function currentForeground(): number | bigint | undefined {
  if (process.platform !== 'win32') return
  try {
    check ??= shell()
    return check.foreground()
  } catch {
    return
  }
}

// 切换普通窗口保留正常淡出。淡出时若游戏占满当前屏幕，下一帧前关闭弹窗。
export function watchMenuExit(win: BrowserWindow) {
  if (process.platform !== 'win32') return
  function retire() {
    if (win.isDestroyed() || !win.isVisible()) return
    const active = currentForeground()
    if (active && check?.fullscreen(handle(win), active)) win.hide()
  }
  retire()
  if (!win.isDestroyed() && win.isVisible()) return watchIslandForeground(retire)
}

export function releasePopupOnClose(win: BrowserWindow) {
  const current = currentForeground()
  if (!current || win.isDestroyed()) return false
  return check?.explorer(current) || (win.isFocusable() && BigInt(current) === BigInt(handle(win)))
}

const menus = new Set<BrowserWindow>()
export function trackPopup(win: BrowserWindow, dismiss: () => void) {
  if (process.platform !== 'win32') return
  menus.add(win)
  let timer: NodeJS.Timeout | undefined
  function stop() {
    clearInterval(timer)
    timer = undefined
  }
  win.on('show', () => {
    stop()
    // Windows 拒绝激活后菜单可能仍有 Chromium 焦点，甚至切换虚拟桌面后仍有原生焦点。
    const moved = watchMenuDesktop()
    timer = setInterval(() => {
      if (win.isDestroyed() || !win.isVisible()) return stop()
      const active = currentForeground()
      if (moved?.() || (win.isFocusable() && active !== undefined && BigInt(active) !== BigInt(handle(win)))) {
        dismiss()
      }
    }, 100)
  })
  win.on('hide', stop)
  win.once('closed', () => {
    stop()
    menus.delete(win)
  })
}

export function restoreTaskbarLayer(strip: BrowserWindow, taskbar = true, player = false) {
  if (strip.isDestroyed() || onOtherDesktop(strip)) return false
  try {
    check ??= shell()
    const visible = check.sync(strip, taskbar, player)
    if (visible) {
      for (const menu of menus) {
        if (!menu.isDestroyed() && menu.isVisible()) check.guardMenu(strip, menu)
      }
    }
    return visible
  } catch {
    if (!taskbar) return undefined
    if (!strip.isVisible() && !strip.isMinimized()) strip.showInactive()
    if (!strip.isAlwaysOnTop()) strip.setAlwaysOnTop(true, 'pop-up-menu')
    return true
  }
}
export function crossIslandSeam(win: BrowserWindow, target: Electron.Rectangle, display: Electron.Display) {
  try {
    check ??= shell()
    const { bounds, scaleFactor: scale } = display
    // 相对此屏原点映射偏移，Windows 不缩放全局原点。
    const origin = screen.dipToScreenPoint({ x: bounds.x, y: bounds.y })
    return !!check.cross(
      win,
      origin.x + Math.round((target.x - bounds.x) * scale),
      origin.y + Math.round((target.y - bounds.y) * scale),
      Math.round(target.width * scale),
      Math.round(target.height * scale)
    )
  } catch {
    return false
  }
}
export function correctStripSize(win: BrowserWindow, target: Electron.Rectangle, scale: number) {
  const b = win.getBounds()
  if (Math.abs(b.width - target.width) <= 1 && Math.abs(b.height - target.height) <= 1) return
  try {
    check ??= shell()
    // 显式指定 Chromium 设备倍率时，后续屏幕枚举的倍率不能再次放大原生条带。
    // 未指定时仍按目标屏幕计算，以免在真正换屏时沿用上一块屏幕的 DPI。
    const forced = Number(app.commandLine.getSwitchValue('force-device-scale-factor'))
    const ratio = Number.isFinite(forced) && forced > 0 ? forced : scale
    check.sizeStrip(win, Math.round(target.width * ratio), Math.round(target.height * ratio))
  } catch {
    // 无原生集成时保留 Electron 提供的可用边界。
  }
}
export function autoHideHeight(strip: BrowserWindow, scale: number) {
  try {
    check ??= shell()
    return check.autoHideHeight(strip, scale)
  } catch {
    return 0
  }
}
