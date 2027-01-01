import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { powerMonitor, screen, type BrowserWindow } from 'electron'
import { watchMainWindow } from '../../src/main/windows/mainRecovery'
import {
  desktopPaused,
  matchingDisplay,
  windowDisplays,
  watchDesktopPower,
  watchWindowDisplays
} from '../../src/main/windows/windowRecovery'

const left = { id: 2, workArea: { x: -1540, y: -124, width: 1540, height: 960 } }
const right = { id: 1, workArea: { x: 0, y: 0, width: 1240, height: 750 } }
let displays = [right, left]
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    app: { commandLine: { getSwitchValue: () => '2' } },
    powerMonitor: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), {
      getAllDisplays: () => displays,
      getPrimaryDisplay: () => right,
      getDisplayMatching: ({ x }: { x: number }) => {
        if (!displays.length) throw Error('no monitor available')
        return x < 0 && displays.includes(left) ? left : right
      }
    })
  }
})

afterEach(() => {
  vi.useRealTimers()
  displays = [right, left]
})

it('不同步的工作区只保留与屏幕相交部分，过期匹配优先落在仍有交集的屏幕', () => {
  const bounds = { x: -1320, y: -70, width: 1180, height: 688 }
  const stale = { ...left, bounds }
  displays = [stale, { ...right, workArea: { ...right.workArea, x: 2500 }, bounds: right.workArea } as typeof right]
  expect(windowDisplays()).toEqual([{ ...stale, workArea: bounds }])
  expect(stale.workArea).toEqual(left.workArea)
  const external = { ...left, id: 8 }
  displays = [{ ...right, id: 7 }, external]
  expect(matchingDisplay({ x: -810, y: 23, width: 400, height: 180 })?.id).toBe(8)
  displays = []
  expect(matchingDisplay(bounds)).toBeUndefined()
})

it.runIf(process.platform === 'win32')('强制 200% 只修正重复缩放，不放大真实的小屏幕', () => {
  const workArea = { x: 0, y: 0, width: 1280, height: 770 }
  const bounds = { x: 0, y: 0, width: 640, height: 400 }
  const repeated = { ...right, bounds, workArea, scaleFactor: 2 }
  displays = [repeated]
  expect(windowDisplays()[0]).toMatchObject({ bounds: { width: 1280, height: 800 }, workArea })
  const small = { ...repeated, workArea: bounds }
  displays = [small]
  expect(windowDisplays()[0]).toEqual(small)
})

it('shares one power observer, including windows created after the desktop locked', () => {
  const one = { pause: vi.fn(), resume: vi.fn() }
  const two = { pause: vi.fn(), resume: vi.fn() }
  const stopOne = watchDesktopPower(one)
  powerMonitor.emit('lock-screen')
  const stopTwo = watchDesktopPower(two)
  try {
    expect(powerMonitor.listenerCount('resume')).toBe(1)
    powerMonitor.emit('lock-screen')
    powerMonitor.emit('suspend')
    powerMonitor.emit('unlock-screen')
    expect(desktopPaused()).toBe(true)
    expect(one.pause).toHaveBeenCalledTimes(1)
    expect(two.resume).not.toHaveBeenCalled()
    stopOne()
    powerMonitor.emit('resume')
    expect(one.resume).not.toHaveBeenCalled()
    expect(two.resume).toHaveBeenCalledTimes(1)
    expect(desktopPaused()).toBe(false)
  } finally {
    stopOne()
    stopTwo()
  }
  expect(powerMonitor.listenerCount('lock-screen')).toBe(0)
})

it('defers while no usable screen exists, coalesces bursts and stops on close', () => {
  vi.useFakeTimers()
  const win = Object.assign(new EventEmitter(), { isDestroyed: () => false, isMinimized: () => false })
  const restore = vi.fn()
  watchWindowDisplays(win as unknown as BrowserWindow, vi.fn(), restore)
  try {
    displays = []
    powerMonitor.emit('suspend')
    powerMonitor.emit('resume')
    vi.advanceTimersByTime(1400)
    expect(restore).not.toHaveBeenCalled()
    displays = [right]
    for (let i = 0; i < 5; i++) {
      screen.emit('display-metrics-changed')
      vi.advanceTimersByTime(40)
    }
    expect(restore).toHaveBeenCalledWith(false)
    powerMonitor.emit('lock-screen')
    vi.advanceTimersByTime(1500)
    expect(restore).not.toHaveBeenCalledWith(true)
    powerMonitor.emit('unlock-screen')
    vi.advanceTimersByTime(200)
    expect(restore).toHaveBeenCalledTimes(2)
  } finally {
    win.emit('closed')
  }
  vi.advanceTimersByTime(2000)
  expect(restore).not.toHaveBeenCalledWith(true)
  expect(screen.listenerCount('display-added')).toBe(0)
})

