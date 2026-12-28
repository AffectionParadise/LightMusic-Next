import type { BrowserWindow } from 'electron'
import { playbackSurface } from '../../shared/windowOptions'
import type { State } from '../../shared/model'

// 原生效果取决于窗口创建时的透明通道。退出播放页后仍须保持透明边缘。
export function applyPlayerSurface(w: BrowserWindow, s: State, playerPageVisible: boolean, alphaMainWindow: boolean) {
  const winBuild = process.platform === 'win32' ? Number(process.getSystemVersion().split('.')[2]) : 0
  const surface = playbackSurface(
    s.prefs.playerMaterial,
    playerPageVisible,
    process.platform,
    winBuild,
    alphaMainWindow,
    s.prefs.material
  )
  const selected = surface.override ?? s.prefs.material
  s.playerSurface = surface.override ?? surface.status
  s.materialActive = false
  try {
    if (process.platform === 'darwin') {
      const enabled = selected === 'acrylic' || selected === 'transparent'
      w.setVibrancy(selected === 'acrylic' ? 'under-window' : null)
      w.setBackgroundColor(enabled ? '#00000000' : '#101927')
      s.materialActive = enabled
      return
    }
    if (process.platform !== 'win32') return
    const kind = selected === 'mica' ? 'mica' : selected === 'acrylic' ? 'acrylic' : 'none'
    if (!alphaMainWindow) w.setBackgroundMaterial(kind)
    s.materialActive =
      selected === 'transparent' || (!alphaMainWindow && kind !== 'none' && winBuild >= 22621)
    // 即使离开播放页也要保持半透明边缘透明。
    w.setBackgroundColor(alphaMainWindow || s.materialActive ? '#00000000' : '#101927')
  } catch {
    s.materialActive = false
    if (surface.override) s.playerSurface = 'unavailable'
  }
}
