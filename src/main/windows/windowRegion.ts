import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'
import type { WindowCornerClip } from '../../shared/windowOptions'

export function windowHandle(win: BrowserWindow) {
  const handle = win.getNativeWindowHandle()
  return handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()
}

// Electron 将透明窗口边界转回 DIP 时向外舍入，反复恢复可能每次最大化或按 F11 都增大一像素。
// 仅当目标屏幕与 DPI 均未变时保留精确边框。
export function captureFrame(win: BrowserWindow) {
  try {
    const user = (createRequire(import.meta.url)('koffi') as typeof import('koffi')).load('user32.dll')
    const get = user.func('int __stdcall GetWindowRect(uintptr_t, void *)')
    const monitor = user.func('uintptr_t __stdcall MonitorFromWindow(uintptr_t, uint32)')
    const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
    const move = user.func('int __stdcall SetWindowPos(uintptr_t, uintptr_t, int, int, int, int, uint32)')
    const hwnd = windowHandle(win)
    const saved = Buffer.alloc(16)
    const display = monitor(hwnd, 0)
    const resolution = dpi(hwnd)
    if (!display || !resolution || !get(hwnd, saved)) return
    const x = saved.readInt32LE(0),
      y = saved.readInt32LE(4)
    const width = saved.readInt32LE(8) - x,
      height = saved.readInt32LE(12) - y
    return () => {
      if (win.isDestroyed() || monitor(hwnd, 0) !== display || dpi(hwnd) !== resolution) return false
      const current = Buffer.alloc(16)
      if (get(hwnd, current) && saved.equals(current)) return true
      // 不激活且不改变层级（SWP_NOACTIVATE、SWP_NOZORDER）。
      return !!move(hwnd, 0, x, y, width, height, 0x14)
    }
  } catch {
    return undefined
  }
}

// 分数缩放时不同物理尺寸可能对应同一逻辑尺寸，Electron 不会为第二次变化发送 resize。
// 原生消息只排队，避免在 WM_SIZE 分派中重入 SetWindowRgn。消息钩子随窗口销毁。
export function watchClientSize(win: BrowserWindow, queue: () => void) {
  win.on('resize', queue)
  const size = 0x0005
  if (process.platform === 'win32' && !win.isWindowMessageHooked(size)) win.hookWindowMessage(size, queue)
}

// 主窗和迷你窗共用客户区测量。按文档缓存，重载后即使物理边界未变也要重新发送一次。
export function bindClientClip(win: BrowserWindow, channel: 'main-corner-clip' | 'mini-client-size', sync: () => void) {
  let painted: WindowCornerClip | undefined
  let ready = false
  win.webContents.on('dom-ready', () => {
    ready = true
    painted = undefined
    sync()
  })
  return (radius: number, scale: number, client?: { width: number; height: number }) => {
    if (!ready || win.isDestroyed() || win.webContents.isDestroyed()) return
    const zoom = win.webContents.getZoomFactor()
    const ratio = scale * zoom
    const css: WindowCornerClip = {
      radius: radius / zoom,
      width: (client?.width ?? 0) / ratio,
      height: (client?.height ?? 0) / ratio,
      limit: Math.ceil(scale) / ratio
    }
    if (painted && painted.radius === css.radius && painted.width === css.width &&
        painted.height === css.height && painted.limit === css.limit) return
    painted = css
    win.webContents.send(channel, css)
  }
}

// 迷你抽屉的合成表面可能向外取整一像素，抗锯齿另占半像素。小圆角不能因此包含最外侧角点。
export function miniAlphaFringe(radius: number) {
  if (radius <= 4) return 0.5
  return radius === 5 ? 1 : 1.5
}

