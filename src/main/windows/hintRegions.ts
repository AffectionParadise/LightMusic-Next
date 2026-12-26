import { screen, type BrowserWindow } from 'electron'
import { visibleRegions } from '../../shared/hintRegions'

// Multiple open windows share the same display topology. Subscribe once
// and detach the screen handlers when the last surface closes.
const observers = new Set<() => void>()
const refreshAll = () => {
  for (const update of observers) update()
}

// Renderer-only clipping cannot distinguish a display seam from a gap
// between offset monitors. Keep topology in main, relative edges in preload.
export function attachHintRegions(win: BrowserWindow) {
  let displays = screen.getAllDisplays().map((d) => d.bounds)
  let previous: string | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const sync = () => {
    if (timer) clearTimeout(timer)
    timer = undefined
    if (win.isDestroyed() || win.webContents.isDestroyed() || win.isMinimized()) return
    const regions = visibleRegions(win.getContentBounds(), displays)
    const value = regions ? JSON.stringify(regions) : ''
    if (value === previous) return
    previous = value
    win.webContents.send('hint-regions', value)
  }
  const move = () => {
    timer ??= setTimeout(sync, 16)
  }
  const refresh = () => {
    previous = undefined
    displays = screen.getAllDisplays().map((d) => d.bounds)
    sync()
  }
  win.webContents.on('did-finish-load', () => {
    previous = ''
    sync()
  })
  win.on('move', move)
  win.on('resize', move)
  win.on('show', sync)
  win.on('restore', sync)
  if (!observers.size) {
    screen.on('display-added', refreshAll)
    screen.on('display-removed', refreshAll)
    screen.on('display-metrics-changed', refreshAll)
  }
  observers.add(refresh)
  win.once('closed', () => {
    if (timer) clearTimeout(timer)
    observers.delete(refresh)
    if (observers.size) return
    screen.off('display-added', refreshAll)
    screen.off('display-removed', refreshAll)
    screen.off('display-metrics-changed', refreshAll)
  })
}
