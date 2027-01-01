import { expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { powerMonitor, screen, type BrowserWindow } from 'electron'
import { dock } from '../../src/main/windows/miniDock'
import { bindClientClip, miniAlphaFringe, watchClientSize } from '../../src/main/windows/windowRegion'
import {
  miniCornerRadius, miniRadius, miniShape, miniContains, miniBounds, miniFrameInterval, miniFrame, miniWheelVolume, miniLimits, collapsedBounds, miniPlacement, miniVisible
} from '../../src/core/mini'
import { defaults, miniDefaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'

it.each(['main-corner-clip', 'mini-client-size'] as const)('%s 按客户区换算，重载重发，关闭后忽略迟到测量', channel => {
  const send = vi.fn()
  const zoom = vi.fn(() => 1)
  const destroyed = vi.fn(() => false)
  const webContents = Object.assign(new EventEmitter(), { send, getZoomFactor: zoom, isDestroyed: destroyed })
  const win = { webContents, isDestroyed: () => false } as unknown as BrowserWindow
  const size = { width: 808, height: 154 }
  const sync = () => publish(20, 1.75, size)
  const publish = bindClientClip(win, channel, sync)
  sync()
  expect(send).not.toHaveBeenCalled()
  webContents.emit('dom-ready')
  sync()
  expect(send).toHaveBeenCalledExactlyOnceWith(channel, {
    width: 808 / 1.75, height: 88, radius: 20, limit: 2 / 1.75
  })
  webContents.emit('dom-ready')
  expect(send).toHaveBeenCalledTimes(2)
  zoom.mockReturnValue(1.25)
  sync()
  expect(send).toHaveBeenLastCalledWith(channel, {
    width: 808 / 2.1875, height: 154 / 2.1875, radius: 16, limit: 2 / 2.1875
  })
  destroyed.mockReturnValue(true)
  publish(0, 2)
  expect(send).toHaveBeenCalledTimes(3)
})

it('相同逻辑尺寸下按原生消息更新裁剪，并保留已有的窗口消息处理器', () => {
  const send = vi.fn()
  const webContents = Object.assign(new EventEmitter(), { send, getZoomFactor: () => 1, isDestroyed: () => false })
  const messages = new Map<number, () => void>()
  const win = Object.assign(new EventEmitter(), {
    webContents, isDestroyed: () => false,
    isWindowMessageHooked: (id: number) => messages.has(id),
    hookWindowMessage: (id: number, callback: () => void) => messages.set(id, callback)
  }) as unknown as BrowserWindow
  const size = { width: 1142, height: 797 }
  const sync = () => publish(8, 1.5, size)
  const publish = bindClientClip(win, 'main-corner-clip', sync)
  watchClientSize(win, sync)
  webContents.emit('dom-ready')
  // 150% 下两个物理尺寸都可能被报告为 762 × 532，第二次仅收到 WM_SIZE。
  size.width++
  size.height++
  const other = vi.fn()
  watchClientSize(win, other)
  if (process.platform === 'win32') {
    messages.get(0x0005)!()
    expect(other).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledTimes(2)
  } else {
    expect(messages.size).toBe(0)
  }
  win.emit('resize')
  expect(other).toHaveBeenCalledTimes(1)
  expect(send).toHaveBeenCalledTimes(2)
  expect(send).toHaveBeenLastCalledWith('main-corner-clip', expect.objectContaining({ width: 762, height: 532 }))
})

it('透明抽屉保留分数缩放下的抗锯齿像素，四个角点仍然穿透', () => {
  for (const scale of [1, 1.25, 1.5, 1.75, 2]) {
    const width = Math.ceil(461 * scale), height = Math.ceil(264 * scale)
    for (const mode of ['small', 'normal', 'large']) {
      const radius = Math.round(miniCornerRadius(mode) * scale)
      const bands = miniShape(width, height, radius, miniAlphaFringe(radius))
      const hit = (x: number, y: number) => bands.some(b =>
        x >= b.x && y >= b.y && x < b.x + b.width && y < b.y + b.height)
      for (const x of [0, width - 1]) for (const y of [0, height - 1]) expect(hit(x, y)).toBe(false)
      for (let y = 0; y < radius; y++) {
        const edge = Math.min(...bands.filter(b => b.y <= y).map(b => b.x))
        expect(Math.hypot(radius - edge, radius - y - 0.5)).toBeLessThanOrEqual(radius + 2)
      }
      if (scale === 1.5 && mode === 'normal') {
        // 150% 下实测抽屉右上角 (689, 15) 的透明通道为 176，原生区域不得截去此像素及其镜像。
        for (const x of [2, 689]) for (const y of [15, height - 16]) expect(hit(x, y)).toBe(true)
      }
    }
  }
})

it('keeps a single symmetric outer curve throughout a mini drawer reveal', () => {
  expect(miniRadius).toBe(20)
  for (const [width, height] of [[340, 88], [461, 117], [540, 268], [640, 492]]) {
    const bands = miniShape(width, height)
    expect(bands[0].height).toBe(height)
    expect(bands.length).toBeLessThanOrEqual(miniRadius)
    for (const band of bands) {
      expect(band.x * 2 + band.width).toBe(width)
      expect(band.y * 2 + band.height).toBe(height)
    }
    for (let y = 0; y <= miniRadius; y++) {
      const left = Math.min(...bands.filter(b => b.y <= y).map(b => b.x))
      const dy = Math.max(0, miniRadius - y - 0.5)
      expect(Math.abs(Math.hypot(miniRadius - left, dy) - miniRadius)).toBeLessThanOrEqual(0.5)
    }
  }
})

it('keeps the mini player hit area aligned with the native shape for each corner setting', () => {
  const rect = { x: -482, y: 65, width: 460, height: 88 }
  expect(miniCornerRadius('legacy')).toBe(miniRadius)
  for (const [mode, expected] of [['small', 4], ['normal', 20], ['large', 22]] as const) {
    const radius = miniCornerRadius(mode)
    expect(radius).toBe(expected)
    const bands = miniShape(rect.width, rect.height, radius)
    for (let y = 0; y <= radius; y++) {
      const edge = Math.min(...bands.filter(b => b.y <= y).map(b => b.x))
      const hit = (x: number) => miniContains(rect, { x: rect.x + x, y: rect.y + y }, radius)
      expect(hit(edge)).toBe(true)
      expect(hit(edge - 1)).toBe(false)
    }
  }
})

const display = { id: 1, scaleFactor: 1, workArea: { x: 0, y: 0, width: 1280, height: 800 } }
const cursor = { x: 640, y: 400 }
const screens: { id: number; bounds: typeof display.workArea; scaleFactor?: number }[] = [{ id: 1, bounds: display.workArea }]
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  const all = () => screens.map((d) => ({ scaleFactor: 1, ...d, workArea: d.bounds }))
  return {
    powerMonitor: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), {
      getDisplayMatching: (r: typeof display.workArea) => all().find(({ bounds: a }) =>
        r.x >= a.x && r.x < a.x + a.width && r.y >= a.y && r.y < a.y + a.height) ?? display,
      getCursorScreenPoint: () => cursor,
      getAllDisplays: all
    })
  }
})

