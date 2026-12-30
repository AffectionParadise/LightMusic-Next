import { app, BrowserWindow } from 'electron'
import type { Role } from './playerWindowFrames'

// 最后一次保存成功后才接管卸载阻塞。退出期间重复通知不能续期，也不能把登录页等其他窗口纳入清理。
export function playerExit(windows: ReadonlyMap<Role, BrowserWindow>) {
  let armed = false
  return function closeAfterSave() {
    if (armed) return
    armed = true
    const players = [...windows.values()].filter((win) => !win.isDestroyed())
    for (const win of players)
      if (!win.webContents.isDestroyed())
        win.webContents.once('will-prevent-unload', (e) => e.preventDefault())
    const deadline = setTimeout(() => {
      for (const win of players) if (!win.isDestroyed()) win.destroy()
      if (!BrowserWindow.getAllWindows().length) app.quit()
    }, 3500)
    deadline.unref()
    app.once('will-quit', () => clearTimeout(deadline))
  }
}
