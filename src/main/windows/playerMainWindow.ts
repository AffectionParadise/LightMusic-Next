import type { BrowserWindow } from 'electron'
import { mainBounds } from '../../core/layout'
import { active } from '../../shared/model'
import type { Library } from '../library/library'
import { ask } from '../decision'
import type { DesktopSettings } from './desktopSettings'
import { watchMainWindow } from './mainRecovery'
import { matchingDisplay } from './windowRecovery'
import { applyPlayerSurface } from './playerSurface'
import { resizeBacking } from './resizeBacking'
import { videoPip } from './videoPip'

// 材质、窗口恢复和画中画的位置都属于创建它们的主窗口。替换后旧窗口仍可能回报原生事件。
export function bindMainPlayer(w: BrowserWindow, transparent: boolean, {
  lib, current, activeWindow, interrupt, desktopSettings, shortcutCapture, broadcast, sendState, syncThrottling
}: {
  lib: Library
  current: () => boolean
  activeWindow: () => boolean
  interrupt: () => void
  desktopSettings: DesktopSettings
  shortcutCapture: WeakSet<Electron.WebContents>
  broadcast: (channel: string, value: unknown) => void
  sendState: (window: BrowserWindow) => void
  syncThrottling: () => void
}) {
  const s = lib.s
  let playerPageVisible = false
  function material() {
    if (!activeWindow()) return
    // 改变材质不会触发尺寸事件，旧的实色投射不能透过新的半透明窗口。
    cancelBacking?.()
    applyPlayerSurface(w, s, playerPageVisible, transparent)
    // Electron 切换系统材质时会重设 DWM 边距，需在材质生效后重新同步。
    frame?.refresh()
  }
  if (process.platform === 'win32') {
    const page = w.webContents
    const release = () => {
      shortcutCapture.delete(page)
    }
    w.on('blur', release)
    page.on('did-start-loading', release)
    page.on('render-process-gone', release)
    w.on('system-context-menu', (event) => {
      if (shortcutCapture.has(page)) event.preventDefault()
    })
  }
  w.webContents.ipc.on('player-page', (event, visible: unknown, ...rest: unknown[]) => {
    if (
      rest.length ||
      typeof visible !== 'boolean' ||
      visible === playerPageVisible ||
      !activeWindow() || event.sender !== w.webContents ||
      event.senderFrame !== w.webContents.mainFrame
    )
      return
    playerPageVisible = visible
    if (s.prefs.playerMaterial === 'follow') return
    material()
    broadcast('state', s)
  })
  const frame = desktopSettings.attach(w, transparent)
  const cancelBacking = process.platform === 'win32'
    ? resizeBacking(w, () => activeWindow() && !s.materialActive)
    : undefined
  // 禁用后台节流时音频持续运行，仅凭 document.hidden 无法判断频谱何时停绘。
  const visibility = () => {
    if (activeWindow() && !w.webContents.isDestroyed()) w.webContents.send('main-visible', w.isVisible() && !w.isMinimized())
  }
  w.on('hide', visibility)
  w.on('show', visibility)
  w.on('minimize', visibility)
  w.on('restore', visibility)
  w.webContents.on('did-finish-load', visibility)
  const recovery = watchMainWindow(w, {
    normal: () =>
      activeWindow() &&
      !w.isMinimized() &&
      !desktopSettings.isFullscreen(w) &&
      !desktopSettings.isMaximized(w),
    active: () => activeWindow() && !s.mini,
    interrupt: () => { if (activeWindow()) interrupt() },
    save: (bounds) => {
      if (!activeWindow()) return
      lib.bounds.main = bounds
      lib.later('bounds')
    }
  })
  const displayMaximized = (maximized: boolean) => {
    if (!activeWindow()) return
    s.maximized = maximized
    sendState(w)
  }
  w.on('maximize', () => displayMaximized(true))
  w.on('unmaximize', () => displayMaximized(false))
  const floatingVideo = videoPip(w, () => (activeWindow() && active(s)?.video ? s.session : undefined), () => { if (activeWindow()) syncThrottling() }, {
    prefs: () => s.prefs,
    read: () => lib.bounds.pip,
    write: (placement) => {
      if (!current()) return
      if (placement) lib.bounds.pip = placement
      else delete lib.bounds.pip
      lib.later()
    }
  })

  function resize() {
    if (!activeWindow() || desktopSettings.isFullscreen(w)) return
    if (desktopSettings.isMaximized(w)) desktopSettings.unmaximize(w)
    if (!activeWindow()) return
    const bounds = w.getNormalBounds()
    const area = matchingDisplay(bounds)?.workArea
    if (!area) return
    recovery.manual()
    w.setBounds(mainBounds(s.prefs.windowSize, area, bounds))
    if (!activeWindow()) return
    recovery.remember()
    lib.bounds.main = w.getNormalBounds()
  }
  let confirming = false
  const canToggle = () => activeWindow() && s.windowing?.wallpaper !== 'unsupported'
  async function toggleWallpaper() {
    if (!canToggle() || confirming) return false
    if (s.wallpaperEnabled) {
      s.wallpaperEnabled = false
    } else {
      confirming = true
      try {
        const en = s.prefs.language === 'en'
        const result = await ask({
          kind: 'settings',
          title: en ? 'Enable live wallpaper?' : '开启动态壁纸？',
          description: en
            ? 'The current track and lyrics will appear behind desktop icons, including after restart. This may use more power. Turn it off from the tray or Desktop settings.'
            : '当前歌曲和歌词会显示在桌面图标下方，重启后自动恢复。动态效果会增加耗电，可随时从托盘或桌面设置关闭。',
          confirm: en ? 'Enable' : '开启壁纸'
        })
        if (result !== 'confirm' || !canToggle() || s.wallpaperEnabled) return false
        s.wallpaperEnabled = true
      } finally {
        confirming = false
      }
    }
    desktopSettings.sync()
    return true
  }
  return { material, syncFrameColor: frame?.syncColor, resize, recovery, floatingVideo, toggleWallpaper }
}