it('ignores the cut-outs at all four corners, including on a partly hidden strip', () => {
  const rect = { x: -1053, y: -80, width: 553, height: 88 }
  for (const right of [false, true]) {
    for (const bottom of [false, true]) {
      const hit = (dx: number, dy: number) => miniContains(rect, {
        x: rect.x + (right ? rect.width - 1 - dx : dx),
        y: rect.y + (bottom ? rect.height - 1 - dy : dy)
      })
      expect(hit(1, 1)).toBe(false)
      expect(hit(5, 5)).toBe(false)
      expect(hit(6, 6)).toBe(true)
      expect(hit(20, 0)).toBe(true)
      expect(hit(0, 20)).toBe(true)
      expect(hit(20, -1)).toBe(false)
    }
  }
})

it.each([true, false])('retains an unfinished drag before a drawer change across DPI boundaries (transparent=%s)', (transparent) => {
  vi.useFakeTimers()
  const p = { ...defaults, miniWidth: 461, miniHide: false, miniEdge: 'free', reduce: true }
  const saved = vi.fn((_box, anchor) => Object.assign(p, anchor))
  let rect = { x: 200, y: 100, width: 461, height: 88 }
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter() }),
    getBounds: () => rect,
    setBounds: (next: typeof rect) => { rect = next },
    setShape: vi.fn(),
    getMaximumSize: () => [640, 88],
    setMaximumSize: vi.fn(),
    isVisible: () => true,
    isDestroyed: () => false,
    isMinimized: () => false
  })
  screens.push({ id: 2, scaleFactor: 1.75, bounds: { x: -1280, y: -144, width: 1280, height: 900 } })
  try {
    const player = dock(win as unknown as BrowserWindow, () => p, saved,
      { transparent, fallback: () => display.workArea, failed: vi.fn() })
    win.emit('will-move')
    rect = { x: -850, y: 620, width: 398, height: 89 }
    win.emit('moved')
    player.panel('tools')
    expect(rect).toEqual({ x: -850, y: 440, width: 461, height: 268 })
    const next = { ...rect, width: 553, x: -942 }
    win.emit('will-resize', {}, next)
    rect = { ...next, width: 555, height: 269 }
    win.emit('resized')
    player.panel('queue', 3)
    player.panel(null)
    expect(rect).toEqual({ x: -942, y: 620, width: 553, height: 88 })
    expect(saved).toHaveBeenCalledTimes(2)
    win.emit('will-move')
    rect = { x: 106, y: 124, width: 640, height: 89 }
    win.emit('moved')
    vi.advanceTimersByTime(125)
    expect(rect).toEqual({ x: 106, y: 124, width: 553, height: 88 })
    expect(p.miniWidth).toBe(553)
    expect(saved).toHaveBeenCalledTimes(3)
  } finally {
    win.emit('closed')
    screens.pop()
    vi.useRealTimers()
  }
})

