import { currentForeground, releasePopupOnClose, trackPopup, watchMenuExit } from './islandTaskbar'
import { desktopPaused, matchingDisplay, watchDesktopPower, windowDisplays } from './windowRecovery'
import { displayPartition, playerUI } from './displaySession'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { attachHintRegions } from './hintRegions'
import { BrowserWindow, ipcMain, screen, type IpcMainEvent, type Tray } from 'electron'
import { trayActions, trayPlacement, type TrayAction, type TrayView } from '../../shared/tray'

// 弹窗独立于播放器窗口登记表，仅接收当前曲目和控件，不接收曲库、时钟或音频流。
export function trayPanel(
  tray: Tray,
  url: string,
  preload: string,
  snapshot: () => TrayView,
  run: (action: TrayAction, value?: number) => void,
  fallback: () => void
) {
  let panel: BrowserWindow | undefined
  let opener: ReturnType<typeof currentForeground>
  let ready = false
  let open = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let last: TrayView | undefined
  let origin: TrayView['origin']
  let anchor: { display: number; x: number; y: number } | undefined
  function relocate() {
    if (!open || !panel || !anchor) return
    const id = anchor.display
    const area = windowDisplays().find(d => d.id === id)?.workArea
    if (!area || area.width <= 0 || area.height <= 0) {
      dismiss()
      panel.hide()
      return
    }
    // 选择操作时光标可能已离开托盘。
    const placement = trayPlacement(area, {
      x: area.x + Math.round(anchor.x * area.width),
      y: area.y + Math.round(anchor.y * area.height)
    })
    panel.setBounds(placement.bounds)
    if (!backgroundTest && !panel.isAlwaysOnTop()) panel.setAlwaysOnTop(true)
    origin = placement.origin
    last = undefined
    refresh()
  }
  function refresh() {
    if (!panel || !ready || !open) return
    const next = snapshot()
    if (last && JSON.stringify(last) === JSON.stringify(next)) return
    last = next
    panel.webContents.send('tray-view', { ...next, origin })
  }
  let stopExit: (() => void) | undefined
  function cancelExit() {
    clearTimeout(timer)
    stopExit?.()
    stopExit = undefined
  }
  function dismiss() {
    if (!panel || !open) return
    open = false
    opener = undefined
    const reduce = last?.reduce
    last = undefined
    panel.webContents.send('tray-view', null)
    cancelExit()
    if (!backgroundTest && !reduce) stopExit = watchMenuExit(panel)
    timer = setTimeout(
      () => {
        cancelExit()
        // 资源管理器会跨 Win+D 记住先前活动 HWND，还可能跨虚拟桌面保持隐藏菜单激活。
        if (panel && !backgroundTest && releasePopupOnClose(panel)) {
          panel.destroy()
          return
        }
        panel?.hide()
        // 快速重开时复用，随后释放额外的 Chromium 渲染进程。
        timer = setTimeout(() => panel?.destroy(), 30000)
      },
      reduce ? 0 : 160
    )
  }
  function show() {
    if (!panel || !ready || !open) return
    const previous = opener
    opener = undefined
    if (previous !== undefined && previous !== currentForeground()) return dismiss()
    // 复用的托盘 HWND 在锁屏期间可能丢失置顶标志。
    if (!backgroundTest && !panel.isAlwaysOnTop()) panel.setAlwaysOnTop(true)
    refresh()
    present(panel, 'focus')
  }
  function receive(event: IpcMainEvent, action: TrayAction, value?: number, session?: number) {
    if (
      !panel ||
      event.sender !== panel.webContents ||
      event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== url ||
      !trayActions.includes(action)
    )
      return
    if (action === 'ready') {
      ready = true
      show()
      return
    }
    if (!open) return
    if (action === 'credit') {
      const current = snapshot().track
      if (!current || session !== current.session || value === undefined ||
          !Number.isSafeInteger(value) || value < 0 || value >= current.by.length) return
      dismiss()
      run(action, value)
      return
    }
    if (['dismiss', 'main', 'mini', 'island', 'settings', 'musicAccounts', 'queue', 'wallpaperMode', 'quit'].includes(action)) dismiss()
    if (action !== 'dismiss') run(action, value)
  }
  function failed() {
    const wasOpen = open
    open = false
    panel?.destroy()
    if (wasOpen && !backgroundTest) fallback()
  }
  const stopPower = watchDesktopPower({
    pause() {
      // 同时完成正在进行的关闭，解锁时不重开菜单。
      dismiss()
      if (panel && !panel.isDestroyed()) panel.hide()
    },
    resume() {}
  })
  function popup() {
    if (desktopPaused()) return
    if (open) return dismiss()
    cancelExit()
    open = true
    opener = backgroundTest ? undefined : currentForeground()
    try {
      const cursor = screen.getCursorScreenPoint()
      const display = matchingDisplay({ ...cursor, width: 1, height: 1 })
      if (!display) return failed()
      const { id, workArea: area } = display
      anchor = {
        display: id,
        x: Math.max(0, Math.min(1, (cursor.x - area.x) / area.width)),
        y: Math.max(0, Math.min(1, (cursor.y - area.y) / area.height))
      }
      const placement = trayPlacement(area, cursor)
      const { bounds } = placement
      origin = placement.origin
      if (panel) {
        panel.setBounds(bounds)
        show()
        return
      }
      const win = new BrowserWindow({
        ...bounds,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        thickFrame: false,
        hasShadow: false,
        ...testWindowOptions,
        webPreferences: {
          ...playerUI, partition: displayPartition, preload, contextIsolation: true, sandbox: true, nodeIntegration: false
        }
      })
      panel = win
      if (!backgroundTest) trackPopup(win, dismiss)
      // 分数缩放时首次原生尺寸框可能多出数个 DIP，首个可见帧前应用真实弹窗边界。
      win.setBounds(bounds)
      attachHintRegions(win)
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      win.webContents.on('will-navigate', (e) => e.preventDefault())
      win.webContents.on('will-attach-webview', (e) => e.preventDefault())
      win.webContents.on('render-process-gone', () => {
        if (panel === win) failed()
      })
      win.on('blur', dismiss)
      win.on('closed', () => {
        if (panel !== win) return
        panel = undefined
        last = undefined
        ready = open = false
        cancelExit()
      })
      void win.loadURL(url).catch(() => {
        if (panel === win) failed()
      })
    } catch {
      failed()
    }
  }
  screen.on('display-metrics-changed', relocate)
  screen.on('display-added', relocate)
  screen.on('display-removed', relocate)
  tray.on('right-click', popup)
  ipcMain.on('tray-action', receive)
  return {
    refresh,
    dispose() {
      stopPower()
      cancelExit()
      screen.off('display-metrics-changed', relocate)
      screen.off('display-added', relocate)
      screen.off('display-removed', relocate)
      ipcMain.off('tray-action', receive)
      tray.off('right-click', popup)
      panel?.destroy()
    }
  }
}
