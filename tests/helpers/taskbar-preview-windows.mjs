import koffi from 'koffi'
import { desktopProbe } from './main-corner-scan.mjs'
import { measurePreview } from './taskbar-preview.mjs'

const user = koffi.load('user32.dll')
const find = user.func('intptr_t __stdcall FindWindowW(str16, str16)')
const rect = user.func('int __stdcall GetWindowRect(intptr_t, void*)')
const dpi = user.func('uint32 __stdcall GetDpiForWindow(intptr_t)')
const pid = user.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t, void*)')
const name = user.func('int __stdcall GetClassNameW(intptr_t, void*, int)')
const at = user.func('intptr_t __stdcall WindowFromPoint(int64)')
const root = user.func('intptr_t __stdcall GetAncestor(intptr_t, uint32)')
const context = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')

function owner(handle) {
  const data = Buffer.alloc(4)
  if (!handle || !pid(handle, data)) return 0
  return data.readUInt32LE()
}

function under(x, y) {
  const point = Buffer.alloc(8)
  point.writeInt32LE(x)
  point.writeInt32LE(y, 4)
  return root(at(point.readBigInt64LE()), 2)
}

// 只接受隔离播放器中键回调给出的点击位置。缺少主任务栏、DPI 不一致、
// 预览已关闭或有遮挡时都不读取桌面，也不沿用上一次的窗口和设备上下文。
function locate(click) {
  const bar = find('Shell_TrayWnd', null)
  const explorer = owner(bar)
  const bounds = Buffer.alloc(16)
  if (!explorer || !rect(bar, bounds)) return
  const scale = dpi(bar) / 96
  if (!scale || scale !== click.scale) return
  const cx = click.x
  const cy = bounds.readInt32LE(4) - Math.round(33 * scale)
  if (Math.abs(cy - click.y) > 16 * scale) return
  const host = under(cx, cy)
  const buffer = Buffer.alloc(128)
  if (owner(host) !== explorer || dpi(host) !== dpi(bar)) return
  if (buffer.toString('utf16le', 0, name(host, buffer, 64) * 2) !== 'XamlExplorerHostIslandWindow') return
  const width = Math.round(128 * scale)
  const height = Math.round(26 * scale)
  const x = cx - Math.floor(width / 2)
  const y = cy - Math.floor(height / 2)
  for (const a of [x, cx, x + width - 1])
    for (const b of [y, cy, y + height - 1]) if (under(a, b) !== host) return
  return { bar, host, explorer, x, y, width, height, scale }
}

export function readPreview(click) {
  // 线程的物理坐标模式只覆盖本次同步采集。
  const previous = context(-4)
  try {
    return measurePreview(click, locate, desktopProbe)
  } finally {
    if (previous) context(previous)
  }
}