function player() {
  const initial = { x: -1244, y: 36, width: 940, height: 650 }
  let box = initial,
    visible = true,
    maximized = false,
    minimized = false
  const save = vi.fn()
  const win = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    getNormalBounds: () => box,
    getMinimumSize: () => [690, 490],
    setBounds: (bounds: typeof initial) => {
      box = bounds
    },
    isMinimized: () => minimized,
    isVisible: () => visible,
    isAlwaysOnTop: () => false,
    setIgnoreMouseEvents: vi.fn(),
    showInactive: () => {
      visible = true
    },
    webContents: { invalidate: vi.fn(), send: vi.fn() }
  })
  const controller = watchMainWindow(win as unknown as BrowserWindow, {
    normal: () => !minimized && !maximized,
    active: () => true,
    interrupt: vi.fn(),
    save
  })
  return {
    win,
    controller,
    save,
    initial,
    hide: () => {
      visible = false
    },
    maximize: (value: boolean) => {
      maximized = value
    },
    minimize: (value: boolean) => {
      minimized = value
    }
  }
}
it('retains a negative-coordinate preference through fallback unless the user moves it', () => {
  vi.useFakeTimers()
  const { win, save, initial } = player()
  try {
    displays = [right]
    screen.emit('display-removed')
    vi.advanceTimersByTime(1200)
    expect(win.getNormalBounds().x).toBe(0)
    displays = [right, left]
    screen.emit('display-added')
    vi.advanceTimersByTime(1200)
    expect(win.getNormalBounds()).toEqual(initial)
    expect(save).not.toHaveBeenCalled()
    displays = [right]
    screen.emit('display-removed')
    vi.advanceTimersByTime(200)
    const chosen = { x: 100, y: 90, width: 740, height: 501 }
    win.emit('will-move')
    win.setBounds(chosen)
    win.emit('moved')
    displays = [right, left]
    screen.emit('display-added')
    vi.advanceTimersByTime(1400)
    expect(win.getNormalBounds()).toEqual(chosen)
    expect(save).toHaveBeenCalledExactlyOnceWith(chosen)
  } finally {
    win.emit('closed')
  }
})
it('interrupts editing once and waits for both unlock and a usable display before reflow', () => {
  vi.useFakeTimers()
  const { win } = player()
  const { send } = win.webContents
  try {
    powerMonitor.emit('suspend')
    powerMonitor.emit('lock-screen')
    powerMonitor.emit('resume')
    vi.advanceTimersByTime(1500)
    displays = []
    powerMonitor.emit('unlock-screen')
    vi.advanceTimersByTime(1500)
    expect(send.mock.calls).toEqual([['desktop-paused'], ['desktop-changing']])
    displays = [right]
    screen.emit('display-added')
    vi.advanceTimersByTime(200)
    expect(send.mock.calls).toEqual([
      ['desktop-paused'], ['desktop-changing'], ['desktop-changing'], ['desktop-recovered']
    ])
    vi.advanceTimersByTime(900)
    expect(send).toHaveBeenCalledTimes(5)
    expect(send).toHaveBeenLastCalledWith('desktop-recovered')
  } finally {
    win.emit('closed')
  }
})
it('leaves a minimized main window alone and corrects only on explicit restore', () => {
  vi.useFakeTimers()
  const { win, save, minimize, initial } = player()
  try {
    minimize(true)
    powerMonitor.emit('lock-screen')
    displays = [right]
    screen.emit('display-removed')
    powerMonitor.emit('unlock-screen')
    vi.advanceTimersByTime(1600)
    expect(win.getNormalBounds()).toEqual(initial)
    expect(win.webContents.send).not.toHaveBeenCalledWith('desktop-recovered')
    minimize(false)
    win.emit('restore')
    vi.advanceTimersByTime(10)
    expect(win.getNormalBounds().x).toBe(0)
    expect(win.webContents.send).toHaveBeenCalledWith('desktop-recovered')
    expect(save).not.toHaveBeenCalled()
  } finally {
    win.emit('closed')
  }
})
it.each(['unmaximize', 'leave-full-screen', 'restore'])('恢复事件 %s 和延后校正之间的系统回报不能覆盖副屏偏好', event => {
  vi.useFakeTimers()
  const { win, save, maximize, minimize, initial } = player()
  try {
    const mode = event === 'restore' ? minimize : maximize
    mode(true)
    displays = [right]
    screen.emit('display-removed')
    vi.advanceTimersByTime(1200)
    mode(false)
    win.emit(event)
    // 退出最大化时，系统可能先报告临时边界，随后应用才按工作区恢复。
    win.setBounds({ x: 1120, y: 620, width: 790, height: 560 })
    win.emit('moved')
    win.emit('resized')
    vi.advanceTimersByTime(10)
    const box = win.getNormalBounds()
    expect(box.x + box.width).toBeLessThanOrEqual(right.workArea.width)
    expect(box.y + box.height).toBeLessThanOrEqual(right.workArea.height)
    displays = [right, left]
    screen.emit('display-added')
    vi.advanceTimersByTime(1200)
    expect(win.getNormalBounds()).toEqual(initial)
    expect(save).not.toHaveBeenCalled()
  } finally {
    win.emit('closed')
  }
})

