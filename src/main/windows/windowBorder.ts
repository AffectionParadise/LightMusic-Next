import { createRequire } from 'node:module'
import { app, nativeTheme, type BrowserWindow } from 'electron'
import { brightness } from '../../shared/color'
import { windowHandle } from './windowRegion'

// 系统自动底层会透过裁切区和外框的抗锯齿像素。只为不使用材质的不透明窗口关闭它。
export function clearWindowBackdrop(win: BrowserWindow) {
  if (process.platform !== 'win32' || Number(process.getSystemVersion?.().split('.')[2] ?? 0) < 22621) return
  try {
    // Electron 在清除材质时会把窗口底色重置为白色，首帧和缩放空隙仍需使用创建时的颜色。
    const background = win.getBackgroundColor()
    win.setBackgroundMaterial('none')
    win.setBackgroundColor(background)
  } catch {
    // 系统不支持背景材质时保留原窗口。
  }
}

// 强制设备比例只改变 Chromium 的边距。DWM 仍按窗口 DPI 裁角，多出的边距会在左右和底部漏出材质。
// 首次校正前核实旧窗口有三条与强制比例完全一致的缩放边，保留系统标题栏和自定义边距。
export function adjustedFrame(rects: number[], native: number, rendered: number, confirmed: boolean) {
  const [left, top, right, bottom, x, y, end, base, cx, cy, cr, cb] = rects
  const extra = rendered - native
  if (native <= 0 || extra <= 0 || right <= left + 2 * rendered || bottom <= top + rendered) return
  if (!confirmed && (cy !== y || cx - x !== rendered || end - cr !== rendered || base - cb !== rendered ||
      cr <= cx || cb <= cy)) return
  // 仅修改系统在计算客户区时使用的临时矩形。扣除 Chromium 边距后恰好保留系统边距。
  return [left - extra, top, right + extra, bottom + extra]
}

function alignForcedFrame(win: BrowserWindow, ffi: typeof import('koffi'), scale: number) {
  const calculate = 0x83 // 计算客户区的系统消息（WM_NCCALCSIZE）。
  if (win.isWindowMessageHooked(calculate)) return
  const user = ffi.load('user32.dll')
  const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
  const metric = user.func('int __stdcall GetSystemMetricsForDpi(int,uint32)')
  const refresh = user.func('int __stdcall SetWindowPos(uintptr_t,uintptr_t,int,int,int,int,uint32)')
  // SM_CXSIZEFRAME 与 SM_CXPADDEDBORDER 都以物理像素计量。跨屏后重新读取系统值。
  const margin = (density: number) => metric(32, density) + metric(92, density)
  const rendered = margin(Math.round(96 * scale))
  const hwnd = windowHandle(win)
  const systemMargin = () => {
    const density = dpi(hwnd)
    return density && density < scale * 96 ? margin(density) : rendered
  }
  let native = systemMargin()
  let confirmed = false
  // 由 Electron 随窗口释放消息钩子，不在窗口销毁时经外部回调转发原生消息。
  win.hookWindowMessage(calculate, (wp, lp) => {
    if (!wp[0] || native >= rendered || win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return
    // 只有 wParam 非零时才有三个 RECT，依次为待计算的外框、旧外框和旧客户区。指针不跨消息保存。
    const data = ffi.decode(lp, 'void*')
    if (!data) return
    const rects = Array.from<number>(ffi.decode(data, 'int32', 12))
    const adjusted = adjustedFrame(rects, native, rendered, confirmed)
    if (!adjusted) return
    ffi.encode(data, 'int32', adjusted, 4)
    confirmed = true
  })
  // SetWindowPos 会同步派发上述消息。在回调里再次通过 FFI 调用系统函数会重入原生调用栈。
  // 等移动和缩放消息返回，再按实际 DPI 更新边距。关闭后不再访问旧窗口句柄。
  const redraw = () => refresh(hwnd, 0, 0, 0, 0, 0, 0x37)
  let pending: NodeJS.Immediate | undefined
  const schedule = () => {
    pending ??= setImmediate(() => {
      pending = undefined
      if (win.isDestroyed()) return
      const next = systemMargin()
      if (next === native) return
      native = next
      redraw()
    })
  }
  win.on('move', schedule)
  win.on('resize', schedule)
  if (native < rendered) redraw()
}

export function windowBorder(win: BrowserWindow, systemFrame: boolean) {
  if (process.platform !== 'win32' || Number(process.getSystemVersion?.().split('.')[2] ?? 0) < 22000) return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const dwm = ffi.load('dwmapi.dll')
    const get = dwm.func('int32 __stdcall DwmGetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const set = dwm.func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const extend = dwm.func('int32 __stdcall DwmExtendFrameIntoClientArea(uintptr_t, void *)')
    const hwnd = windowHandle(win)
    const scale = Number(app.commandLine.getSwitchValue('force-device-scale-factor'))
    if (systemFrame && Number.isFinite(scale) && scale > 1) alignForcedFrame(win, ffi, scale)
    const value = Buffer.alloc(4)
    const margins = Buffer.alloc(16)
    let hidden = false
    let originalMode: number | undefined
    return (top?: 0 | 1, background?: string) => {
      if (win.isDestroyed()) return
      const hide = !nativeTheme.shouldUseHighContrastColors
      const color = hide && background && /^#[\da-f]{6}$/i.test(background) ? background : undefined
      // 深色主题与浅色系统混用时，材质底层也会参与圆角合成。仅在使用材质期间同步此窗口的明暗。
      if (color && originalMode === undefined && get(hwnd, 20, value, 4) === 0)
        originalMode = value.readInt32LE()
      if (originalMode !== undefined) {
        value.writeInt32LE(color ? Number(brightness(color) <= 0.39) : originalMode)
        if (set(hwnd, 20, value, 4) === 0 && !color) originalMode = undefined
      }
      // 显示窗口或切换激活态时，系统可能重新绘制对比色轮廓。
      if (hide || hidden) {
        // 整窗材质会透出客户区外侧的一像素。用主题底色收边，避免云母或亚克力露出高亮细线。
        // DWMWA_BORDER_COLOR 使用 COLORREF，内存中依次是红、绿、蓝、零。
        value.writeUInt32LE(hide ? 0xfffffffe : 0xffffffff)
        if (color) {
          value.write(color.slice(1), 0, 3, 'hex')
          value[3] = 0
        }
        if (set(hwnd, 34, value, 4) === 0) hidden = hide
      }
      // 默认底色会混入系统圆角首行，只扩展顶部一个物理像素。自绘圆角和整窗材质不改边距。
      if (top !== undefined) {
        margins.writeInt32LE(hide ? top : 0, 8) // MARGINS 的第三个字段为 cyTopHeight。
        extend(hwnd, margins)
      }
    }
  } catch {
    // 原生接口不可用时保留系统默认边框。
  }
}

// 主窗口随材质和最大化状态同步，辅助窗口在整个生命周期中保持同一种圆角。
export function bindAuxiliaryBorder(win: BrowserWindow, corners: 'system' | 'client' | 'transparent') {
  if (corners !== 'transparent') clearWindowBackdrop(win)
  const draw = windowBorder(win, corners === 'system')
  if (!draw) return
  const refresh = () => draw(corners === 'system' ? 1 : undefined)
  refresh()
  win.on('show', refresh)
  win.on('focus', refresh)
  win.on('blur', refresh)
  nativeTheme.on('updated', refresh)
  win.once('closed', () => nativeTheme.removeListener('updated', refresh))
}
