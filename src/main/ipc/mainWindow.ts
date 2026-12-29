import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron'

// 只有主窗口自身的顶层应用文档能取得窗口。异步文件选择后要再次核对原发送者。
export type MainWindowFor = (event: IpcMainEvent | IpcMainInvokeEvent) => BrowserWindow | undefined

export type MainWindowBindings = {
  mainWindow: () => BrowserWindow | undefined
  windowFor: MainWindowFor
}

/** 统一主窗口读取和 IPC 发送者解析，保证装配入口不会重复拼接身份判断。 */
export function createMainWindowBindings(
  windows: ReadonlyMap<string, BrowserWindow>,
  trusted: (event: IpcMainEvent | IpcMainInvokeEvent, main?: boolean) => boolean
): MainWindowBindings {
  const mainWindow = () => windows.get('main')
  return {
    mainWindow,
    windowFor: (event) => (trusted(event, true) ? mainWindow() : undefined)
  }
}

// 同一窗口重载时发送者不变，仍须核对当前主框架及应用文档。
export function createSenderCheck(
  windows: ReadonlyMap<string, BrowserWindow>,
  base: string,
  exiting: () => boolean
) {
  const document = base.split('#')[0]
  return (event: IpcMainEvent | IpcMainInvokeEvent, main = false) => {
    if (exiting() || event.sender.isDestroyed()) return false
    const frame = event.senderFrame
    if (!frame || frame !== event.sender.mainFrame || frame.url.split('#')[0] !== document) return false
    for (const [role, window] of windows) {
      if ((!main || role === 'main') && !window.isDestroyed() && window.webContents === event.sender) return true
    }
    return false
  }
}
