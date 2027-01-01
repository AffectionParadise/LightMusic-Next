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

it.runIf(process.platform === 'win32')('迷你窗口贴边时同时容纳外框和客户区，展开及交接不积累校正', () => {
  vi.useFakeTimers()
  let box = { x: 75, y: 0, width: 460, height: 88 }
  let height = 88
  const remember = vi.fn()
  const moves: number[] = []
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter() }),
    getBounds: () => box,
    getContentBounds: () => ({ ...box, width: box.width - 1 }),
    setBounds: (b: typeof box) => {
      moves.push(b.x)
      box = { ...b, width: b.width + 2 }
      win.emit('resize')
    },
    getMaximumSize: () => [640, height],
    setMaximumSize: (_width: number, h: number) => { height = h },
    isVisible: () => true, isDestroyed: () => false, isMinimized: () => false
  })
  try {
    const mini = dock(win as unknown as BrowserWindow, () => ({
      ...defaults, miniHide: false, miniEdge: 'right', miniWidth: 460, reduce: true
    }), remember)
    expect(box.x + box.width).toBe(area.width)
    moves.length = 0
    mini.panel('queue', 3)
    mini.panel(null)
    expect(moves.every(x => x === 818)).toBe(true)
    mini.shift(900)
    expect(box.y).toBeGreaterThan(area.height)
    mini.shift()
    mini.reset()
    vi.advanceTimersByTime(300)
    expect(box.x + box.width).toBe(area.width)
    expect(remember).not.toHaveBeenCalled()
  } finally {
    win.emit('closed')
    vi.useRealTimers()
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