it('paces native mini window updates to avoid redundant work on slower displays', () => {
  expect([0, 60, 90, 120, 165, 300].map(miniFrameInterval)).toEqual([16, 16, 11, 8, 8, 8])
})

it('keeps a negative-origin secondary display, rescales by work area and recovers on unplug', () => {
  const left = { id: 2, scaleFactor: 1.25, workArea: { x: -1536, y: -200, width: 1536, height: 864 } }
  const moved = { id: 2, scaleFactor: 1.5, workArea: { x: 1280, y: 80, width: 1280, height: 720 } }
  const saved = { x: -998, y: 188, width: 460, height: 88 }
  expect(miniPlacement(saved, [display, left], display.workArea, miniDefaults)).toEqual(saved)
  const next = miniPlacement(saved, [display, moved], display.workArea, miniDefaults, left)
  expect(next).toEqual({ x: 1690, y: 396, width: 460, height: 88 })
  const docked = { ...miniDefaults, miniEdge: 'right', miniPosition: 750 }
  expect(miniPlacement(saved, [display, moved], display.workArea, docked, left))
    .toMatchObject({ x: 2100, y: 554 })
  expect(miniPlacement(saved, [display], display.workArea, miniDefaults, left))
    .toMatchObject({ x: 410, y: 356 })
  expect(miniPlacement({ ...saved, x: 1277 }, [display, left], left.workArea, miniDefaults)).toEqual(saved)
  expect(miniVisible({ ...saved, x: -1537, width: 462, y: -201 }, [left])).toBe(true)
  expect(miniVisible({ ...saved, x: -1600 }, [left])).toBe(false)
  expect(miniVisible({ ...saved, height: 1 }, [left])).toBe(false)
})

it('preserves an older mini window configuration and rejects invalid edits', () => {
  const prefs = structuredClone(defaults)
  update(prefs, { miniWidth: 401, miniLyric: false, miniEdge: 'right', showSheetButton: true })
  expect(prefs).toMatchObject({ ...miniDefaults, miniWidth: 401, miniLyric: false, miniEdge: 'right' })
  update(prefs, { miniEdge: 'center', miniHide: 'no' })
  expect(prefs.miniEdge).toBe('right')
  expect(prefs.miniHide).toBe(true)
  update(prefs, { miniCompatibility: true })
  update(prefs, { miniCompatibility: 'false' })
  expect(prefs.miniCompatibility).toBe(true)
  for (const [field, [low, high]] of Object.entries(miniLimits)) {
    for (const value of [low, high]) {
      update(prefs, { [field]: value })
      expect(prefs).toHaveProperty(field, value)
    }
    for (const invalid of [low - 1, high + 1, low + 0.5, Number.NaN, String(low)]) {
      update(prefs, { [field]: invalid })
      expect(prefs).toHaveProperty(field, high)
    }
  }
  update(prefs, miniDefaults)
  expect(prefs).toMatchObject({ ...miniDefaults, showSheetButton: true })
})

