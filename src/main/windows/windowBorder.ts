import { createRequire } from 'node:module'
import { nativeTheme, type BrowserWindow } from 'electron'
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

// 只给有原生缩放边框的无框窗口使用。系统标题栏和透明浮层各自保留原来的合成方式。
export function windowBorder(win: BrowserWindow) {
  if (process.platform !== 'win32' || Number(process.getSystemVersion?.().split('.')[2] ?? 0) < 22000) return
  try {
    const ffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')
    const dwm = ffi.load('dwmapi.dll')
    const get = dwm.func('int32 __stdcall DwmGetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const set = dwm.func('int32 __stdcall DwmSetWindowAttribute(uintptr_t, uint32, void *, uint32)')
    const extend = dwm.func('int32 __stdcall DwmExtendFrameIntoClientArea(uintptr_t, void *)')
    const hwnd = windowHandle(win)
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
  const draw = windowBorder(win)
  if (!draw) return
  const refresh = () => draw(corners === 'system' ? 1 : undefined)
  refresh()
  win.on('show', refresh)
  win.on('focus', refresh)
  win.on('blur', refresh)
  nativeTheme.on('updated', refresh)
  win.once('closed', () => nativeTheme.removeListener('updated', refresh))
}
