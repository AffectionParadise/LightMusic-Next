import { displayPartition } from './displaySession'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { attachHintRegions } from './hintRegions'
import { BrowserWindow, ipcMain, screen, type IpcMainEvent, type Tray } from 'electron'
import { trayActions, type TrayAction, type TrayView } from '../../shared/tray'

// The popup is deliberately outside the player window registry. It receives
// only the current track and controls, never the library, clock or audio stream.
export function trayPanel(
  tray: Tray,
  url: string,
  preload: string,
  snapshot: () => TrayView,
  run: (action: TrayAction, value?: number) => void,
  fallback: () => void
) {
  let panel: BrowserWindow | undefined
  let ready = false
  let open = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let last: TrayView | undefined
  function refresh() {
    if (!panel || !ready || !open) return
    const next = snapshot()
    if (last && JSON.stringify(last) === JSON.stringify(next)) return
    last = next
    panel.webContents.send('tray-view', next)
  }
  function dismiss() {
    if (!panel || !open) return
    open = false
    last = undefined
    panel.webContents.send('tray-view', null)
    clearTimeout(timer)
    timer = setTimeout(
      () => {
        panel?.hide()
        // Reuse on quick reopens, then release the extra Chromium renderer.
        timer = setTimeout(() => panel?.destroy(), 30000)
      },
      snapshot().reduce ? 0 : 145
    )
  }
  function show() {
    if (!panel || !ready || !open) return
    refresh()
    present(panel, 'focus')
  }
  function receive(event: IpcMainEvent, action: TrayAction, value?: number) {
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
    if (['dismiss', 'main', 'mini', 'island', 'settings', 'queue', 'wallpaperMode', 'quit'].includes(action)) dismiss()
    if (action !== 'dismiss') run(action, value)
  }
  function failed() {
    const wasOpen = open
    open = false
    panel?.destroy()
    if (wasOpen && !backgroundTest) fallback()
  }
  function popup() {
    if (open) return dismiss()
    clearTimeout(timer)
    open = true
    try {
      const cursor = screen.getCursorScreenPoint()
      const area = screen.getDisplayNearestPoint(cursor).workArea
      const width = Math.min(320, area.width)
      const height = Math.min(382, area.height)
      const x = Math.max(area.x, Math.min(cursor.x - width / 2, area.x + area.width - width))
      const y = Math.max(
        area.y,
        Math.min(cursor.y - area.y >= height ? cursor.y - height : cursor.y, area.y + area.height - height)
      )
      const bounds = { x: Math.round(x), y, width, height }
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
        webPreferences: { partition: displayPartition, preload, contextIsolation: true, sandbox: true, nodeIntegration: false }
      })
      panel = win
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
        clearTimeout(timer)
      })
      void win.loadURL(url).catch(() => {
        if (panel === win) failed()
      })
    } catch {
      failed()
    }
  }
  tray.on('right-click', popup)
  ipcMain.on('tray-action', receive)
  return {
    refresh,
    dispose() {
      clearTimeout(timer)
      ipcMain.off('tray-action', receive)
      tray.off('right-click', popup)
      panel?.destroy()
    }
  }
}