it('keeps only the requested strip visible at every edge on a secondary display', () => {
  const area = { x: -1400, y: 30, width: 1400, height: 900 }
  for (const edge of ['top', 'bottom', 'left', 'right']) {
    const base = miniBounds(area, area, { ...miniDefaults, miniEdge: edge, miniPosition: 750 })
    expect(collapsedBounds(base, edge, 0, 24)).toEqual(base)
    for (const peek of [6, 10, 24]) {
      const hidden = collapsedBounds(base, edge, 1, peek)
      const visible = {
        left: hidden.x + hidden.width - area.x,
        right: area.x + area.width - hidden.x,
        top: hidden.y + hidden.height - area.y,
        bottom: area.y + area.height - hidden.y
      }
      expect(visible).toHaveProperty(edge, peek)
    }
    if (edge === 'left' || edge === 'right') expect(base.y).toBe(639)
    else expect(base.x).toBe(-695)
  }
})

it('fits the window, lyrics and queue drawers in the available work area', () => {
  const area = { x: 0, y: 0, width: 1000, height: 900 }
  const base = miniBounds(area, area, { ...miniDefaults, miniEdge: 'bottom' })
  for (const rows of [3, 5, 8]) {
    const frame = miniFrame(area, base, 'queue', 10, rows)
    expect(frame.above).toBe(true)
    expect(frame.rect.height).toBe(88 + 52 + 44 + 44 * rows)
    expect(frame.rect.y + frame.rect.height).toBe(900)
  }
  expect(miniFrame(area, base, 'queue', 0, 8).rect.height).toBe(88 + 176)
  expect(miniFrame(area, base, 'queue', 1, 8).rect.height).toBe(88 + 52 + 44 + 44)
  expect(miniFrame(area, base, 'queue', 2, 8).rect.height).toBe(88 + 52 + 44 + 88)
  expect(miniFrame(area, base, 'window', 0).rect.height).toBe(88 + 292)
  expect(miniFrame(area, base, 'lyrics', 0).rect.height).toBe(88 + 240)
  expect(miniFrame({ ...area, height: 320 }, { ...base, y: 0 }, 'queue', 20, 8).rect.height).toBe(320)
})

it('ignores disabled and horizontal wheel events and bounds the active volume', () => {
  expect(miniWheelVolume(0.55, 120, 0)).toBeUndefined()
  expect(miniWheelVolume(0.55, 0, 8)).toBeUndefined()
  expect(miniWheelVolume(0.55, 30, 5)).toBe(0.5)
  expect(miniWheelVolume(0.02, 1, 8)).toBe(0)
  expect(miniWheelVolume(0.99, -120, 10)).toBe(1)
})

