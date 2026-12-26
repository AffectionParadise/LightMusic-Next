import { createRequire } from 'node:module'
import { coversOutput } from './fullscreenBounds'
import { onOtherDesktop, watchMenuDesktop } from './virtualDesktop'
import { screen, type BrowserWindow } from 'electron'

const requireNative = createRequire(import.meta.url)
const shellWindow = /^(?:Shell_(?:Secondary)?TrayWnd|WorkerW|Progman|SHELLDLL_DefView)$/i
const noActivate = 0x13 // SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
const layerOnly = noActivate | 0x0200 | 0x0400 // SWP_NOOWNERZORDER | SWP_NOSENDCHANGING
const topmost = 0x0008 // WS_EX_TOPMOST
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
  // A game can change modes without switching foreground windows. Listen
  // for geometry events on that one thread only, not across the desktop.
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
        pending ??= setImmediate(dispatch)
      },
      ffi.pointer(eventProc)
    )
    const hook = subscribe(3, 3, 0, callback, 0, 0, 0) // EVENT_SYSTEM_FOREGROUND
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
      // EVENT_OBJECT_LOCATIONCHANGE, WINEVENT_OUTOFCONTEXT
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
    // Electron's setFocusable also deactivates windows and changes taskbar
    // participation. Change only WS_EX_NOACTIVATE on the island's own HWND.
    const hwnd = handle(win)
    const mask = 0x08000000
    const current = style(hwnd, -20)
    const next = block ? current | mask : current & ~mask
    if (next !== current) setStyle(hwnd, -20, next)
    return !!(style(hwnd, -20) & mask) === block
  }
  const appbar = ffi.load('shell32.dll').func('uintptr_t __stdcall SHAppBarMessage(uint32, void *)')
  // POINT is two 32-bit LONGs passed by value, including for negative monitor origins.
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
  function explorer(hwnd: number | bigint) {
    const size = getName(hwnd, name, 64)
    return shellWindow.test(name.toString('utf16le', 0, size * 2))
  }
  const zoomed = user.func('int __stdcall IsZoomed(intptr_t)')
  const outputAt = user.func('intptr_t __stdcall MonitorFromPoint(int64_t, uint32)')
  function spansDisplays() {
    // A RECT excludes its bottom and right coordinates.
    point.writeInt32LE(rect.readInt32LE(8) - 1)
    point.writeInt32LE(rect.readInt32LE(12) - 1, 4)
    return outputAt(rect.readBigInt64LE(), 2) !== outputAt(point.readBigInt64LE(), 2)
  }
  function fullscreen(hwnd: number | bigint, active: number | bigint) {
    if (!active || BigInt(active) === BigInt(hwnd)) return
    const display = monitor(hwnd, 2)
    if (!display || !monitorInfo(display, info) || !bounds(active, rect)) return
    // Compare the game to this widget's physical output. MonitorFromWindow
    // chooses just one monitor for a game that covers several of them.
    const caption = !!(style(active, -16) & 0x00c00000)
    if (coversOutput(rect, info, !!zoomed(active), caption, spansDisplays) && !explorer(active)) return active
  }
  const previous = user.func('intptr_t __stdcall GetWindow(intptr_t, uint32)')
  // Only compare handles belonging to our popup and the window it may
  // obscure. No foreground titles, process metadata or input are collected.
  function above(top: number | bigint, other: number | bigint) {
    for (let w = previous(other, 3), i = 0; w && i < 256; w = previous(w, 3), i++) {
      if (BigInt(w) === BigInt(top)) return true
    }
    return false
  }
  function guardMenu(win: BrowserWindow, menu: BrowserWindow) {
    const target = handle(menu)
    if (BigInt(foreground()) !== BigInt(target)) return
    // A reused menu can lose its topmost bit as a group of widgets is
    // restored. Check the bit before comparing peers within the top band.
    if (!(style(target, -20) & topmost) || above(handle(win), target))
      position(target, -1, 0, 0, 0, 0, layerOnly)
  }
  function sync(strip: BrowserWindow, taskbar: boolean, player: boolean) {
    const hwnd = handle(strip)
    const active = foreground()
    retarget?.(active)
    // Windows may briefly have no foreground during Alt+Tab. Never lift a
    // yielded surface through a game while the next target is undecided.
    if (!active && yielded.has(strip)) return false
    const full = fullscreen(hwnd, active)
    if (full) {
      // Lower once instead of repeatedly hiding and showing on Alt+Tab.
      // A DPI change or a preference refresh can promote an already
      // yielded window back above the same fullscreen surface.
      if (strip.isVisible() && !strip.isMinimized() &&
          (yielded.get(strip) !== full || ((style(hwnd, -20) & topmost) &&
            (!(style(full, -20) & topmost) || above(hwnd, full))))) {
        // Windows activates the next eligible HWND when the game exits.
        // Leave the mini player in the switch order, but send auxiliary
        // surfaces to HWND_BOTTOM so a lyric or PiP window cannot become
        // the game's immediate successor. Restore only with NOACTIVATE.
        if (position(hwnd, player ? full : 1, 0, 0, 0, 0, layerOnly)) yielded.set(strip, full)
      }
      return false
    }
    const returning = yielded.delete(strip)
    if (!taskbar && (!strip.isVisible() || strip.isMinimized())) return false
    if (strip.isMinimized())
      show(hwnd, 4) // SW_SHOWNOACTIVATE
    else if (!strip.isVisible()) strip.showInactive()
    // Explorer can remove WS_EX_TOPMOST behind Electron's back.
    if (returning || !(style(hwnd, -20) & topmost)) {
      position(hwnd, -1, 0, 0, 0, 0, noActivate)
      // After Show Desktop, WM_WINDOWPOSCHANGING can leave a background
      // window non-topmost even though SetWindowPos returned success.
      // Verify the resulting style before retrying just the layer change.
      if (!(style(hwnd, -20) & topmost)) position(hwnd, -1, 0, 0, 0, 0, layerOnly)
      return true
    }
    // Show Desktop can put the desktop surface above a pinned tool
    // window while WS_EX_TOPMOST remains set. Leave minimized windows alone.
    if (!taskbar && (!explorer(foreground()) || (style(hwnd, -20) & 0x20))) return true
    // GetWindowRect and WindowFromPoint use the same calling thread's DPI context.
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
    // APPBARDATA uses pointer-sized HWND and LPARAM fields.
    const request = Buffer.alloc(process.arch === 'ia32' ? 36 : 48)
    const edge = request.length === 36 ? 12 : 20
    request.writeUInt32LE(request.length)
    request.writeUInt32LE(3, edge) // ABE_BOTTOM
    info.copy(request, edge + 4, 4, 20)
    const bar = appbar(11, request) // ABM_GETAUTOHIDEBAREX for this monitor
    if (!bar || !bounds(bar, rect)) return 0
    const height = Math.ceil((rect.readInt32LE(12) - rect.readInt32LE(4)) / scale)
    return height > 0 && height <= 200 ? height : 0
  }
  function cross(win: BrowserWindow, x: number, y: number, width: number, height: number) {
    // Keep the grab point under the cursor even while most of the HWND is
    // still on the other monitor. Never change activation or stacking order.
    return position(handle(win), 0, x, y, width, height, 0x0614)
  }
  function sizeStrip(win: BrowserWindow, width: number, height: number) {
    // At 100% Electron may impose the primary screen's minimum tracking height
    // (47 px on a 125% primary). Size only our frameless strip, without activation.
    return position(handle(win), 0, 0, 0, width, height, 0x0616)
  }
  return { sync, autoHideHeight, watchForeground, blockActivation, sizeStrip, cross, foreground, guardMenu, explorer }
}
let check: ReturnType<typeof shell> | undefined
export function blockIslandActivation(win: BrowserWindow, block: boolean) {
  if (win.isDestroyed()) return
  try {
    check ??= shell()
    if (check.blockActivation(win, block)) return
  } catch {
    // Keep the normal showInactive path if native style changes are unavailable.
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
    // The normal recovery timer also works without native notifications.
    return undefined
  }
}
// A newly-created renderer can finish loading after the user has
// switched away. Compare only for that one pending show.
export function currentForeground(): number | bigint | undefined {
  if (process.platform !== 'win32') return
  try {
    check ??= shell()
    return check.foreground()
  } catch {
    return
  }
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
    // A menu may retain Chromium focus when Windows refused activation,
    // or even keep native focus when its virtual desktop was switched away.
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
    // Map offsets from this display's origin. Windows does not scale its global origin.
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
    check.sizeStrip(win, Math.round(target.width * scale), Math.round(target.height * scale))
  } catch {
    // Keep the usable Electron bounds on systems without native integration.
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
