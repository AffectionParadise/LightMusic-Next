import { app, BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import { fitWindow, mainBounds, type Rect } from '../../core/layout'
import { miniPlacement } from '../../core/mini'
import { deskHeight, deskTools, restoreDesk } from '../../core/desktop'
import type { State } from '../../shared/model'
import { windowPin } from './preferenceEffects'
import { displayPartition, playbackRendererOptions, playerUI } from './displaySession'
import { needsClientFrame } from './mainCorners'
import { testWindowOptions } from './testWindow'

export type Role = 'main' | 'mini' | 'desktop'

// 最小化时系统位置可能在虚拟桌面以外，迷你播放器和音乐岛均以正常边界选屏。
export function playerDisplay(player: BrowserWindow | undefined) {
  return player && !player.isDestroyed()
    ? screen.getDisplayMatching(player.isMinimized() ? player.getNormalBounds() : player.getBounds())
    : screen.getPrimaryDisplay()
}

type FrameOptions = {
  s: State
  mainWindow: () => BrowserWindow | undefined
  savedBounds: (role: 'main' | 'mini') => Rect | undefined
  dir: string
  icon: Electron.NativeImage
  appTitle: string
}

// 只负责创建隐藏窗口及校正原生边界。实例登记、首帧显示与关闭仍由窗口控制器处理。
export function playerWindowFrames({ s, mainWindow, savedBounds, dir, icon, appTitle }: FrameOptions) {
  const miniWorkArea = () => playerDisplay(mainWindow()).workArea
  let miniSurfaceFailed = false
  function acceleratedCompositor() {
    return (
      app.isHardwareAccelerationEnabled() &&
      !/disabled|software|unavailable/.test(app.getGPUFeatureStatus().gpu_compositing)
    )
  }
  function transparentMini() {
    if (process.platform !== 'win32' || s.prefs.miniCompatibility || miniSurfaceFailed) return false
    return acceleratedCompositor()
  }
  function fit(role: 'main' | 'mini', box = savedBounds(role)) {
    if (role === 'mini') return miniPlacement(box, screen.getAllDisplays(), miniWorkArea(), s.prefs)
    const areas = screen
      .getAllDisplays()
      .map((d) => d.workArea)
      .filter((a) => a.width > 0 && a.height > 0)
    if (!areas.length) return
    const primary = screen.getPrimaryDisplay().workArea
    return fitWindow(box, primary.width > 0 && primary.height > 0 ? primary : areas[0], areas, 690, 490)
  }
  function create(role: Role) {
    // Windows 可能在抽屉展开前把 miniDock 动态窗口区域外部填白，此处让桌面透出。
    const desk = role === 'desktop',
      main = role === 'main',
      // Windows 10 软件合成时，移动边缘对侧可能出现未绘制的黑条。CSS 保持普通页面背景不透明，
      // 让合成器在下层保留上一帧客户区。
      softwareFrame = main && needsClientFrame() && !acceleratedCompositor(),
      transparent =
        desk ||
        softwareFrame ||
        (role === 'mini' && transparentMini()) ||
        (main &&
          s.prefs.playerMaterial === 'transparent' &&
          ['win32', 'darwin'].includes(process.platform)),
      bounds = screen.getPrimaryDisplay().workArea
    const reading = desk ? restoreDesk(bounds, deskHeight(s.prefs)) : undefined
    const initial = mainBounds(s.prefs.windowSize, bounds)
    const placement = desk || (main && !s.prefs.rememberWindow) ? undefined : fit(role)
    const width = reading?.width ?? (main ? initial.width : Math.min(bounds.width, s.prefs.miniWidth)),
      height = reading ? reading.height + deskTools : main ? initial.height : 88
    const w = new BrowserWindow({
      hasShadow: !desk && s.prefs.shadow,
      maximizable: main,
      ...(main && process.platform === 'darwin'
        ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 14, y: 14 } }
        : {}),
      frame: false,
      show: false,
      width,
      height,
      icon,
      title: appTitle,
      minWidth: main ? Math.min(690, placement?.width ?? width) : role === 'mini' ? 340 : 1,
      maxWidth: role === 'mini' ? 640 : undefined,
      minHeight: main ? Math.min(490, placement?.height ?? height) : desk ? 1 : height,
      maxHeight: role === 'mini' ? height : undefined,
      transparent,
      backgroundColor: transparent ? '#00000000' : '#101927',
      skipTaskbar: desk,
      alwaysOnTop: windowPin(role, s.prefs),
      ...testWindowOptions,
      ...placement,
      ...(desk || (main && needsClientFrame()) ? { thickFrame: false } : {}),
      webPreferences: {
        partition: main ? undefined : displayPartition,
        ...playbackRendererOptions(main ? s : undefined, app.commandLine),
        preload: join(dir, '../preload/index.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        ...playerUI,
        // 即使 Chromium 已判定窗口被遮挡，隐藏的迷你渲染端仍须能确认首帧绘制。
        backgroundThrottling: role === 'mini' ? false : !main || s.prefs.backgroundThrottling
      }
    })
    // 分数 DPI 下初始原生边框可能超出存储边界，误差大于边缘舍入。显示或记录前校正一次。
    if (main && process.platform === 'win32' && placement) {
      const actual = w.getNormalBounds()
      if (Math.abs(actual.width - placement.width) > 2 || Math.abs(actual.height - placement.height) > 2)
        w.setBounds(placement)
    }
    return { w, transparent }
  }
  return {
    create,
    miniWorkArea,
    transparentMini,
    miniBounds: () => fit('mini'),
    disableTransparentMini() {
      miniSurfaceFailed = true
    }
  }
}
