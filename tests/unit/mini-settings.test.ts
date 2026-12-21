import { expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { dock } from '../../src/main/windows/miniDock'
import { miniBounds, miniFrameInterval, miniFrame, miniWheelVolume, miniLimits, collapsedBounds } from '../../src/core/mini'
import { defaults, miniDefaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'

const display = { id: 1, scaleFactor: 1, workArea: { x: 0, y: 0, width: 1280, height: 800 } }
const cursor = { x: 640, y: 400 }
const screens = [{ id: 1, bounds: display.workArea }]
vi.mock('electron', () => ({
  screen: {
    getDisplayMatching: () => display,
    getCursorScreenPoint: () => cursor,
    getAllDisplays: () => screens
  }
}))

it('paces native mini window updates to avoid redundant work on slower displays', () => {
  expect([0, 60, 90, 120, 165, 300].map(miniFrameInterval)).toEqual([16, 16, 11, 8, 8, 8])
})

it('preserves an older mini window configuration and rejects invalid edits', () => {
  const prefs = structuredClone(defaults)
  update(prefs, { miniWidth: 401, miniLyric: false, miniEdge: 'right', showSheetButton: true })
  expect(prefs).toMatchObject({ ...miniDefaults, miniWidth: 401, miniLyric: false, miniEdge: 'right' })
  update(prefs, { miniEdge: 'center', miniHide: 'no' })
  expect(prefs.miniEdge).toBe('right')
  expect(prefs.miniHide).toBe(true)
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

it('limits queue height by row preference, actual tracks and work area', () => {
  const area = { x: 0, y: 0, width: 1000, height: 900 }
  const base = miniBounds(area, area, { ...miniDefaults, miniEdge: 'bottom' })
  for (const rows of [3, 5, 8]) {
    const frame = miniFrame(area, base, 'queue', 10, rows)
    expect(frame.above).toBe(true)
    expect(frame.rect.height).toBe(88 + 52 + 44 * rows)
    expect(frame.rect.y + frame.rect.height).toBe(900)
  }
  expect(miniFrame(area, base, 'queue', 2, 8).rect.height).toBe(228)
  expect(miniFrame({ ...area, height: 320 }, { ...base, y: 0 }, 'queue', 20, 8).rect.height).toBe(320)
})

it('ignores disabled and horizontal wheel events and bounds the active volume', () => {
  expect(miniWheelVolume(0.55, 120, 0)).toBeUndefined()
  expect(miniWheelVolume(0.55, 0, 8)).toBeUndefined()
  expect(miniWheelVolume(0.55, 30, 5)).toBe(0.5)
  expect(miniWheelVolume(0.02, 1, 8)).toBe(0)
  expect(miniWheelVolume(0.99, -120, 10)).toBe(1)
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
    cursor.y = 10
    vi.advanceTimersByTime(160)
    expect(rect.y).toBe(0)
    cursor.y = 400
    player.panel('queue', 30)
    expect(rect.height).toBe(88 + 52 + 7 * 44)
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
      // Windows animates the visible region of a pre-sized backing window.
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
    expect(remember).not.toHaveBeenCalled()
    win.emit('closed')
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})
