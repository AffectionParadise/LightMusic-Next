import { createRequire } from 'node:module'
import { screen, type BrowserWindow, type Display, type Rectangle } from 'electron'

const load = createRequire(import.meta.url)

function windowPosition() {
  const user = (load('koffi') as typeof import('koffi')).load('user32.dll')
  const position = user.func('int __stdcall SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint32)')
  const read = user.func('int __stdcall GetWindowRect(intptr_t, void *)')
  const dpi = user.func('uint32 __stdcall GetDpiForWindow(intptr_t)')
  return { position, read, dpi }
}
let native: ReturnType<typeof windowPosition> | undefined

// 跨屏时光标和窗口中心可能仍在不同的屏幕。按抓取点所在屏幕的原点换算，禁止激活或改变层级。
export function crossWindowSeam(win: BrowserWindow, target: Rectangle, display: Display) {
  if (process.platform !== 'win32' || win.isDestroyed()) return false
  try {
    const { bounds, scaleFactor: scale } = display
    const origin = screen.dipToScreenPoint({ x: bounds.x, y: bounds.y })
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
      // 先以原始尺寸移入，系统按新屏缩放一次后才校正落点。
      position(hwnd, 0, x + Math.round((width - w) / 2), y + Math.round((height - h) / 2), 0, 0, 0x0615)
      if (win.isDestroyed()) return false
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
