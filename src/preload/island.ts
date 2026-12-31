import { contextBridge, ipcRenderer } from 'electron'
import type { IslandBridge, IslandClock, IslandLayout, IslandState } from '../shared/island'
import { installWindowHints } from './windowHints'

installWindowHints(ipcRenderer)

const bridge: IslandBridge = {
  watch(update, tick, layout) {
    const state = (_: unknown, s: IslandState) => update(s)
    const clock = (_: unknown, c: IslandClock) => tick(c)
    const resize = (_: unknown, l: IslandLayout) => layout(l)
    ipcRenderer.on('island-state', state)
    ipcRenderer.on('island-clock', clock)
    ipcRenderer.on('island-layout', resize)
    ipcRenderer.send('island-action', 'ready')
    return () => {
      ipcRenderer.off('island-state', state)
      ipcRenderer.off('island-clock', clock)
      ipcRenderer.off('island-layout', resize)
    }
  },
  act: (action, session, time) => ipcRenderer.send('island-action', action, session, time)
}
contextBridge.exposeInMainWorld('light', bridge)
