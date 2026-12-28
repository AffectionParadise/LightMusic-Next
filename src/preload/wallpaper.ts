import { contextBridge, ipcRenderer } from 'electron'
import type { Clock, State } from '../shared/model'

// 此窗口只能订阅舞台，禁止暴露命令桥。
contextBridge.exposeInMainWorld('light', {
  watchWallpaper: (state: (value: State) => void, clock: (value: Clock) => void) => {
    const onState = (_: unknown, v: State) => state(v)
    const onClock = (_: unknown, v: Clock) => clock(v)
    ipcRenderer.on('state', onState)
    ipcRenderer.on('clock', onClock)
    ipcRenderer.send('wallpaper-ready')
    return () => {
      ipcRenderer.off('state', onState)
      ipcRenderer.off('clock', onClock)
    }
  }
})
