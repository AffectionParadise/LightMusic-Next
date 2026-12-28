import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron'

// 只有主窗口自身的顶层应用文档能取得窗口。异步文件选择后要再次核对原发送者。
export type MainWindowFor = (event: IpcMainEvent | IpcMainInvokeEvent) => BrowserWindow | undefined
