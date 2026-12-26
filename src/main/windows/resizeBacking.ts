import { createRequire } from 'node:module'
import type { BrowserWindow } from 'electron'
import { windowHandle } from './windowRegion'

// DWM can move a window before Chromium submits its larger surface, even
// with GPU compositing. Reproject the last covered area beneath the client
// for the duration of growth. DWM uses only this HWND. No screen readback.
export function resizeBacking(win: BrowserWindow, enabled: () => boolean) {
  try {
    install(win, enabled)
  } catch {
    // Native composition is optional. Keep the existing resize path.
  }
}

function install(win: BrowserWindow, enabled: () => boolean) {
  const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
  const user = ffi.load('user32.dll')
  const gdi = ffi.load('gdi32.dll')
  const dwm = ffi.load('dwmapi.dll')
  const create = user.func(
    'uintptr_t __stdcall CreateWindowExW(uint32,str16,str16,uint32,int,int,int,int,uintptr_t,uintptr_t,uintptr_t,void*)'
  )
  const destroy = user.func('int __stdcall DestroyWindow(uintptr_t)')
  const place = user.func('int __stdcall SetWindowPos(uintptr_t,uintptr_t,int,int,int,int,uint32)')
  const rect = user.func('int __stdcall GetWindowRect(uintptr_t,void*)')
  const client = user.func('int __stdcall GetClientRect(uintptr_t,void*)')
  const origin = user.func('int __stdcall ClientToScreen(uintptr_t,void*)')
  const region = user.func('int __stdcall GetWindowRgnBox(uintptr_t,void*)')
  const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
  const affinity = user.func('int __stdcall GetWindowDisplayAffinity(uintptr_t,void*)')
  const opacity = user.func('int __stdcall SetLayeredWindowAttributes(uintptr_t,uint32,uint8,uint32)')
  const register = dwm.func('int __stdcall DwmRegisterThumbnail(uintptr_t,uintptr_t,void*)')
  const update = dwm.func('int __stdcall DwmUpdateThumbnailProperties(uintptr_t,void*)')
  const unregister = dwm.func('int __stdcall DwmUnregisterThumbnail(uintptr_t)')
  const clip = user.func('int __stdcall SetWindowRgn(uintptr_t,uintptr_t,int)')
  const rounded = gdi.func('uintptr_t __stdcall CreateRoundRectRgn(int,int,int,int,int,int)')
  const release = gdi.func('int __stdcall DeleteObject(uintptr_t)')
  const hwnd = windowHandle(win)
  const box = Buffer.alloc(16)
  const props = Buffer.alloc(48)
  let layer = 0
  let preview = 0n
  let anchor: number[] | undefined
  let anchorDpi = 0
  let shrinking = false
  let timeout: NodeJS.Timeout | undefined

  function clear() {
    clearTimeout(timeout)
    if (preview) unregister(preview)
    if (layer) destroy(layer)
    anchor = undefined
    preview = 0n
    layer = 0
  }

  // DWM can leave the old visual at the new origin until the next
  // present. Never project across invisible resize margins or shadows.
  function content() {
    if (!client(hwnd, box) || !origin(hwnd, box)) return false
    box.writeInt32LE(box.readInt32LE() + box.readInt32LE(8), 8)
    box.writeInt32LE(box.readInt32LE(4) + box.readInt32LE(12), 12)
    return true
  }

  function start(x: number, y: number, w: number, h: number, scale: number) {
    // WS_EX_NOACTIVATE | LAYERED | TOOLWINDOW | TRANSPARENT. Never focus
    // the backing, take mouse input or expose a taskbar entry.
    layer = create(0x080800a0, 'Static', '', 0x80000000, x, y, w, h, 0, 0, 0, null)
    if (!layer) return
    const ref = Buffer.alloc(8)
    if (!opacity(layer, 0, 255, 2) || register(layer, hwnd, ref)) return clear()
    preview = ref.readBigUInt64LE()
    const radius = Math.round(8 * scale)
    const region = rounded(0, 0, w + 1, h + 1, 2 * radius, 2 * radius)
    if (!region) return clear()
    if (!clip(layer, region, 0)) {
      release(region)
      return clear()
    }
    // DWM_THUMBNAIL_PROPERTIES. Stretch the original client interior
    // to its original bounds, excluding the antialiased corner fringe.
    props.writeUInt32LE(0x1b) // destination, source, visible, client only
    props.writeInt32LE(w, 12)
    props.writeInt32LE(h, 16)
    props.writeInt32LE(radius, 20)
    props.writeInt32LE(radius, 24)
    props.writeInt32LE(w - radius, 28)
    props.writeInt32LE(h - radius, 32)
    props.writeInt32LE(1, 40)
    props.writeInt32LE(1, 44)
    if (update(preview, props) || !place(layer, hwnd, x, y, w, h, 0x53)) return clear()
    anchor = [x, y, x + w, y + h]
    anchorDpi = scale * 96
  }

  win.on('will-resize', (_, next) => {
    if (!enabled() || !win.isFocused() || !rect(hwnd, box)) return clear()
    const scale = dpi(hwnd) / 96
    const x = box.readInt32LE(),
      y = box.readInt32LE(4)
    const w = box.readInt32LE(8) - x,
      h = box.readInt32LE(12) - y
    const dw = next.width * scale - w,
      dh = next.height * scale - h
    // Keep the original area covered while reversing a fast drag. A
    // new frame for the larger size can still be pending at this point.
    shrinking = dw < -2 || dh < -2
    if (!layer) {
      if (shrinking || !scale || Math.max(dw, dh) <= 2) return
      // Leave unshaped native frames, snapped and maximized windows to DWM.
      if (region(hwnd, box) !== 3 || !affinity(hwnd, box) || box.readUInt32LE()) return
      if (!content()) return
      const left = box.readInt32LE(),
        top = box.readInt32LE(4)
      start(left, top, box.readInt32LE(8) - left, box.readInt32LE(12) - top, scale)
    }
    // Frames may arrive after WM_EXITSIZEMOVE. Expire even when
    // the system cancels the drag without sending a final resize event.
    clearTimeout(timeout)
    if (layer) timeout = setTimeout(clear, 500)
  })
  const check = () => {
    if (!anchor) return
    if (!enabled() || dpi(hwnd) !== anchorDpi || !content()) return clear()
    // Compare physical HWND coordinates. Never extend beyond the client.
    const margins = anchor.map((edge, i) => (i < 2 ? 1 : -1) * (edge - box.readInt32LE(i * 4)))
    if (Math.min(...margins) < 0) return clear()
    if (shrinking && Math.max(...margins) <= 2) {
      // WM_SIZE precedes the desktop commit. Even at the original size the
      // previous, larger frame may still be displayed for a few refreshes.
      clearTimeout(timeout)
      timeout = setTimeout(clear, 64)
    }
  }
  win.on('resize', check)
  win.on('move', check)
  win.on('will-move', clear)
  win.on('blur', clear)
  win.on('hide', clear)
  win.on('minimize', clear)
  win.on('maximize', clear)
  win.on('enter-full-screen', clear)
  win.once('closed', clear)
}