it('原屏断开或换位时按实际覆盖面积在多块剩余屏幕之间选屏', () => {
  const other = { id: 3, workArea: { x: 0, y: 0, width: 1000, height: 800 } }
  const target = { id: 4, workArea: { x: 1000, y: -200, width: 1200, height: 1000 } }
  const box = { x: 970, y: 60, width: 460, height: 88 }
  displays = [other, target]
  expect(matchingDisplay(box)).toBe(target)
  expect(matchingDisplay({ ...box, x: 3000 })).toBe(other)
  displays = [{ ...other, id: right.id }, target]
  expect(matchingDisplay({ ...box, x: 1300 })).toBe(target)
  expect(matchingDisplay({ ...box, x: 10 })).toBe(displays[0])
  displays.reverse()
  expect(matchingDisplay({ ...box, x: 770 })).toBe(displays[1])
  expect(matchingDisplay({ ...box, x: 3000 })).toBe(displays[1])
})

it('旧主屏仍在系统回报中时只使用已连接屏幕的位置', () => {
  vi.useFakeTimers()
  const { win, save } = player()
  try {
    const area = { x: 1500, y: -180, width: 910, height: 610 }
    displays = [{ id: 3, workArea: area }]
    screen.emit('display-removed')
    vi.advanceTimersByTime(1200)
    expect(win.getNormalBounds()).toEqual(area)
    expect(save).not.toHaveBeenCalled()
  } finally {
    win.emit('closed')
  }
})

it('临时无屏时创建主窗口，待可用工作区出现后再选择屏幕', () => {
  vi.useFakeTimers()
  displays = []
  const { win, save } = player()
  try {
    screen.emit('display-metrics-changed')
    vi.advanceTimersByTime(400)
    displays = [right]
    screen.emit('display-added')
    vi.advanceTimersByTime(1200)
    expect(win.getNormalBounds().x).toBe(0)
    expect(save).not.toHaveBeenCalled()
  } finally {
    win.emit('closed')
  }
})

it('does not resurrect a window explicitly sent to the tray during recovery', () => {
  vi.useFakeTimers()
  const { win, controller, hide } = player()
  try {
    powerMonitor.emit('lock-screen')
    hide()
    powerMonitor.emit('unlock-screen')
    controller.hide()
    vi.advanceTimersByTime(1400)
    expect(win.isVisible()).toBe(false)
    expect(win.webContents.send).not.toHaveBeenCalledWith('desktop-recovered')
  } finally {
    win.emit('closed')
  }
})

it('keeps the original anchor if applying rounded bounds emits another DPI event synchronously', () => {
  vi.useFakeTimers()
  const { win, save, initial } = player()
  const apply = win.setBounds
  const appliedWidths: number[] = []
  win.setBounds = (box) => {
    const round = appliedWidths.length === 0
    apply(round ? { ...box, width: box.width + 2 } : box)
    appliedWidths.push(win.getNormalBounds().width)
    if (round) screen.emit('display-metrics-changed')
  }
  try {
    left.workArea = { ...left.workArea, width: 1080 }
    screen.emit('display-metrics-changed')
    vi.advanceTimersByTime(1500)
    // 首次回报都包含舍入误差。Windows 容忍两个逻辑像素，其余平台在重入后的复测中精确校正。
    const rounded = initial.width + 2
    expect(appliedWidths).toEqual(process.platform === 'win32' ? [rounded] : [rounded, initial.width])
    expect(win.getNormalBounds().width).toBe(process.platform === 'win32' ? rounded : initial.width)
    left.workArea = { ...left.workArea, width: 1540 }
    screen.emit('display-metrics-changed')
    vi.advanceTimersByTime(1500)
    expect(win.getNormalBounds()).toEqual(initial)
    expect(save).not.toHaveBeenCalled()
  } finally {
    left.workArea = { ...left.workArea, width: 1540 }
    win.emit('closed')
  }
})

it('defers matching the main window while every monitor is disconnected', () => {
  vi.useFakeTimers()
  const { win, save, initial } = player()
  try {
    displays = []
    win.emit('moved')
    screen.emit('display-removed')
    win.setBounds({ ...initial, x: 0 })
    vi.advanceTimersByTime(1100)
    expect(win.getNormalBounds().x).toBe(0)
    displays = [right, left]
    vi.advanceTimersByTime(1500)
    expect(win.getNormalBounds()).toEqual(initial)
    expect(save).not.toHaveBeenCalled()
  } finally {
    win.emit('closed')
  }
})

it('ignores a shell move to a parking coordinate just before the suspend notification', () => {
  vi.useFakeTimers()
  const { win, save, initial } = player()
  try {
    win.setBounds({ ...initial, x: -32000, y: -32000 })
    win.emit('moved')
    powerMonitor.emit('suspend')
    powerMonitor.emit('resume')
    vi.advanceTimersByTime(1300)
    expect(win.getNormalBounds()).toEqual(initial)
    expect(save).not.toHaveBeenCalled()
  } finally {
    win.emit('closed')
  }
})
