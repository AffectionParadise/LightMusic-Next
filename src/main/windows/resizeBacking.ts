import { createRequire } from 'node:module'
import { app, type BrowserWindow, type Rectangle } from 'electron'
import { windowHandle } from './windowRegion'

// 即使启用 GPU 合成，DWM 也可能早于 Chromium 提交更大画面就移动窗口。
// 扩大期间将上次覆盖区域重新投射到客户区下方，仅使用当前 HWND，不回读屏幕。
export function resizeBacking(win: BrowserWindow, enabled: () => boolean) {
  try {
    return install(win, enabled)
  } catch {
    // 原生合成为可选能力，保留现有缩放路径。
  }
}

function install(win: BrowserWindow, enabled: () => boolean) {
  const forced = Number(app.commandLine.getSwitchValue('force-device-scale-factor'))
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
  const rectangle = gdi.func('uintptr_t __stdcall CreateRectRgn(int,int,int,int)')
  const combine = gdi.func('int __stdcall CombineRgn(uintptr_t,uintptr_t,uintptr_t,int)')
  const release = gdi.func('int __stdcall DeleteObject(uintptr_t)')
  const hwnd = windowHandle(win)
  const box = Buffer.alloc(16)
  const props = Buffer.alloc(48)
  let layer = 0
  const previews: bigint[] = []
  let anchor: number[] | undefined
  let anchorDpi = 0
  let shrinking = false
  let expiry: NodeJS.Timeout | undefined
  let settled: NodeJS.Timeout | undefined

  function resetTimers() {
    clearTimeout(expiry)
    clearTimeout(settled)
    expiry = settled = undefined
  }

  function canProject() {
    return affinity(hwnd, box) && box.readUInt32LE() === 0
  }

  function clear() {
    resetTimers()
    for (const preview of previews) unregister(preview)
    previews.length = 0
    if (layer) destroy(layer)
    anchor = undefined
    layer = 0
  }

  // DWM 可能在下次提交前将旧画面留在新原点，投射不能跨过不可见缩放边距或阴影。
  function content() {
    if (!client(hwnd, box) || !origin(hwnd, box)) return false
    box.writeInt32LE(box.readInt32LE() + box.readInt32LE(8), 8)
    box.writeInt32LE(box.readInt32LE(4) + box.readInt32LE(12), 12)
    return true
  }

  function start(x: number, y: number, w: number, h: number, scale: number, currentDpi: number) {
    // 每个投射的来源在一个方向上各裁掉两个圆角半径。还原途中客户区可能尚未展开。
    const radius = Math.round(8 * scale)
    if (!radius || w <= 4 * radius || h <= 4 * radius) return
    // 使用 WS_EX_NOACTIVATE、LAYERED、TOOLWINDOW 和 TRANSPARENT，底层窗口不聚焦、不接收鼠标输入，
    // 也不显示任务栏项。
    layer = create(0x080800a0, 'Static', '', 0x80000000, x, y, w, h, 0, 0, 0, null)
    if (!layer) return
    if (!opacity(layer, 0, 255, 2)) return clear()
    // 缩略图可能忽略宿主的 SetWindowRgn，整幅投射会把四个透明切角重新填满。
    // 横向和纵向投射各自避开角区，保留四条直边的覆盖，底窗也限制到同一范围。
    const region = rectangle(0, radius, w, h - radius)
    const vertical = rectangle(radius, 0, w - radius, h)
    const ok = region && vertical && combine(region, region, vertical, 2)
    if (vertical) release(vertical)
    if (!ok || !clip(layer, region, 0)) {
      if (region) release(region)
      return clear()
    }
    // DWM_THUMBNAIL_PROPERTIES 的来源和目标均按客户区物理像素指定。
    props.writeUInt32LE(0x1b) // 依次为目标、来源、可见性和仅客户区。
    props.writeInt32LE(1, 40)
    props.writeInt32LE(1, 44)
    for (const [left, top] of [[0, radius], [radius, 0]]) {
      const ref = Buffer.alloc(8)
      if (register(layer, hwnd, ref)) return clear()
      const preview = ref.readBigUInt64LE()
      previews.push(preview)
      props.writeInt32LE(left, 4)
      props.writeInt32LE(top, 8)
      props.writeInt32LE(w - left, 12)
      props.writeInt32LE(h - top, 16)
      props.writeInt32LE(radius + left, 20)
      props.writeInt32LE(radius + top, 24)
      props.writeInt32LE(w - radius - left, 28)
      props.writeInt32LE(h - radius - top, 32)
      if (update(preview, props)) return clear()
    }
    if (!place(layer, hwnd, x, y, w, h, 0x53)) return clear()
    anchor = [x, y, x + w, y + h]
    anchorDpi = currentDpi
  }

  function onWillResize(_: Electron.Event, next: Rectangle) {
    if (!enabled() || !win.isFocused() || !rect(hwnd, box)) return clear()
    const currentDpi = dpi(hwnd)
    // will-resize 提供 Electron 逻辑尺寸，投射与跨屏失效判断分别使用渲染倍率和真实 DPI。
    const scale = Number.isFinite(forced) && forced > 0 ? forced : currentDpi / 96
    const x = box.readInt32LE(),
      y = box.readInt32LE(4)
    const w = box.readInt32LE(8) - x,
      h = box.readInt32LE(12) - y
    const dw = next.width * scale - w,
      dh = next.height * scale - h
    // 快速反向拖动时保持原区域被覆盖，此时较大尺寸的新帧可能尚未到达。
    shrinking = dw < -2 || dh < -2
    if (layer && (currentDpi !== anchorDpi || !canProject())) return clear()
    if (!layer) {
      if (shrinking || !scale || Math.max(dw, dh) <= 2) return
      // 未裁形的原生边框、贴靠和最大化窗口交由 DWM 处理。
      if (region(hwnd, box) !== 3 || !canProject()) return
      if (!content()) return
      const left = box.readInt32LE(),
        top = box.readInt32LE(4)
      start(left, top, box.readInt32LE(8) - left, box.readInt32LE(12) - top, scale, currentDpi)
    }
    // 新帧可能晚于 WM_EXITSIZEMOVE 到达。即使系统取消拖动且未发最终尺寸事件，也须按期失效。
    resetTimers()
    if (layer) expiry = setTimeout(clear, 500)
  }
  win.on('will-resize', onWillResize)
  const check = () => {
    if (!anchor) return
    if (!enabled() || dpi(hwnd) !== anchorDpi || !canProject() || !content()) return clear()
    // 比较 HWND 物理坐标，不得超出客户区。
    const margins = anchor.map((edge, i) => (i < 2 ? 1 : -1) * (edge - box.readInt32LE(i * 4)))
    if (Math.min(...margins) < 0) return clear()
    if (shrinking && Math.max(...margins) <= 2) {
      // WM_SIZE 早于桌面提交，即使已回到原尺寸，较大的旧画面仍可能显示数次刷新。
      // 同一次手势的移动、缩放回执可能重复到达。首个回执开始倒计时，保留原来的失效上限。
      settled ??= setTimeout(clear, 64)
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
  win.once('closed', () => {
    win.removeListener('will-resize', onWillResize)
    clear()
  })
  return clear
}
