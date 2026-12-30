import { EventEmitter } from 'node:events'
import { app, BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { playerExit } from '../../src/main/windows/playerExit'
import type { Role } from '../../src/main/windows/playerWindowFrames'

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    app: Object.assign(new EventEmitter(), { quit: vi.fn() }),
    BrowserWindow: { getAllWindows: vi.fn(() => []) }
  }
})

afterEach(() => {
  app.removeAllListeners()
  vi.clearAllMocks()
  vi.useRealTimers()
})

function fixture() {
  const webContents = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  const destroy = vi.fn()
  const window = { destroy, isDestroyed: () => false, webContents } as unknown as BrowserWindow
  return { window, destroy, webContents }
}

it('保存后只接管原播放器一次，重复退出不延后截止，也不销毁外部窗口', () => {
  vi.useFakeTimers()
  const first = fixture(), next = fixture()
  const windows = new Map<Role, BrowserWindow>([['main', first.window]])
  const close = playerExit(windows)
  const preventDefault = vi.fn()
  expect(first.webContents.listenerCount('will-prevent-unload')).toBe(0)
  close()
  vi.advanceTimersByTime(3499)
  windows.set('main', next.window)
  close()
  vi.mocked(BrowserWindow.getAllWindows).mockReturnValueOnce([next.window])
  expect(first.webContents.listenerCount('will-prevent-unload')).toBe(1)
  first.webContents.emit('will-prevent-unload', { preventDefault })
  next.webContents.emit('will-prevent-unload', { preventDefault })
  expect(preventDefault).toHaveBeenCalledOnce()
  expect(first.destroy).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(first.destroy).toHaveBeenCalledOnce()
  expect(next.destroy).not.toHaveBeenCalled()
  expect(app.quit).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('正常退出立即撤销兜底计时，无剩余窗口时才继续退出', () => {
  vi.useFakeTimers()
  const first = fixture()
  playerExit(new Map([['main', first.window]]))()
  app.emit('will-quit')
  expect(vi.getTimerCount()).toBe(0)
  playerExit(new Map())()
  vi.advanceTimersByTime(3500)
  expect(first.destroy).not.toHaveBeenCalled()
  expect(app.quit).toHaveBeenCalledOnce()
})