it('repaints an empty mini frame, ignores stale checks and recovers a stalled compositor', async () => {
  vi.useFakeTimers()
  const failed = vi.fn()
  const invalidate = vi.fn()
  const frame = (alpha: number) => ({ toBitmap: () => Buffer.from([0, 0, 0, alpha]) })
  const capturePage = vi.fn().mockResolvedValueOnce(frame(0)).mockResolvedValueOnce(frame(255))
    .mockImplementation(() => new Promise(() => {}))
  let bounds = { x: 410, y: 0, width: 460, height: 88 }
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter(), capturePage, invalidate }),
    getBounds: () => bounds,
    setBounds: (rect: typeof bounds) => { bounds = rect },
    getMaximumSize: () => [640, 88],
    isVisible: () => true,
    isDestroyed: () => false,
    isMinimized: () => false
  })
  try {
    dock(win as unknown as BrowserWindow, () => defaults, vi.fn(),
      { transparent: true, fallback: () => display.workArea, failed })
    win.emit('show')
    await vi.advanceTimersByTimeAsync(500)
    expect(capturePage).toHaveBeenCalledTimes(2)
    expect(invalidate).toHaveBeenCalledOnce()
    expect(failed).not.toHaveBeenCalled()
    win.emit('restore')
    await vi.advanceTimersByTimeAsync(150)
    win.emit('hide')
    await vi.advanceTimersByTimeAsync(2000)
    expect(failed).not.toHaveBeenCalled()
    win.emit('show')
    await vi.advanceTimersByTimeAsync(150)
    powerMonitor.emit('suspend')
    await vi.advanceTimersByTimeAsync(2200)
    expect(failed).not.toHaveBeenCalled()
    capturePage.mockResolvedValueOnce(frame(255))
    powerMonitor.emit('resume')
    await vi.advanceTimersByTimeAsync(3200)
    expect(failed).not.toHaveBeenCalled()
    win.emit('show')
    await vi.advanceTimersByTimeAsync(2000)
    expect(failed).toHaveBeenCalledOnce()
    win.emit('closed')
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('survives monitor churn, a locked wake and late native moves without saving temporary bounds', async () => {
  vi.useFakeTimers()
  const failed = vi.fn(), remember = vi.fn()
  const capturePage = vi.fn().mockResolvedValue({ toBitmap: () => Buffer.from([0, 0, 0, 255]) })
  const initial = { x: -998, y: 188, width: 460, height: 88 }
  let box = initial, minimized = false
  screens.push({ id: 2, scaleFactor: 1.25, bounds: { x: -1536, y: -200, width: 1536, height: 864 } })
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter(), capturePage, invalidate: vi.fn() }),
    getBounds: () => box,
    setBounds: (rect: typeof box) => { box = rect },
    getMaximumSize: () => [640, 88],
    isVisible: () => true,
    isDestroyed: () => false,
    isMinimized: () => minimized
  })
  try {
    dock(win as unknown as BrowserWindow, () => ({ ...defaults, miniHide: false }), remember,
      { transparent: true, fallback: () => display.workArea, failed })
    screens.pop()
    screen.emit('display-removed')
    await vi.advanceTimersByTimeAsync(350)
    expect(box).toEqual({ x: 410, y: 356, width: 460, height: 88 })
    screens.push({ id: 2, scaleFactor: 1.5, bounds: { x: 1280, y: 80, width: 1280, height: 720 } })
    screen.emit('display-added')
    screen.emit('display-metrics-changed')
    await vi.advanceTimersByTimeAsync(350)
    const moved = { x: 1690, y: 396, width: 460, height: 88 }
    expect(box).toEqual(moved)
    powerMonitor.emit('lock-screen')
    powerMonitor.emit('suspend')
    screens.splice(0)
    box = { ...box, x: -32000 }
    win.emit('moved')
    powerMonitor.emit('resume')
    await vi.advanceTimersByTimeAsync(2500)
    expect(capturePage).not.toHaveBeenCalled()
    powerMonitor.emit('unlock-screen')
    await vi.advanceTimersByTimeAsync(350)
    expect(failed).not.toHaveBeenCalled()
    screens.push({ id: 1, bounds: display.workArea },
      { id: 2, scaleFactor: 1.5, bounds: { x: 1280, y: 80, width: 1280, height: 720 } })
    await vi.advanceTimersByTimeAsync(1500)
    expect(box).toEqual(moved)
    // Windows 可能异步用物理像素替换修正后的窗口位置与尺寸。
    box = { ...box, x: 2850, width: 640 }
    win.emit('resized')
    await vi.advanceTimersByTimeAsync(2500)
    expect(box).toEqual(moved)
    expect(remember).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
    expect(capturePage).toHaveBeenCalled()
    minimized = true
    screens.pop()
    powerMonitor.emit('resume')
    await vi.advanceTimersByTimeAsync(2500)
    expect(box).toEqual(moved)
    minimized = false
    win.emit('restore')
    expect(box.x).toBe(410)
    win.emit('will-move')
    box = { ...box, x: 125 }
    win.emit('moved')
    await vi.advanceTimersByTimeAsync(300)
    expect(remember).toHaveBeenCalledOnce()
    screens.push({ id: 2, scaleFactor: 1.5, bounds: { x: 1280, y: 0, width: 1920, height: 1080 } })
    screen.emit('display-added')
    await vi.advanceTimersByTimeAsync(1500)
    expect(box.x).toBe(125)
    // 刻意跨屏时可能报告中间物理宽度。
    win.emit('will-move')
    box = { ...box, x: 1400, width: 640 }
    win.emit('moved')
    await vi.advanceTimersByTimeAsync(350)
    expect(remember).toHaveBeenLastCalledWith(
      { ...box, x: 1400, width: 460 }, expect.objectContaining({ miniWidth: 460 }))
  } finally {
    win.emit('closed')
    screens.splice(0, screens.length, { id: 1, bounds: display.workArea })
    powerMonitor.emit('resume')
    screen.emit('display-removed')
    const count = vi.getTimerCount()
    vi.useRealTimers()
    expect(count).toBe(0)
  }
})

