import type { BrowserWindow, Display, Point } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { crossWindowSeam, desktopTravelArea } from '../../src/main/windows/windowSeam'

const api = vi.hoisted(() => new Map<string, unknown>())
const convert = vi.hoisted(() => vi.fn((p: Point) => p))
vi.mock('electron', () => ({ screen: { dipToScreenPoint: convert } }))
vi.mock('node:module', () => ({
  createRequire: () => () => ({
    load: () => ({
      func: (signature: string) => (...args: unknown[]) => {
        const fn = api.get(signature.split('(')[0].split(' ').at(-1)!)
        if (typeof fn !== 'function') throw Error(signature)
        return fn(...args)
      }
    })
  })
}))

function display(id: number, x: number, width: number, height: number, scaleFactor: number) {
  const bounds = { x, y: 0, width, height }
  return { id, bounds, workArea: { ...bounds, height: height - 48 }, scaleFactor } as Display
}

const middle = display(1, 2048, 1281, 720, 1.5)
const right = display(2, 3329, 1920, 1080, 1)
const screens = [middle, right]

beforeEach(() => {
  vi.stubGlobal('process', { ...process, platform: 'win32' })
  convert.mockImplementation(({ x, y }) => x >= 3329
    ? { x: 4480 + x - 3329, y }
    : { x: 2560 + Math.round((x - 2048) * 1.5), y: Math.round(y * 1.5) })
  api.set('MonitorFromPoint', (p: bigint) => Number(BigInt.asIntN(32, p)) < 4480 ? 1 : 2)
})

afterEach(() => {
  vi.unstubAllGlobals()
  convert.mockClear()
  api.clear()
})

function monitors(gap = 0) {
  api.set('GetMonitorInfoW', (id: number, b: Buffer) => {
    const x = id === 1 ? 2560 : 4480 + gap
    ;[x, 0, x + 1920, 1080].forEach((v, i) => b.writeInt32LE(v, 4 + 4 * i))
    return 1
  })
}

it('按真实 1920 像素边界双向开放接缝，保留逻辑工作区及外露边缘', () => {
  monitors()
  expect(desktopTravelArea(middle, screens, { x: 3327, y: 365 }))
    .toEqual({ x: 2048, y: 0, width: 3201, height: 672 })
  expect(desktopTravelArea(right, screens, { x: 3329, y: 548 }))
    .toEqual({ x: 2048, y: 0, width: 3201, height: 1032 })
  expect(desktopTravelArea(right, screens, { x: 3330, y: 1080 })).toEqual(right.workArea)
  monitors(2)
  expect(desktopTravelArea(middle, screens, { x: 3327, y: 365 })).toEqual(middle.workArea)
})

it('单屏和查询失败时仍能在原工作区内拖动', () => {
  expect(desktopTravelArea(middle, [middle], { x: 2200, y: 100 })).toEqual(middle.workArea)
  expect(convert).not.toHaveBeenCalled()
  api.set('GetMonitorInfoW', () => 0)
  expect(desktopTravelArea(middle, screens, { x: 2200, y: 750 }).height).toBe(672)
})

it('屏内坐标与快照倍率不一致时不使用旧倍率移动原生窗口', () => {
  const win = { isDestroyed: () => false, getNativeWindowHandle: () => Buffer.alloc(8, 1) }
  const position = vi.fn(() => 1)
  api.set('GetDpiForWindow', () => 96)
  api.set('GetWindowRect', () => 0)
  api.set('SetWindowPos', position)
  for (const axis of ['x', 'y'] as const) {
    convert.mockImplementation(({ x, y }) => ({
      x: 4480 + Math.round((x - 3329) * (axis === 'x' ? 1.25 : 1)),
      y: Math.round(y * (axis === 'y' ? 1.25 : 1))
    }))
    expect(crossWindowSeam(win as unknown as BrowserWindow,
      { x: 2989, y: 270, width: 680, height: 343 }, right)).toBe(false)
  }
  expect(position).not.toHaveBeenCalled()
})

it('换屏只绘制最终边界，系统重复缩放时同步校正，移窗途中销毁则停止', () => {
  const win = {
    getNativeWindowHandle: () => Buffer.from([1, 0, 0, 0]),
    isDestroyed: vi.fn(() => false)
  }
  const position = vi.fn(() => 1)
  api.set('GetDpiForWindow', () => 144)
  api.set('GetWindowRect', (_id: number, b: Buffer) => {
    b.writeInt32LE(1020, 8)
    b.writeInt32LE(515, 12)
    return 1
  })
  api.set('SetWindowPos', position)
  const move = () => crossWindowSeam(win as unknown as BrowserWindow,
    { x: 2989, y: 270, width: 680, height: 343 }, right)
  expect(move()).toBe(true)
  expect(position).toHaveBeenCalledTimes(4)
  expect(position).toHaveBeenNthCalledWith(1, 1, 0, 4140, 184, 0, 0, 0x061d)
  expect(position).toHaveBeenNthCalledWith(2, 1, 0, 4480, 184, 0, 0, 0x061d)
  expect(position).toHaveBeenNthCalledWith(4, 1, 0, 4141, 270, 680, 343, 0x0614)
  position.mockClear()
  api.set('GetDpiForWindow', vi.fn().mockReturnValueOnce(144).mockReturnValue(96))
  expect(move()).toBe(true)
  expect(position).toHaveBeenCalledTimes(3)
  api.set('GetDpiForWindow', () => 144)
  position.mockClear()
  win.isDestroyed.mockReturnValueOnce(false).mockReturnValue(true)
  expect(move()).toBe(false)
  expect(position).toHaveBeenCalledTimes(1)
})
