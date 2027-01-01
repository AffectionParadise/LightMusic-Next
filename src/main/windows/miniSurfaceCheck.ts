import type { BrowserWindow, Display } from 'electron'
import { windowDisplays } from './windowRecovery'
import type { Rect } from '../../core/layout'
import { miniDisplayReady, miniVisible } from '../../core/mini'

type Surface = { transparent: boolean; failed: () => void }
type View = {
  available: () => boolean
  stable: () => boolean
  geometry: () => { requested: Rect; above: boolean }
  displaysChanged: () => void
  recenter: (displays: Display[]) => void
}

// 可见 HWND 仍可能在屏幕外或合成表面为空。仅切换后抽取少量透明度样本，不随播放计时检查。
// 再次显示或开始拖动时丢弃旧回复。每次回读和重试共用本次检查的序号。
export function miniSurfaceCheck(w: BrowserWindow, surface: Surface | undefined, view: View) {
  let check: NodeJS.Timeout | undefined
  let generation = 0
  function cancelCheck() {
    clearTimeout(check)
    check = undefined
    generation++
  }
  function visible() {
    return !w.isDestroyed() && w.isVisible() && !w.isMinimized() && view.available()
  }
  function verify() {
    cancelCheck()
    if (!surface || !visible()) return
    const token = generation
    const ready = () => token === generation && visible() && view.stable()
    const inspect = async (retry: boolean) => {
      if (token !== generation) return
      check = undefined
      if (!ready()) return
      // 分数 DPI 下 Windows 可能再次向外舍入不可见缩放边距，应核对已绘制的客户区。
      const bounds = w.getContentBounds?.() ?? w.getBounds()
      const displays = windowDisplays()
      if (!displays.some(miniDisplayReady)) return view.displaysChanged()
      const { requested, above } = view.geometry()
      const placed = miniVisible(bounds, displays) &&
        Math.abs(bounds.width - requested.width) <= 2 && Math.abs(bounds.height - requested.height) <= 2
      let ok = placed
      if (ok && surface.transparent) {
        // 显卡驱动重置可能使回读无限等待，替换底层窗口前取消本轮任务。
        check = setTimeout(() => {
          if (token !== generation) return
          check = undefined
          if (ready()) {
            cancelCheck()
            surface.failed()
          }
        }, 1800)
        try {
          const pixels = (await w.webContents.capturePage({
            x: Math.floor(bounds.width / 2), y: above ? bounds.height - 48 : 40, width: 4, height: 4
          })).toBitmap()
          ok = pixels.some((value, index) => index % 4 === 3 && value > 0)
        } catch {
          ok = false
        }
        if (token !== generation) return
        clearTimeout(check)
        check = undefined
      }
      if (!ready() || ok) return
      if (retry) return surface.failed()
      if (!placed) view.recenter(displays)
      if (!ready()) return
      w.webContents.invalidate()
      check = setTimeout(() => void inspect(true), 160)
    }
    check = setTimeout(() => void inspect(false), 100)
  }
  return { verify, cancel: cancelCheck, pending: () => check !== undefined }
}
