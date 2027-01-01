import { createRequire } from 'node:module'
import { screen, type BrowserWindow, type Display, type Point, type Rectangle } from 'electron'
import { deskTravelArea } from '../../core/desktop'

const load = createRequire(import.meta.url)

function windowPosition() {
  const user = (load('koffi') as typeof import('koffi')).load('user32.dll')
  const position = user.func('int __stdcall SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint32)')
  const read = user.func('int __stdcall GetWindowRect(intptr_t, void *)')
  const dpi = user.func('uint32 __stdcall GetDpiForWindow(intptr_t)')
  const monitor = user.func('uintptr_t __stdcall MonitorFromPoint(int64_t, uint32)')
  const info = user.func('int __stdcall GetMonitorInfoW(uintptr_t, void *)')
  const point = Buffer.alloc(8)
  const data = Buffer.alloc(40)
  function pixels(center: Point) {
    point.writeInt32LE(center.x)
    point.writeInt32LE(center.y, 4)
    const id = monitor(point.readBigInt64LE(), 0)
    data.writeUInt32LE(data.length)
    if (!id || !info(id, data)) return
    const x = data.readInt32LE(4), y = data.readInt32LE(8)
    const width = data.readInt32LE(12) - x, height = data.readInt32LE(16) - y
    if (width > 0 && height > 0) return { x, y, width, height }
  }
  return { position, read, dpi, pixels }
}
let native: ReturnType<typeof windowPosition> | undefined

// Electron 向外取整后，1920 像素的 150% 副屏可能宽 1281 DIP，反算出的右边界多出两像素。
// 用屏内点查原生矩形，逐屏与指针使用同一物理坐标系。工作区保留 DIP，供拖动约束使用。
export function desktopTravelArea(current: Display, displays: Display[], pointer: Point) {
  if (displays.length < 2) return current.workArea
  if (process.platform !== 'win32') return deskTravelArea(current, displays, pointer)
  try {
    const { pixels } = native ??= windowPosition()
    const screens: Pick<Display, 'bounds' | 'workArea' | 'id'>[] = []
    for (const { bounds, workArea, id } of displays) {
      const rect = pixels(screen.dipToScreenPoint({
        x: bounds.x + Math.floor(bounds.width / 2),
        y: bounds.y + Math.floor(bounds.height / 2)
      }))
      if (!rect || screens.some(s => s.bounds.x === rect.x && s.bounds.y === rect.y)) break
      screens.push({ bounds: rect, workArea, id })
    }
    const selected = screens.find(s => s.id === current.id)
    if (selected && screens.length === displays.length) {
      return deskTravelArea(selected, screens, screen.dipToScreenPoint(pointer))
    }
  } catch {
    // 显示配置正在重建或原生查询不可用时，整组回退，不能混用两套边界。
  }
  return deskTravelArea(current, displays, pointer, point => screen.dipToScreenPoint(point))
}

// 跨屏时光标和窗口中心可能仍在不同的屏幕。按抓取点所在屏幕的原点换算，禁止激活或改变层级。
export function crossWindowSeam(win: BrowserWindow, target: Rectangle, display: Display) {
  if (process.platform !== 'win32' || win.isDestroyed()) return false
  try {
    const { bounds, scaleFactor: scale } = display
    const origin = screen.dipToScreenPoint({ x: bounds.x, y: bounds.y })
    // 切屏通知和系统坐标换算并非同时更新。用屏内点复核两轴倍率，过渡期间退回
    // Electron 的逻辑坐标移窗，避免用旧倍率再次放大客户区或把抓取点移出窗口。
    const dx = Math.floor(bounds.width / 2), dy = Math.floor(bounds.height / 2)
    const center = screen.dipToScreenPoint({ x: bounds.x + dx, y: bounds.y + dy })
    if (Math.abs(center.x - origin.x - Math.round(dx * scale)) > 1 ||
        Math.abs(center.y - origin.y - Math.round(dy * scale)) > 1) return false
    const left = origin.x + Math.round((target.x - bounds.x) * scale)
    const y = origin.y + Math.round((target.y - bounds.y) * scale)
    const width = Math.round(target.width * scale)
    const height = Math.round(target.height * scale)
    const bytes = win.getNativeWindowHandle()
    const hwnd = bytes.length === 8 ? bytes.readBigUInt64LE() : bytes.readUInt32LE()
    const x = left + Number(left + width / 2 === origin.x)
    const { position, read, dpi } = native ??= windowPosition()
    const box = Buffer.alloc(16)
    if (dpi(hwnd) !== Math.round(96 * scale) && read(hwnd, box)) {
      const w = box.readInt32LE(8) - box.readInt32LE(0)
      const h = box.readInt32LE(12) - box.readInt32LE(4)
      // Windows 可能在窗口中心越界后仍沿用旧缩放。禁止重画中间位置，只让系统先完成 DPI 交接。
      const enter = (start: number, size: number, source: number, edge: number, span: number) => {
        const center = start + size / 2
        const margin = Math.min(span / 2, Math.ceil(source / 6))
        return Math.round(Math.max(edge + margin, Math.min(center, edge + span - margin)) - source / 2)
      }
      const tx = enter(x, width, w, origin.x, bounds.width * scale)
      const ty = enter(y, height, h, origin.y, bounds.height * scale)
      if (!position(hwnd, 0, tx, ty, 0, 0, 0x061d) || win.isDestroyed()) return false
      // 两个副屏的缩放差较大时，系统可能仍把旧尺寸的窗口归给原屏。
      // 只在 DPI 尚未更新时让旧矩形完全进入新屏，不提交这个中间位置的绘制。
      if (dpi(hwnd) !== Math.round(96 * scale)) {
        const inside = (pos: number, edge: number, span: number, size: number) =>
          Math.round(Math.max(edge, Math.min(pos, edge + span - size)))
        const px = inside(tx, origin.x, bounds.width * scale, w)
        const py = inside(ty, origin.y, bounds.height * scale, h)
        if (!position(hwnd, 0, px, py, 0, 0, 0x061d) || win.isDestroyed()) return false
      }
    }
    const apply = () => !!position(hwnd, 0, x, y, width, height, 0x0614)
    if (!apply() || win.isDestroyed()) return false
    // Windows 可能在 WM_DPICHANGED 中再次缩放已换算过的尺寸。在同一轮消息里纠正，不等下次移动。
    if (read(hwnd, box) && (box.readInt32LE(0) !== x || box.readInt32LE(4) !== y ||
      box.readInt32LE(8) !== x + width || box.readInt32LE(12) !== y + height)) return apply()
    return true
  } catch {
    return false
  }
}