// 不透明无边框窗口仍有不可见缩放边距，其区域按相对窗口的物理像素定位，不能用 Chromium 视图原点。
export function clientCorners(
  win: BrowserWindow,
  mode: 'main' | 'transparentMain' | 'mini' | 'transparentMini'
) {
  if (process.platform !== 'win32' || !win.getNativeWindowHandle) return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const user = ffi.load('user32.dll')
    const gdi = ffi.load('gdi32.dll')
    const windowRect = user.func('int __stdcall GetWindowRect(uintptr_t, void *)')
    const clientRect = user.func('int __stdcall GetClientRect(uintptr_t, void *)')
    const toScreen = user.func('int __stdcall ClientToScreen(uintptr_t, void *)')
    const regionBox = user.func('int __stdcall GetWindowRgnBox(uintptr_t, void *)')
    const main = mode === 'main' || mode === 'transparentMain'
    const apply = user.func('int __stdcall SetWindowRgn(uintptr_t, uintptr_t, int)')
    const set = gdi.func('int __stdcall SetRectRgn(uintptr_t, int, int, int, int)')
    const rect = gdi.func('uintptr_t __stdcall CreateRectRgn(int, int, int, int)')
    const combine = gdi.func('int __stdcall CombineRgn(uintptr_t, uintptr_t, uintptr_t, int)')
    const release = gdi.func('int __stdcall DeleteObject(uintptr_t)')
    const hwnd = windowHandle(win)
    const frame = Buffer.alloc(16),
      client = Buffer.alloc(16),
      point = Buffer.alloc(8)
    let last = ''
    return (radius: number, force: boolean, reveal?: number) => {
      if (!radius) {
        if (last && apply(hwnd, 0, 1)) last = ''
        return
      }
      point.fill(0) // ClientToScreen 会覆盖传入的客户区原点。
      if (!windowRect(hwnd, frame) || !clientRect(hwnd, client) || !toScreen(hwnd, point)) return
      const x = point.readInt32LE(0) - frame.readInt32LE(0)
      const y = point.readInt32LE(4) - frame.readInt32LE(4)
      const width = client.readInt32LE(8)
      const height = Math.min(client.readInt32LE(12), reveal ?? Infinity)
      if (width <= 0 || height <= 0) return
      const curve = Math.min(Math.floor(Math.min(width, height) / 2), Math.round(radius))
      const fringe = mode === 'transparentMini' ? miniAlphaFringe(curve) : mode === 'transparentMain' ? 0.5 : 0
      // 同一 DIP 矩形在另一屏幕也可能有不同像素宽度或缩放边距，仅缓存原生几何信息。
      const outerWidth = frame.readInt32LE(8) - frame.readInt32LE(0)
      const outerHeight = frame.readInt32LE(12) - frame.readInt32LE(4)
      const key = [x, y, width, height, outerWidth, outerHeight, curve].join(',')
      // 恢复时 Chrome 或系统可能移除窗口区域却不改变客户区尺寸，不可信任过期的几何键。
      // 即使原生区域没有改变，界面缩放或重新加载也要按同一客户区对齐透明边缘。
      if (!force && key === last && (!main || regionBox(hwnd, frame) === 3)) return { width, height }
      // 透明窗口保留 Chromium 的抗锯齿边缘，区域排除不可见的 HTTOPLEFT 和 HTTOPRIGHT 热区。
      const region = rect(0, 0, 0, 0)
      if (!region) return
      const band = rect(0, 0, 0, 0)
      if (!band) {
        release(region)
        return
      }
      const add = (left: number, top: number, right: number, bottom: number) =>
        set(band, left, top, right, bottom) && combine(region, region, band, 2) // 合并区域（RGN_OR）。
      // 按屏幕实际分辨率光栅化，先舍入逻辑扫描线再缩放会产生数像素高的台阶。
      const ok = miniShape(width, height, curve, fringe).every((b) =>
        add(x + b.x, y + b.y, x + b.x + b.width, y + b.y + b.height)
      )
      // 不透明窗口的 HTLEFT 和 HTRIGHT 紧邻客户区外侧。主窗口还可纵向缩放。将直边延至不可见边框，
      // 四角切口均不参与命中检测。
      const grips =
        (outerWidth <= width || add(0, y + curve, outerWidth, y + height - curve)) &&
        (!main || outerHeight <= height || add(x + curve, 0, x + width - curve, outerHeight))
      release(band)
      if (!ok || !grips) {
        release(region)
        return
      }
      // 成功后由 Windows 接管，并在下次调整尺寸时释放。
      if (apply(hwnd, region, 1)) last = key
      else release(region)
      return { width, height }
    }
  } catch {
    // 原生区域不可用时保留系统边框。
  }
}
