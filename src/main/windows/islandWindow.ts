import { BrowserWindow, screen, type Rectangle } from 'electron'
import { islandWindowPolicy } from '../../core/islandPolicy'
import { displayPartition, playerUI } from './displaySession'
import { correctStripSize } from './islandTaskbar'
import { backgroundTest, testWindowOptions } from './testWindow'
import { followPlayerDesktop } from './virtualDesktop'

export type IslandRole = 'island' | 'island-card' | 'island-menu'

// 只容忍系统对尺寸的一像素舍入，位置仍需精确匹配。
export function sameBounds(a: Rectangle, b: Rectangle) {
  return (
    a.x === b.x && a.y === b.y && Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1
  )
}

// 原生窗口先在隐藏状态完成校正，随后由音乐岛会话校验消息并决定何时显示。
export function createIslandWindow(
  role: IslandRole,
  bounds: Rectangle,
  preload: string,
  moved: (win: BrowserWindow) => void
) {
  const windows = process.platform === 'win32'
  const windowPolicy = islandWindowPolicy()
  const w = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    thickFrame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    ...testWindowOptions,
    webPreferences: {
      ...playerUI,
      partition: displayPartition,
      preload,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  // 分数缩放时 Chromium 构造器对 DIP 尺寸的舍入方式不同，隐藏期间沿后续移动路径统一校正一次。
  if (!sameBounds(w.getBounds(), bounds)) w.setBounds(bounds)
  if (role === 'island' && windows)
    correctStripSize(w, bounds, screen.getDisplayMatching(bounds).scaleFactor)
  if (process.platform === 'darwin') {
    try {
      w.setAlwaysOnTop(true, windowPolicy.level)
      w.setVisibleOnAllWorkspaces(windowPolicy.visibleOnAllWorkspaces, {
        visibleOnFullScreen: windowPolicy.visibleOnFullScreen
      })
    } catch {
      // 较旧的 macOS 窗口服务器可能拒绝工作区选项。
    }
  } else if (process.platform === 'linux') {
    try {
      w.setAlwaysOnTop(true, windowPolicy.level)
    } catch {
      // 部分 Wayland 合成器忽略原生置顶层级。
    }
  }
  if (!backgroundTest && windows) {
    w.setAlwaysOnTop(true, windowPolicy.level)
    // 资源管理器可能在无 Electron 移动或显隐事件时降低窗口层级，待原生层级变更完成后再处理。
    w.hookWindowMessage(0x0047, () => {
      // 窗口位置已改变（WM_WINDOWPOSCHANGED）。
      moved(w)
    })
  }
  if (role !== 'island-menu') followPlayerDesktop(w)
  const web = w.webContents
  web.setWindowOpenHandler(() => ({ action: 'deny' }))
  web.on('will-navigate', (e) => e.preventDefault())
  web.on('will-attach-webview', (e) => e.preventDefault())
  return w
}
