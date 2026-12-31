import { createRequire } from 'node:module'
import { app, nativeTheme, screen, type BrowserWindow } from 'electron'
import { miniShape } from '../../core/mini'
import { clientCorners, windowHandle } from './windowRegion'
import { monitorGrips } from './monitorGrips'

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
    const extend = dwm.func('int32 __stdcall DwmExtendFrameIntoClientArea(uintptr_t, void *)')
    const margins = Buffer.alloc(16)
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
    let hidden = false
    return {
      scale: () => dpi(hwnd) / 96,
      rounded: () =>
        modern &&
        !metrics(0x1000) && // 远程会话标志（SM_REMOTESESSION）。
        get(hwnd, 33, value, 4) === 0 && // 窗口圆角偏好（DWMWA_WINDOW_CORNER_PREFERENCE）。
        [2, 3].includes(value.readInt32LE()), // 普通圆角和小圆角（DWMWCP_ROUND、DWMWCP_ROUNDSMALL）。
      refresh(full: boolean, materialActive: boolean) {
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
        if (!modern) return
        // 显示无边框窗口可能恢复先前隐藏的 DWM 线条。
        const hide = !nativeTheme.shouldUseHighContrastColors
        if (!hide && !hidden) return
        // 第二条 DWM 轮廓可能在应用区域周围留下浅色细线。
        value.writeUInt32LE(hide ? 0xfffffffe : 0xffffffff) // 无线条或使用默认值（NONE、DEFAULT）。
        if (set(hwnd, 34, value, 4) === 0) hidden = hide
        // 无材质时，DWM 会把标题栏底色混入两个上圆角的首行。仅让它合成顶部一个物理像素，
        // 保留云母和亚克力使用的整窗边距，高对比度下交还系统边框。
        if (!transparent && !materialActive) {
          margins.writeInt32LE(hide && !full ? 1 : 0, 8) // MARGINS 的第三个字段是 cyTopHeight。
          extend(hwnd, margins)
        }
      }
    }
  } catch {
    return undefined
  }
}

export function mainCorners(
  win: BrowserWindow,
  transparent: boolean,
  fillsScreen: () => boolean,
  compatibility: () => boolean,
  materialActive: () => boolean
) {
  if (process.platform !== 'win32') return
  const metrics = frameMetrics(win, transparent)
  const clip = clientCorners(win, transparent ? 'transparentMain' : 'main')
  const forcedScale = Number(app.commandLine.getSwitchValue('force-device-scale-factor'))
  let grips: ReturnType<typeof monitorGrips> | null | undefined
  let painted: number | undefined
  let ready = false
  let pending: NodeJS.Immediate | undefined
  let fallback = ''
  const sync = () => {
    if (win.isDestroyed() || win.isMinimized()) return
    // 仅普通窗口有外露边缘。即使在兼容模式下，也不得裁掉最大化、全屏或平铺窗口的边角。
    const square = fillsScreen() || win.isSnapped()
    const dpi = forcedScale || metrics?.scale()
    const logical = screen.getDisplayMatching(win.getBounds()).scaleFactor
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
    if (transparent && ready && !win.webContents.isDestroyed()) {
      const css = radius / win.webContents.getZoomFactor()
      if (painted !== css) {
        painted = css
        win.webContents.send('main-corner-radius', css)
      }
    }
    if (clip) {
      // 窗口横跨两屏时，Windows 发出 WM_DPICHANGED 前就可能匹配到不同的逻辑矩形。
      const scale = dpi || logical
      clip(radius * scale, false)
    } else {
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
  if (transparent) {
    win.webContents.on('dom-ready', () => {
      ready = true
      painted = undefined
      sync()
    })
  }
  win.on('move', queue)
  win.on('moved', queue)
  win.on('resized', queue)
  // 收到缩放手势立即开始合并，禁止在 WM_SIZE 或最大化分派中同步调用 SetWindowRgn。
  win.on('will-resize', queue)
  win.on('resize', queue)
  win.on('restore', queue)
  win.on('maximize', queue)
  win.on('enter-full-screen', queue)
  const refresh = () => {
    if (win.isDestroyed()) return
    metrics?.refresh(fillsScreen(), materialActive())
    queue()
  }
  win.on('show', refresh)
  win.on('focus', refresh)
  win.on('blur', refresh)
  win.on('leave-full-screen', refresh)
  win.on('unmaximize', refresh)
  nativeTheme.on('updated', refresh)
  win.once('closed', () => nativeTheme.removeListener('updated', refresh))
  win.once('closed', () => clearImmediate(pending))
  sync()
  return { sync, refresh }
}
