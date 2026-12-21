import { createRequire } from 'node:module'
import { screen, type BrowserWindow, type Rectangle } from 'electron'
import { setTimeout as wait } from 'node:timers/promises'

const requireNative = createRequire(import.meta.url)
function native() {
  return requireNative('koffi') as typeof import('koffi')
}
function handle(w: BrowserWindow) {
  const bytes = w.getNativeWindowHandle()
  return bytes.length === 8 ? bytes.readBigUInt64LE() : BigInt(bytes.readUInt32LE())
}
// Support both the shared WorkerW and per-monitor WorkerW children of Progman.
// Never place the window on top of the shell's icon view.
export function windowsApi() {
  const lib = native().load('user32.dll')
  const find = lib.func('intptr_t __stdcall FindWindowExW(intptr_t, intptr_t, str16, str16)')
  const rect = lib.func('int __stdcall GetClientRect(intptr_t, void *)')
  const origin = lib.func('int __stdcall ClientToScreen(intptr_t, void *)')
  const monitor = lib.func('intptr_t __stdcall MonitorFromRect(void *,uint32)')
  const info = lib.func('int __stdcall GetMonitorInfoW(intptr_t,void *)')
  const request = lib.func(
    'intptr_t __stdcall SendMessageTimeoutW(intptr_t,uint32,uintptr_t,intptr_t,uint32,uint32,void *)'
  )
  const read = lib.func('int32 __stdcall GetWindowLongW(intptr_t,int)')
  const write = lib.func('int32 __stdcall SetWindowLongW(intptr_t,int,int32)')
  const setParent = lib.func('intptr_t __stdcall SetParent(intptr_t,intptr_t)')
  const getParent = lib.func('intptr_t __stdcall GetParent(intptr_t)')
  const position = lib.func('int __stdcall SetWindowPos(intptr_t,intptr_t,int,int,int,int,uint32)')
  // DIP bounds can round off a pixel on fractional scales. Use them only to
  // identify the monitor, then take the full rcMonitor, including the taskbar.
  function monitorBounds(b: Rectangle) {
    const area = Buffer.alloc(16)
    area.writeInt32LE(b.x)
    area.writeInt32LE(b.y, 4)
    area.writeInt32LE(b.x + b.width, 8)
    area.writeInt32LE(b.y + b.height, 12)
    const data = Buffer.alloc(40)
    data.writeUInt32LE(data.length)
    if (!info(monitor(area, 2), data)) return b
    const x = data.readInt32LE(4),
      y = data.readInt32LE(8)
    return { x, y, width: data.readInt32LE(12) - x, height: data.readInt32LE(16) - y }
  }
  function client(hwnd: number | bigint) {
    const box = Buffer.alloc(16)
    // GetClientRect starts at (0, 0). Convert that point in place, retaining width and height.
    if (!rect(hwnd, box) || !origin(hwnd, box)) return
    return {
      x: box.readInt32LE(),
      y: box.readInt32LE(4),
      width: box.readInt32LE(8),
      height: box.readInt32LE(12)
    }
  }
  const locate = (host: number, b: Rectangle) => {
    const bounds = client(host)
    if (!bounds) return
    const x = b.x - bounds.x,
      y = b.y - bounds.y
    if (x >= 0 && y >= 0 && x + b.width <= bounds.width && y + b.height <= bounds.height)
      return { host, x, y }
  }
  function discover(prog: number, b: Rectangle) {
    const icons = (owner: number) => find(owner, 0, 'SHELLDLL_DefView', null)
    let owner = prog
    for (let index = 0; owner && index < 128; index++) {
      if (icons(owner)) {
        if (owner === prog) {
          let host = 0
          for (let i = 0; i < 64; i++) {
            host = find(prog, host, 'WorkerW', null)
            if (!host) break
            const candidate = locate(host, b)
            if (candidate && !icons(host)) return candidate
          }
        }
        const host = find(0, owner, 'WorkerW', null)
        if (host && !icons(host)) return locate(host, b)
      }
      owner = find(0, owner === prog ? 0 : owner, 'WorkerW', null)
    }
  }
  function mount(w: BrowserWindow, b: Rectangle, layer: { host: number; x: number; y: number }) {
    const { host, x, y } = layer
    const hwnd = handle(w)
    const style = read(hwnd, -16)
    write(hwnd, -16, (style | 0x40000000) & ~0x80000000)
    setParent(hwnd, host)
    if (getParent(hwnd) !== host || !position(hwnd, 0, x, y, b.width, b.height, 0x30))
      throw Error('Desktop placement failed')
    return () => {
      if (w.isDestroyed() || getParent(hwnd) !== host) return false
      const box = client(hwnd)
      if (box?.x === b.x && box.y === b.y && box.width === b.width && box.height === b.height)
        return true
      const target = locate(host, b)
      return !!target && !!position(hwnd, 0, target.x, target.y, b.width, b.height, 0x14)
    }
  }
  return {
    monitorBounds,
    locate,
    mount,
    async attach(w: BrowserWindow, b: Rectangle) {
      const prog = find(0, 0, 'Progman', null)
      if (!prog) throw Error('Desktop unavailable')
      let layer = discover(prog, b)
      if (!layer) {
        request(prog, 0x052c, 0xd, 1, 2, 600, null)
        for (let i = 0; !layer && i < 8; i++) {
          await wait(90)
          if (w.isDestroyed()) return
          layer = discover(prog, b)
        }
      }
      if (!layer) throw Error('Desktop layer unavailable')
      return mount(w, b, layer)
    }
  }
}
let windows: ReturnType<typeof windowsApi> | undefined
function placeMac(w: BrowserWindow) {
  const ffi = native()
  const objc = ffi.load('/usr/lib/libobjc.A.dylib')
  const graphics = ffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
  const selector = objc.func('intptr_t sel_registerName(str)')
  const read = objc.func('intptr_t objc_msgSend(intptr_t,intptr_t)')
  const write = objc.func('void objc_msgSend(intptr_t,intptr_t,intptr_t)')
  const level = graphics.func('int32 CGWindowLevelForKey(int32)')(18) - 1
  const win = read(handle(w), selector('window'))
  if (!win) throw Error('No native window')
  w.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true })
  write(win, selector('setLevel:'), level)
  if (read(win, selector('level')) !== level) throw Error('Desktop level unavailable')
}
export async function placeOnDesktop(w: BrowserWindow, b: Rectangle) {
  if (process.platform === 'win32') {
    windows ??= windowsApi()
    return windows.attach(w, windows.monitorBounds(screen.dipToScreenRect(null, b)))
  }
  if (process.platform === 'darwin') placeMac(w)
  // X11 uses the desktop window type at creation.
}
