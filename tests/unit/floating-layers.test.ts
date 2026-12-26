import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { watchFloatingLayer, setFloatingPin } from '../../src/main/windows/floatingLayers'

const state = vi.hoisted(() => ({
  paused: false,
  unwatch: vi.fn(),
  sync: vi.fn(),
  listen: vi.fn()
}))
vi.mock('../../src/main/windows/testWindow', () => ({ backgroundTest: false }))
vi.mock('../../src/main/windows/windowRecovery', () => ({ desktopPaused: () => state.paused }))
vi.mock('../../src/main/windows/islandTaskbar', () => ({
  restoreTaskbarLayer: state.sync,
  watchIslandForeground: state.listen
}))

function surface() {
  return Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isMinimized: () => false,
    isVisible: () => true,
    isAlwaysOnTop: () => false,
    setAlwaysOnTop: vi.fn()
  }) as unknown as BrowserWindow
}

afterEach(() => {
  state.paused = false
  vi.resetAllMocks()
  vi.useRealTimers()
})

it.runIf(process.platform === 'win32')(
  'shares one foreground listener and stops after the last floating window closes',
  () => {
    vi.useFakeTimers()
    state.listen.mockReturnValue(state.unwatch)
    const first = surface()
    const second = surface()
    let pinned = false
    try {
      watchFloatingLayer(first, () => true)
      watchFloatingLayer(second, () => pinned)
      expect(state.listen).toHaveBeenCalledTimes(1)
      const changed = state.listen.mock.calls[0][0]
      for (let i = 0; i < 10; ++i) changed()
      vi.advanceTimersByTime(1)
      expect(state.sync).toHaveBeenCalledExactlyOnceWith(first, false)
      first.emit('minimize')
      expect(state.unwatch).not.toHaveBeenCalled()
      state.paused = pinned = true
      vi.advanceTimersByTime(520)
      expect(state.sync).toHaveBeenCalledTimes(1)
      state.paused = false
      changed()
      vi.advanceTimersByTime(1)
      expect(state.sync).toHaveBeenLastCalledWith(second, false)
      state.sync.mockClear()
      second.emit('always-on-top-changed')
      changed(false) // already coalesced location change
      expect(state.sync).toHaveBeenCalledExactlyOnceWith(second, false)
      vi.advanceTimersByTime(1)
      expect(state.sync).toHaveBeenCalledTimes(1)
      second.emit('hide')
      expect(state.unwatch).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)
      first.emit('restore')
      expect(state.listen).toHaveBeenCalledTimes(2)
    } finally {
      first.emit('closed')
      second.emit('closed')
    }
    expect(state.unwatch).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  }
)

it.runIf(process.platform === 'win32')(
  'does not promote a deliberately yielded window on preference or power updates',
  () => {
    const win = surface()
    state.sync.mockReturnValue(false)
    setFloatingPin(win, true)
    state.paused = true
    setFloatingPin(win, true)
    expect(state.sync).toHaveBeenCalledExactlyOnceWith(win, false)
    expect(win.setAlwaysOnTop).not.toHaveBeenCalled()
    state.paused = false
    state.sync.mockReturnValue(undefined)
    setFloatingPin(win, true)
    expect(win.setAlwaysOnTop).toHaveBeenCalledExactlyOnceWith(true)
  }
)
