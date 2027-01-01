import type { BrowserWindow } from 'electron'
import { expect, it, vi } from 'vitest'
import { createIslandBounds } from '../../src/main/windows/islandWindow'

vi.mock('electron', () => ({
  screen: {
    getAllDisplays: () => [{ id: 1, scaleFactor: 1.25, workArea: { x: 0, y: 0, width: 1280, height: 720 } }],
    getDisplayMatching: () => ({ id: 1 })
  }
}))
vi.mock('../../src/main/windows/displaySession', () => ({}))
vi.mock('../../src/main/windows/islandTaskbar', () => ({ correctStripSize: vi.fn() }))
vi.mock('../../src/main/windows/testWindow', () => ({}))
vi.mock('../../src/main/windows/virtualDesktop', () => ({}))

const initial = { x: 20, y: 30, width: 251, height: 42 }

it('原生窗口的取整误差不累加到下一次拖动', () => {
  const actual = { ...initial, width: 252, height: 43 }
  const strip = { getBounds: () => ({ ...actual }), setBounds: vi.fn() } as unknown as BrowserWindow
  const bounds = createIslandBounds(strip, initial, () => true, () => undefined)
  expect(bounds.apply(strip, initial)).toBe(true)
  expect(strip.setBounds).not.toHaveBeenCalled()
  actual.x += 43
  expect(bounds.box(strip)).toEqual({ ...initial, x: 63 })
})

it('原生移动中途替换窗口时不再读取旧实例，也不沿用旧位置', () => {
  let current = true
  const getBounds = vi.fn(() => initial)
  const strip = { getBounds, setBounds: () => { current = false } } as unknown as BrowserWindow
  const bounds = createIslandBounds(strip, initial, () => current, () => undefined)
  expect(bounds.apply(strip, { ...initial, x: 55 })).toBe(false)
  expect(getBounds).toHaveBeenCalledTimes(2)
  expect(bounds.apply(strip, initial)).toBe(false)
  expect(getBounds).toHaveBeenCalledTimes(2)
})
