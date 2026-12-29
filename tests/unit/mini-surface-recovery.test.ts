import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { expect, it, vi } from 'vitest'
import { defaults } from '../../src/shared/model'
import { dock } from '../../src/main/windows/miniDock'

const area = { x: 0, y: 0, width: 1280, height: 800 }
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  const display = () => ({ id: 1, scaleFactor: 1, workArea: area, bounds: area })
  return {
    powerMonitor: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), {
      getDisplayMatching: display,
      getAllDisplays: () => [display()]
    })
  }
})

it.each(['will-move', 'will-resize'])('用户开始 %s 后不因旧画面超时而重建窗口', async (event) => {
  vi.useFakeTimers()
  const failed = vi.fn()
  const capturePage = vi.fn(() => new Promise(() => {}))
  let bounds = { x: 410, y: 0, width: 460, height: 88 }
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter(), capturePage }),
    getBounds: () => bounds,
    setBounds: (rect: typeof bounds) => { bounds = rect },
    getMaximumSize: () => [640, 88],
    isVisible: () => true,
    isDestroyed: () => false,
    isMinimized: () => false
  })
  try {
    dock(win as unknown as BrowserWindow, () => ({ ...defaults, miniHide: false }), vi.fn(),
      { transparent: true, fallback: () => area, failed })
    win.emit('show')
    await vi.advanceTimersByTimeAsync(120)
    expect(capturePage).toHaveBeenCalledOnce()
    // 拖动开始后按住鼠标，最终位置事件可能晚于回读截止时间。
    win.emit(event, {}, bounds)
    await vi.advanceTimersByTimeAsync(1900)
    expect(failed).not.toHaveBeenCalled()
    bounds = { ...bounds, x: bounds.x + 80 }
    win.emit('moved')
    await vi.advanceTimersByTimeAsync(230)
    expect(capturePage).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1800)
    expect(failed).toHaveBeenCalledOnce()
  } finally {
    win.emit('closed')
    vi.useRealTimers()
  }
})
