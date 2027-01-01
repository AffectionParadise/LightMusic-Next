import { BrowserWindow, type Display, type Rectangle } from 'electron'
import { matchingDisplay } from './windowRecovery'
import { islandWindowPolicy } from '../../core/islandPolicy'
import { displayPartition, playerUI } from './displaySession'
import { correctStripSize, crossIslandSeam } from './islandTaskbar'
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
  if (role === 'island' && windows) {
    const monitor = matchingDisplay(bounds)
    if (monitor) correctStripSize(w, bounds, monitor.scaleFactor)
  }
  if (!backgroundTest && process.platform === 'darwin') {
    try {
      w.setAlwaysOnTop(true, windowPolicy.level)
      w.setVisibleOnAllWorkspaces(windowPolicy.visibleOnAllWorkspaces, {
        visibleOnFullScreen: windowPolicy.visibleOnFullScreen
      })
    } catch {
      // 较旧的 macOS 窗口服务器可能拒绝工作区选项。
    }
  } else if (!backgroundTest && process.platform === 'linux') {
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

// Windows 分数缩放时，系统回报的实际边界可能比请求多一像素。保留原请求，只累加用户位移。
export function createIslandBounds(
  strip: BrowserWindow,
  initial: Rectangle,
  current: (w: BrowserWindow) => boolean,
  draggingOn: (w: BrowserWindow) => Display | undefined
) {
  const windows = process.platform === 'win32'
  const saved = new WeakMap<BrowserWindow, { requested: Rectangle; actual: Rectangle }>()
  function remember(w: BrowserWindow, requested: Rectangle) {
    if (!current(w)) return false
    saved.set(w, { requested, actual: w.getBounds() })
    return true
  }
  remember(strip, initial)

  function box(w: BrowserWindow) {
    const previous = saved.get(w)
    const b = w.getBounds()
    if (!previous) return b
    const { actual, requested } = previous
    return { ...requested, x: requested.x + b.x - actual.x, y: requested.y + b.y - actual.y }
  }

  function correct(requested = saved.get(strip)?.requested) {
    if (windows && requested && current(strip)) {
      const monitor = matchingDisplay(requested)
      if (monitor) correctStripSize(strip, requested, monitor.scaleFactor)
    }
  }

  // 原生移动与尺寸校正都可能重入窗口关闭回调，不能把旧结果交给同角色的新窗口。
  function apply(w: BrowserWindow, requested: Rectangle) {
    if (!current(w)) return false
    const b = w.getBounds()
    const display = windows && draggingOn(w)
    if (display) {
      const a = display.bounds
      if (
        (requested.x < a.x || requested.y < a.y ||
          requested.x + requested.width > a.x + a.width ||
          requested.y + requested.height > a.y + a.height) &&
        crossIslandSeam(w, requested, display)
      ) return remember(w, requested)
      if (!current(w)) return false
    }
    const previous = saved.get(w)
    if (previous && sameBounds(requested, previous.requested) && sameBounds(b, previous.actual)) return true
    if (!sameBounds(b, requested) || (previous && !sameBounds(previous.requested, requested))) {
      w.setBounds(requested)
      if (!current(w)) return false
    }
    if (w === strip) correct(requested)
    return remember(w, requested)
  }
  return { remember, box, correct, apply }
}
