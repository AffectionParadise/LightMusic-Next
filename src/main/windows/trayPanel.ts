import { currentForeground, releasePopupOnClose, trackPopup, watchMenuExit } from './islandTaskbar'
import { desktopPaused, watchDesktopPower } from './windowRecovery'
import { displayPartition, playerUI } from './displaySession'
import { backgroundTest, present, testWindowOptions } from './testWindow'
import { attachHintRegions } from './hintRegions'
import { BrowserWindow, ipcMain, screen, type IpcMainEvent, type Tray } from 'electron'
import { trayActions, trayPlacement, type TrayAction, type TrayView } from '../../shared/tray'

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
    const area = screen.getAllDisplays().find(d => d.id === id)?.workArea
    if (!area || area.width <= 0 || area.height <= 0) {
      dismiss()
      panel.hide()
      return
    }
    // The cursor may have left the tray while choosing an action.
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
        // Explorer remembers the previously active HWND across Win+D,
        // and may keep a hidden menu active across virtual desktops.
        if (panel && !backgroundTest && releasePopupOnClose(panel)) {
          panel.destroy()
          return
        }
        panel?.hide()
        // Reuse on quick reopens, then release the extra Chromium renderer.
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
    // A reused tray HWND can lose its topmost flag while locked.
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
      // Finish an in-flight close too. Never reopen a menu on unlock.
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
      const { id, workArea: area } = screen.getDisplayNearestPoint(cursor)
      if (area.width <= 0 || area.height <= 0) return failed()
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
      // The initial native sizing frame can add several DIP at fractional
      // scales. Apply the actual popup bounds before the first visible frame.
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
