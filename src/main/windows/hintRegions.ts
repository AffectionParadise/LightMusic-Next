import { screen, type BrowserWindow } from 'electron'
import { visibleRegions } from '../../shared/hintRegions'

// 多个窗口共用显示器拓扑，仅订阅一次，在最后一个界面关闭后解除屏幕监听。
const observers = new Set<() => void>()
const refreshAll = () => {
  for (const update of observers) update()
}

// 分数缩放或强制设备缩放时，Electron 可能报告比工作区更小的屏幕边界。
// 仅补入越界的工作区，保留任务栏所在的原屏幕区域，不把错位屏幕之间的空隙算成可见区域。
function hintDisplays() {
  return screen.getAllDisplays().flatMap(({ bounds, workArea }) => {
    if (workArea && visibleRegions(workArea, [bounds]) !== null) return [bounds, workArea]
    return [bounds]
  })
}

// 仅靠渲染端裁剪无法区分屏幕接缝与错位屏幕间的空隙。主进程维护拓扑，预加载维护相对边缘。
export function attachHintRegions(win: BrowserWindow, dragging?: () => boolean) {
  // 被遮挡的 WebView 可能漏掉最后一次 mouseleave。直接通知 Chromium，使悬停样式和脚本预览均退出，
  // 不改变焦点、移动系统指针或模拟点击。
  const web = win.webContents
  function leave() {
    if (!win.isDestroyed() && !web.isDestroyed())
      web.sendInputEvent({ type: 'mouseLeave', x: -1, y: -1 })
  }
  web.ipc.on('hover-exit', (event, ...args: unknown[]) => {
    if (!args.length && event.sender === web && event.senderFrame === web.mainFrame) leave()
  })
  let bounds = win.getContentBounds()
  let displays = hintDisplays()
  let previous: string | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const sync = () => {
    if (timer) clearTimeout(timer)
    timer = undefined
    if (win.isDestroyed() || win.webContents.isDestroyed() || win.isMinimized()) return
    const next = win.getContentBounds()
    if (bounds.x !== next.x || bounds.y !== next.y || bounds.width !== next.width || bounds.height !== next.height) {
      bounds = next
      // 窗口跟随指针时可能暂时落后。此时合成离开事件会取消指针捕获，松开后由 Chromium 重新命中。
      if (!dragging?.()) {
        const { x, y } = screen.getCursorScreenPoint()
        if (x < next.x || y < next.y || x >= next.x + next.width || y >= next.y + next.height) leave()
      }
    }
    const regions = visibleRegions(next, displays)
    const value = regions ? JSON.stringify(regions) : ''
    if (value === previous) return
    previous = value
    win.webContents.send('hint-regions', value)
  }
  // 原生移动和缩放延后合并。若 Chromium 已在新边界中收到指针，旧的系统坐标不能再撤销这次进入。
  // 只确认当前几何位置，保留定时器同步显示器裁剪。此后再移动窗口仍会核对实际指针。
  web.on('before-mouse-event', (_, mouse) => {
    if (!timer || win.isDestroyed() || win.isMinimized()) return
    if (mouse.type !== 'mouseMove' && mouse.type !== 'mouseEnter' && mouse.type !== 'mouseDown') return
    const next = win.getContentBounds()
    // 捕获期间也可能收到窗口外的移动，不能用它确认一次进入。
    if (mouse.x >= 0 && mouse.y >= 0 && mouse.x < next.width && mouse.y < next.height) bounds = next
  })
  const move = () => {
    timer ??= setTimeout(sync, 16)
  }
  const refresh = () => {
    previous = undefined
    displays = hintDisplays()
    sync()
  }
  win.webContents.on('did-finish-load', () => {
    previous = ''
    sync()
  })
  win.on('move', move)
  win.on('resize', move)
  win.on('show', sync)
  win.on('restore', sync)
  if (!observers.size) {
    screen.on('display-added', refreshAll)
    screen.on('display-removed', refreshAll)
    screen.on('display-metrics-changed', refreshAll)
  }
  observers.add(refresh)
  win.once('closed', () => {
    if (timer) clearTimeout(timer)
    observers.delete(refresh)
    if (observers.size) return
    screen.off('display-added', refreshAll)
    screen.off('display-removed', refreshAll)
    screen.off('display-metrics-changed', refreshAll)
  })
}
