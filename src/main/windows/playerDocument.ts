import { app, type BrowserWindow } from 'electron'
import { currentForeground } from './islandTaskbar'
import { backgroundTest } from './testWindow'

type DocumentEvents = {
  current: () => boolean
  resetSender: (w: BrowserWindow) => void
  main?: { disconnect: () => void; stopPlayback: () => void }
}

// 同一角色可以先创建替换窗口再收到旧文档的崩溃通知。只有当前实例持有确认框和播放会话。
export function bindPlayerDocument(w: BrowserWindow, { current, resetSender, main }: DocumentEvents) {
  const page = w.webContents
  page.on('did-start-navigation', (event) => {
    if (!event.isMainFrame || event.isSameDocument || !current()) return
    resetSender(w)
    if (current()) main?.disconnect()
  })
  page.on('will-navigate', (e) => e.preventDefault())
  page.on('will-attach-webview', (e) => e.preventDefault())
  if (!main) {
    page.setWindowOpenHandler(() => ({ action: 'deny' }))
    return
  }
  page.on('render-process-gone', () => {
    if (!current()) return
    main.disconnect()
    if (current()) main.stopPlayback()
  })
  w.once('closed', () => {
    if (current()) main.disconnect()
  })
}

// ready-to-show 时 React 可能尚未收到状态，只有透明空页。迷你条至少绘制一帧后才交接。
export function loadMiniDocument(
  w: BrowserWindow,
  url: string,
  active: () => boolean,
  handoff: (canActivate: boolean) => boolean
) {
  const page = w.webContents
  const failed = () => {
    if (active() && !w.isDestroyed()) w.destroy()
  }
  const opener = backgroundTest ? undefined : currentForeground()
  let received = false
  const deadline = setTimeout(failed, 10000)
  w.once('closed', () => clearTimeout(deadline))
  page.once('render-process-gone', failed)
  page.ipc.on('mini-ready', (event, ...args: unknown[]) => {
    if (
      received ||
      !active() ||
      w.isDestroyed() ||
      args.length ||
      event.sender !== page ||
      !event.senderFrame ||
      event.senderFrame !== page.mainFrame
    ) return
    received = true
    clearTimeout(deadline)
    const canActivate = opener === undefined || opener === currentForeground()
    if (!active() || w.isDestroyed()) return
    if (!handoff(canActivate)) return failed()
    if (active() && !w.isDestroyed()) page.setBackgroundThrottling(true)
  })
  void w.loadURL(url).catch(failed)
}

export function loadPlayerDocument(
  w: BrowserWindow,
  url: string,
  main: boolean,
  active: () => boolean,
  ready: (switchedAway: boolean) => void
) {
  const page = w.webContents
  const opener = main && !backgroundTest ? currentForeground() : undefined
  function presentLoadedWindow() {
    w.removeListener('ready-to-show', presentLoadedWindow)
    page.removeListener('did-finish-load', presentLoadedWindow)
    if (!active() || w.isDestroyed()) return
    if (!main && !backgroundTest && process.platform === 'darwin')
      w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    const switchedAway = opener !== undefined && opener !== currentForeground()
    if (active() && !w.isDestroyed()) ready(switchedAway)
  }
  w.once('ready-to-show', presentLoadedWindow)
  // Wayland 合成器可能等表面映射后才回调帧，无论哪一事件先到，托盘与迷你模式均执行相同启动检查。
  const ozone = app.commandLine.getSwitchValue('ozone-platform')
  if (
    process.platform === 'linux' &&
    (ozone === 'wayland' || (ozone !== 'x11' && process.env.XDG_SESSION_TYPE === 'wayland'))
  )
    page.once('did-finish-load', presentLoadedWindow)
  void w.loadURL(url)
}