it('uses the configured delay, reveals on hover and avoids adjacent screens or open menus', () => {
  vi.useFakeTimers()
  const p = {
    ...defaults,
    miniHideDelay: 800,
    miniEdge: 'top',
    miniPeekSize: 22,
    miniQueueRows: 7,
    reduce: true
  }
  let rect = { x: 410, y: 0, width: 460, height: 88 }
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter() }),
    getBounds: () => rect,
    setBounds: (next: typeof rect) => {
      rect = next
    },
    getMaximumSize: () => [640, 88],
    setMaximumSize: vi.fn(),
    isVisible: () => true,
    isDestroyed: () => false,
    isMinimized: () => false
  })
  try {
    const player = dock(win as unknown as BrowserWindow, () => p, vi.fn())
    vi.advanceTimersByTime(799)
    expect(rect.y).toBe(0)
    vi.advanceTimersByTime(1)
    expect(rect.y).toBe(22 - 88)
    cursor.x = rect.x + 1
    cursor.y = 20
    vi.advanceTimersByTime(320)
    expect(rect.y).toBe(-66)
    rect = { ...rect, y: 0 }
    win.emit('move')
    vi.advanceTimersByTime(80)
    expect(rect.y).toBe(-66)
    cursor.x = 640
    cursor.y = 10
    vi.advanceTimersByTime(160)
    expect(rect.y).toBe(0)
    cursor.y = 400
    player.panel('queue', 30)
    expect(rect.height).toBe(88 + 52 + 44 + 7 * 44)
    vi.advanceTimersByTime(1600)
    expect(rect.y).toBe(0)
    player.panel(null)
    screens.push({ id: 2, bounds: { ...display.workArea, y: -800 } })
    vi.advanceTimersByTime(1600)
    expect(rect.y).toBe(0)
    screens.pop()
    vi.advanceTimersByTime(80)
    expect(rect.y).toBe(-66)
    win.emit('restore')
    expect(rect.y).toBe(0)
    vi.advanceTimersByTime(800)
    expect(rect.y).toBe(-66)
    win.emit('will-move')
    rect = { ...rect, y: 0 }
    win.emit('move')
    vi.advanceTimersByTime(80)
    expect(rect.y).toBe(0)
    win.emit('moved')
    vi.advanceTimersByTime(160)
    expect(rect.y).toBe(0)
    win.emit('closed')
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('keeps a drawer moving through synchronous, rounded native resize events', () => {
  vi.useFakeTimers()
  const p = { ...defaults, reduce: false, miniHide: false, miniEdge: 'top', miniWidth: 460 }
  const heights: number[] = []
  let rect = { x: 410, y: 0, width: 460, height: 88 }
  const events = new EventEmitter()
  const win = Object.assign(events, {
    webContents: Object.assign(new EventEmitter(), { send: vi.fn(), ipc: new EventEmitter() }),
    getBounds: () => rect,
    setShape: (regions: Array<{ height: number }>) => {
      if (regions.length) heights.push(regions[0].height)
    },
    setBounds: (frame: typeof rect) => {
      rect = { ...frame, width: frame.width + 1 }
      // Windows 对预设好尺寸的底层窗口可见区域执行动画。
      if (process.platform !== 'win32') heights.push(rect.height)
      events.emit('resized')
    },
    getMaximumSize: () => [640, 88],
    setMaximumSize: vi.fn(),
    isVisible: () => true,
    isDestroyed: () => false,
    isMinimized: () => false
  })
  const remember = vi.fn()
  try {
    const player = dock(win as unknown as BrowserWindow, () => p, remember)
    player.panel('tools')
    vi.advanceTimersByTime(350)
    expect(heights.length).toBeGreaterThan(4)
    expect(heights).toEqual([...heights].sort((a, b) => a - b))
    expect(rect.height).toBe(88 + 180)
    if (process.platform === 'win32') {
      // 渲染进程确认第二次放大前反向。
      const expanded = miniFrame({ x: 0, y: 0, width: 1280, height: 720 }, { ...rect, height: 88 }, 'window', 0)
      player.panel('window')
      expect(rect.height).toBe(expanded.rect.height)
      player.panel(null)
      expect(rect.height).toBe(expanded.rect.height)
      const heightCount = heights.length
      win.webContents.ipc.emit('mini-frame', { senderFrame: undefined }, 2)
      vi.advanceTimersByTime(80)
      expect(heights).toHaveLength(heightCount)
      vi.advanceTimersByTime(270)
      expect(rect.height).toBe(88)
    }
    expect(remember).not.toHaveBeenCalled()
    win.emit('closed')
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})
