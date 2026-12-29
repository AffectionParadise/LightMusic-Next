import { EventEmitter } from 'node:events'
import { type BrowserWindow, screen } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { attachHintRegions } from '../../src/main/windows/hintRegions'

const display = vi.hoisted(() => ({
  bounds: { x: 0, y: 0, width: 800, height: 600 },
  workArea: { x: 0, y: 0, width: 800, height: 560 }
}))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    screen: Object.assign(new EventEmitter(), {
      getAllDisplays: () => [display],
      getCursorScreenPoint: () => ({ x: 10, y: 10 })
    })
  }
})

function attach() {
  let x = 0
  let dragging = false
  const web = Object.assign(new EventEmitter(), {
    ipc: new EventEmitter(), mainFrame: {}, sendInputEvent: vi.fn(), send: vi.fn(), isDestroyed: () => false
  })
  const win = Object.assign(new EventEmitter(), {
    webContents: web, isDestroyed: () => false, isMinimized: () => false,
    getContentBounds: () => ({ x, y: 0, width: 400, height: 120 })
  })
  attachHintRegions(win as unknown as BrowserWindow, () => dragging)
  return {
    web,
    move(left: number, active = false) {
      x = left
      dragging = active
      win.emit('move')
      win.emit('resize')
    },
    close: () => win.emit('closed')
  }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('高缩放下屏幕边界小于工作区时仍允许显示提示，保留局部裁剪并随显示器变化恢复', () => {
  const original = display.workArea
  display.workArea = { x: 0, y: 0, width: 1280, height: 770 }
  const { web, move, close } = attach()
  try {
    move(840)
    vi.advanceTimersByTime(16)
    expect(web.send).toHaveBeenLastCalledWith('hint-regions', '')
    move(1080)
    vi.advanceTimersByTime(16)
    expect(web.send).toHaveBeenLastCalledWith('hint-regions', '[[0,0,0.5,1]]')
    display.workArea = original
    screen.emit('display-metrics-changed')
    expect(web.send).toHaveBeenLastCalledWith('hint-regions', '[]')
  } finally {
    display.workArea = original
    close()
  }
})

it('首次进入确认当前窗口位置，同时保留屏幕裁剪同步和后续离开检测', () => {
  const { web, move, close } = attach()
  try {
    move(600)
    vi.advanceTimersByTime(5)
    web.emit('before-mouse-event', {}, { type: 'mouseMove', x: 30, y: 60 })
    vi.advanceTimersByTime(11)
    expect(web.sendInputEvent).not.toHaveBeenCalled()
    expect(web.send).toHaveBeenCalledWith('hint-regions', '[[0,0,0.5,1]]')
    move(500)
    web.emit('before-mouse-event', {}, { type: 'mouseMove', x: -1, y: 60 })
    vi.advanceTimersByTime(16)
    expect(web.sendInputEvent).toHaveBeenCalledExactlyOnceWith({ type: 'mouseLeave', x: -1, y: -1 })
  } finally {
    close()
  }
})

it('拖拽不打断捕获，合并期间再次移动仍核对坐标，关闭后取消待处理同步', () => {
  const { web, move, close } = attach()
  try {
    move(100, true)
    vi.advanceTimersByTime(16)
    expect(web.sendInputEvent).not.toHaveBeenCalled()
    move(150)
    web.emit('before-mouse-event', {}, { type: 'mouseDown', x: 10, y: 30 })
    move(200)
    vi.advanceTimersByTime(16)
    expect(web.sendInputEvent).toHaveBeenCalledTimes(1)
    move(250)
  } finally {
    close()
  }
  vi.advanceTimersByTime(32)
  expect(web.sendInputEvent).toHaveBeenCalledTimes(1)
  expect(screen.listenerCount('display-added')).toBe(0)
})
