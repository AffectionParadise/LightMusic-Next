import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { windowHandle } from './windowRegion'

// Chromium can temporarily use a neighbouring display's scale for hit testing
// while Windows still uses the old DPI. Only repair the edge codes during
// this handoff. All coordinates are physical and relative to the outer HWND.
export function resizeHit(x: number, y: number, width: number, height: number, scale: number) {
  if (x < 0 || y < 0 || x >= width || y >= height) return 0
  const edge = Math.round(8 * scale)
  const corner = Math.round(20 * scale)
  const right = width - 1 - x
  const bottom = height - 1 - y
  if (Math.min(x, y, right, bottom) >= edge) return 0
  if (x < corner && y < corner) return 13
  if (right < corner && y < corner) return 14
  if (x < corner && bottom < corner) return 16
  if (right < corner && bottom < corner) return 17
  if (x < edge) return 10
  if (right < edge) return 11
  return y < edge ? 12 : 15
}

export function monitorGrips(win: BrowserWindow) {
  const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
  const controls = ffi.load('comctl32.dll')
  const add = controls.func('int __stdcall SetWindowSubclass(uintptr_t, void *, uintptr_t, uintptr_t)')
  const remove = controls.func('int __stdcall RemoveWindowSubclass(uintptr_t, void *, uintptr_t)')
  const forward = controls.func(
    'intptr_t __stdcall DefSubclassProc(uintptr_t, uint32, uintptr_t, intptr_t)'
  )
  const bounds = ffi.load('user32.dll').func('int __stdcall GetWindowRect(uintptr_t, void *)')
  const proc = ffi.proto('__stdcall', 'intptr_t', [
    'uintptr_t',
    'uint32',
    'uintptr_t',
    'intptr_t',
    'uintptr_t',
    'uintptr_t'
  ])
  const hwnd = windowHandle(win)
  const box = Buffer.alloc(16)
  let scale = 0
  const callback = ffi.register((h: number, msg: number, w: number, l: number) => {
    if (msg !== 0x84 || !scale || !bounds(h, box)) return forward(h, msg, w, l)
    const left = box.readInt32LE(0),
      top = box.readInt32LE(4)
    const hit = resizeHit(
      ((Number(l) << 16) >> 16) - left,
      (Number(l) >> 16) - top,
      box.readInt32LE(8) - left,
      box.readInt32LE(12) - top,
      scale
    )
    if (hit) return hit
    const fallback = forward(h, msg, w, l)
    return fallback >= 10 && fallback <= 17 ? 1 : fallback
  }, ffi.pointer(proc))
  win.once('closed', () => setImmediate(() => ffi.unregister(callback)))
  return (next: number) => {
    if (scale === next) return
    if (next && !scale && !add(hwnd, callback, 1, 0)) return
    if (!next && scale && !remove(hwnd, callback, 1)) return
    scale = next
  }
}
