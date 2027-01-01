import { createRequire } from 'node:module'
import { app, nativeTheme, type BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'
import { bindClientClip, clientCorners, watchClientSize, windowHandle } from './windowRegion'
import { monitorGrips } from './monitorGrips'
import { windowBorder } from './windowBorder'
import { matchingDisplay } from './windowRecovery'

// Windows 10 会在自定义窗口区域内绘制经典缩放边距，先限于客户区，再按需启用原生缩放。
export function needsClientFrame() {
  return process.platform === 'win32' && Number(process.getSystemVersion?.().split('.')[2]) < 22000
}

// Electron 对常规 Windows 11 边框启用 DWM 圆角，此属性仅表示偏好，无法证明合成后的实际像素。
function frameMetrics(win: BrowserWindow, transparent: boolean) {
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const dwm = ffi.load('dwmapi.dll')
    const get = dwm.func('int32 __stdcall DwmGetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const set = dwm.func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const user = ffi.load('user32.dll')
    const metrics = user.func('int __stdcall GetSystemMetrics(int)')
    const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
    const hwnd = windowHandle(win)
    const value = Buffer.alloc(4)
    const modern = !needsClientFrame()
    const style = user.func('uint32 __stdcall GetWindowLongW(uintptr_t, int)')
    const setStyle = user.func('uint32 __stdcall SetWindowLongW(uintptr_t, int, uint32)')
    const updateFrame = user.func(
      'int __stdcall SetWindowPos(uintptr_t, uintptr_t, int, int, int, int, uint32)'
    )
    const border = windowBorder(win, !transparent)
    const monitor = user.func('uintptr_t __stdcall MonitorFromWindow(uintptr_t, uint32)')
    const info = user.func('int __stdcall GetMonitorInfoW(uintptr_t, void *)')
    const bounds = user.func('int __stdcall GetWindowRect(uintptr_t, void *)')
    const display = Buffer.alloc(40)
    const frame = Buffer.alloc(16)
    let lastCorrection = ''
    return {
      scale: () => dpi(hwnd) / 96,
      fitWorkArea(maximized: boolean, scale: number) {
        // 透明窗口没有需要伸出工作区的系统缩放边。仅修正最大化向外舍入的尾差，保留全屏和普通窗口。
        if (!transparent || !maximized) {
          lastCorrection = ''
          return
        }
        display.writeUInt32LE(display.length)
        if (!info(monitor(hwnd, 0), display) || !bounds(hwnd, frame)) return
        const work = display.subarray(20, 36)
        if (work.equals(frame)) return
        const [x, y, right, bottom] = [0, 4, 8, 12].map(i => work.readInt32LE(i))
        if (right <= x || bottom <= y) return
        const delta = [0, 4, 8, 12].map(i => (i < 8 ? 1 : -1) * (work.readInt32LE(i) - frame.readInt32LE(i)))
        if (delta.some(v => v < 0 || v > Math.ceil(scale))) return
        const key = work.toString('hex') + frame.toString('hex')
        if (key === lastCorrection) return
        lastCorrection = key
        updateFrame(hwnd, 0, x, y, right - x, bottom - y, 0x14)
      },
      rounded: () =>
        modern &&
        !metrics(0x1000) && // 远程会话标志（SM_REMOTESESSION）。
        get(hwnd, 33, value, 4) === 0 && // 窗口圆角偏好（DWMWA_WINDOW_CORNER_PREFERENCE）。
        [2, 3].includes(value.readInt32LE()), // 普通圆角和小圆角（DWMWCP_ROUND、DWMWCP_ROUNDSMALL）。
      refresh(full: boolean, background?: string) {
        // 仅客户区窗口可能缺少 WS_THICKFRAME，此时 Windows 允许拖出屏幕却不给出贴靠预览。
        if ((!modern || (transparent && win.isResizable())) && !full) {
          const bits = style(hwnd, -16)
          if (bits && !(bits & 0x40000) && setStyle(hwnd, -16, bits | 0x40000)) {
            updateFrame(hwnd, 0, 0, 0, 0, 0, 0x37) // 刷新边框（FRAMECHANGED），不移动、调整尺寸或激活。
          }
        }
        // 分层窗口扩大时可能短暂露出白条。
        // 不透明窗口也需要 DWM 在 Chromium 提交下一帧前合成拖动边缘对侧的区域。
        if (transparent) {
          value.writeUInt32LE(1) // 禁用非客户区渲染（DWMNCRP_DISABLED）。
          set(hwnd, 2, value, 4) // 非客户区渲染策略（DWMWA_NCRENDERING_POLICY）。
        }
        border?.(transparent || background ? undefined : full ? 0 : 1, transparent ? undefined : background)
      }
    }
  } catch {
    return undefined
  }
}

export function mainCorners(
  win: BrowserWindow,
  transparent: boolean,
  frameMode: () => 'normal' | 'maximized' | 'fullscreen',
  compatibility: () => boolean,
  materialBackground: () => string | undefined
) {
  if (process.platform !== 'win32') return
  const metrics = frameMetrics(win, transparent)
  const clip = clientCorners(win, transparent ? 'transparentMain' : 'main')
  const forcedScale = Number(app.commandLine.getSwitchValue('force-device-scale-factor'))
  let grips: ReturnType<typeof monitorGrips> | null | undefined
  const publishClip = transparent ? bindClientClip(win, 'main-corner-clip', () => sync()) : undefined
  let pending: NodeJS.Immediate | undefined
  let fallback = ''
  let frameColor: string | undefined
  let fullFrame = false
  const paint = (full: boolean, color: string | undefined) => {
    fullFrame = full
    frameColor = color
    metrics?.refresh(full, color)
  }
  const sync = () => {
    if (win.isDestroyed() || win.isMinimized()) return
    // 最大化时同步修改 DWM 边距可能重入原生尺寸分派。等窗口状态落定再更新一次。
    const mode = frameMode()
    const full = mode !== 'normal'
    if (full !== fullFrame) paint(full, materialBackground())
    // 仅普通窗口有外露边缘。即使在兼容模式下，也不得裁掉最大化、全屏或平铺窗口的边角。
    const square = full || win.isSnapped()
    const dpi = forcedScale || metrics?.scale()
    const logical = forcedScale || matchingDisplay(win.getBounds())?.scaleFactor
    if (!logical) return
    const mismatch = !square && !forcedScale && dpi && Math.abs(dpi - logical) > 0.01
    if (mismatch && grips === undefined) {
      try {
        grips = monitorGrips(win)
      } catch {
        grips = null
      }
    }
    grips?.(mismatch ? dpi : 0)
    const system = !transparent && !compatibility() && metrics?.rounded()
    const radius = square || system ? 0 : 8
    // 窗口横跨两屏时，Windows 发出 WM_DPICHANGED 前就可能匹配到不同的逻辑矩形。
    const scale = dpi || logical
    metrics?.fitWorkArea(mode === 'maximized', scale)
    const client = clip?.(radius * scale, false)
    publishClip?.(radius, scale, client)
    if (!clip) {
      // 缺少 Win32 FFI 时，可将 DIP 矩形传给 Electron 的形状接口。
      const [width, height] = win.getContentSize()
      const key = radius ? width + ',' + height : ''
      if (fallback === key || !width || !height) return
      fallback = key
      win.setShape(radius ? miniShape(width, height, radius) : [])
    }
  }
  // SetWindowRgn 会同步触发窗口位置通知，待当前原生尺寸消息结束后合并处理。
  const queue = () => {
    pending ??= setImmediate(() => {
      pending = undefined
      sync()
    })
  }
  win.on('move', queue)
  win.on('moved', queue)
  win.on('resized', queue)
  // 收到缩放手势立即开始合并，禁止在 WM_SIZE 或最大化分派中同步调用 SetWindowRgn。
  win.on('will-resize', queue)
  watchClientSize(win, queue)
  win.on('restore', queue)
  win.on('maximize', queue)
  win.on('enter-full-screen', queue)
  win.on('leave-full-screen', queue)
  win.on('unmaximize', queue)
  const refresh = () => {
    if (win.isDestroyed()) return
    paint(frameMode() !== 'normal', materialBackground())
    queue()
  }
  const syncColor = () => {
    const color = materialBackground()
    if (!win.isDestroyed() && color !== frameColor) paint(frameMode() !== 'normal', color)
  }
  win.on('show', refresh)
  win.on('focus', refresh)
  win.on('blur', refresh)
  nativeTheme.on('updated', refresh)
  win.once('closed', () => nativeTheme.removeListener('updated', refresh))
  win.once('closed', () => clearImmediate(pending))
  sync()
  return { sync, refresh, syncColor }
}
