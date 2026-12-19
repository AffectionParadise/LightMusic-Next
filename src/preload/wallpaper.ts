import { contextBridge, ipcRenderer } from 'electron'
import type { Clock, State } from '../shared/model'

// This window can subscribe to the stage only. Never expose the command bridge.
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
