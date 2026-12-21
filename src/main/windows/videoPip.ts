import { screen, type BrowserWindow, type Rectangle } from 'electron'
import { pipBounds } from '../../core/videoPip'
import { present, testWindowOptions } from './testWindow'

// The main frame grants one named, empty window for the current video. It gets
// no app preload. Controls and the video surface are mounted by the opener.
export function videoPip(main: BrowserWindow, videoSession: () => number | undefined, sync: () => void) {
  const web = main.webContents
  let grant: { id: string; session: number; aspect: number; expires: number } | undefined
  let child: BrowserWindow | undefined
  let saved: Rectangle | undefined
  let pending: ReturnType<typeof setTimeout> | undefined
  const close = () => {
    grant = undefined
    if (child && !child.isDestroyed()) child.destroy()
  }
  web.setWindowOpenHandler(({ url, frameName, disposition, features, postBody }) => {
    const token = grant
    if (!token || child || url !== 'about:blank' || disposition !== 'foreground-tab' || features || postBody ||
      frameName !== token.id || token.session !== videoSession() || token.expires < Date.now())
      return { action: 'deny' }
    grant = undefined
    const display = screen.getDisplayMatching(saved ?? main.getBounds())
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...pipBounds(display.workArea, token.aspect, saved),
        frame: false, show: false, resizable: true, alwaysOnTop: true, skipTaskbar: true,
        minimizable: false, maximizable: false, fullscreenable: false, autoHideMenuBar: true,
        minWidth: 320, minHeight: 180, backgroundColor: '#080a0e',
        ...testWindowOptions,
        webPreferences: {
          contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
          backgroundThrottling: false
        }
      }
    }
  })
  web.on('did-create-window', win => {
    child = win
    const content = win.webContents
    content.setWindowOpenHandler(() => ({ action: 'deny' }))
    content.on('will-navigate', event => event.preventDefault())
    content.on('will-frame-navigate', event => event.preventDefault())
    content.on('will-attach-webview', event => event.preventDefault())
    const remember = () => {
      if (!win.isDestroyed() && win.isVisible()) saved = win.getBounds()
    }
    const recover = () => {
      if (win.isDestroyed()) return
      const old = win.getBounds()
      const area = screen.getDisplayMatching(old).workArea
      const next = pipBounds(area, old.width / old.height, old)
      if (old.x !== next.x || old.y !== next.y || old.width !== next.width || old.height !== next.height)
        win.setBounds(next)
    }
    screen.on('display-removed', recover)
    screen.on('display-metrics-changed', recover)
    win.on('moved', remember)
    win.on('resized', remember)
    win.on('close', remember)
    win.once('closed', () => {
      clearTimeout(pending)
      screen.removeListener('display-removed', recover)
      screen.removeListener('display-metrics-changed', recover)
      child = undefined
      sync()
    })
    // Never leave a hidden orphan if the renderer fails during setup.
    pending = setTimeout(close, 5000)
    sync()
  })
  web.on('render-process-gone', close)
  web.on('did-start-navigation', event => {
    if (event.isMainFrame && !event.isSameDocument) close()
  })
  main.once('closed', close)
  return {
    active: () => !!child,
    prepare(id: string, session: number, aspect: number) {
      if (child || videoSession() !== session) return false
      grant = { id, session, aspect, expires: Date.now() + 2000 }
      return true
    },
    show(session: number) {
      if (!child || child.isDestroyed() || videoSession() !== session) return false
      clearTimeout(pending)
      present(child, 'inactive')
      return true
    }
  }
}
