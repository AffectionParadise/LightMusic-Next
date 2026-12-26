import { it, expect } from 'vitest'
import { empty } from '../../src/shared/model'
import {
  desktopDefaults,
  zoomSteps,
  zoomPatch,
  requestedZoom,
  fitZoom,
  displayKey,
  selectDisplay
} from '../../src/shared/desktop'
import { update } from '../../src/main/preferences/preferences'

it('defaults old profiles safely and rejects invalid display, zoom, sidebar and opacity choices', () => {
  const p = empty().prefs
  update(p, {
    uiZoomStep: 105,
    uiZoomEnabled: 'false',
    hideTaskbarIcon: 1,
    minimizeToTray: 1,
    mainCornerCompatibility: 'true',
    titlebarSide: 'middle',
    wallpaperIdle: 'play',
    wallpaperStyle: 'bad',
    wallpaperDisplay: '999@0,0,-5,0',
    wallpaperShade: 86,
    wallpaperEnabled: true
  })
  expect(p).toMatchObject(desktopDefaults)
  expect(p.mainCornerCompatibility).toBe(false)
  update(p, { mainCornerCompatibility: true })
  expect(p.mainCornerCompatibility).toBe(true)
  expect(p).not.toHaveProperty('wallpaperEnabled')
  update(p, {
    wallpaperDisplay: '-1527@-1920,0,1920,1080',
    wallpaperShade: 85,
    titlebarSide: 'left',
    wallpaperIdle: 'hide'
  })
  expect(p).toMatchObject({
    wallpaperDisplay: '-1527@-1920,0,1920,1080',
    wallpaperShade: 85,
    titlebarSide: 'left',
    wallpaperIdle: 'hide'
  })
})
it('walks each preset, returns to actual size without losing the preset and handles minimum windows', () => {
  const p = empty().prefs
  update(p, { uiZoomStep: 50, uiZoomEnabled: true })
  for (const step of zoomSteps) {
    expect(requestedZoom(p)).toBe(step)
    update(p, zoomPatch(p, 1))
  }
  expect(requestedZoom(p)).toBe(150)
  expect(fitZoom(p, 690, 490)).toBe(100)
  expect(fitZoom(p, 1035, 735)).toBe(150)
  update(p, zoomPatch(p, 0))
  expect(p).toMatchObject({ uiZoomEnabled: false, uiZoomStep: 150 })
  update(p, zoomPatch(p, -1))
  expect(requestedZoom(p)).toBe(90)
})
it('never shrinks the interface below normal size unless a smaller scale was requested', () => {
  const p = empty().prefs
  for (const [width, height] of [
    [0, 0],
    [0, 780],
    [1190, 0],
    [320, 180],
    [689, 489]
  ]) {
    expect(fitZoom(p, width, height)).toBe(100)
    expect(fitZoom({ uiZoomEnabled: true, uiZoomStep: 80 }, width, height)).toBe(80)
    expect(fitZoom({ uiZoomEnabled: true, uiZoomStep: 125 }, width, height)).toBeGreaterThanOrEqual(100)
  }
})
it('follows a monitor across moves, resolves renumbering by bounds, and falls back only while missing', () => {
  const main = {
    id: 2,
    label: 'primary',
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    scale: 1.25,
    primary: true
  }
  const second = { ...main, id: 3, primary: false, bounds: { ...main.bounds, x: -1920 } }
  const list = [main, second],
    key = displayKey(second)
  expect(selectDisplay(list, 'auto', 3)).toEqual({ display: second, fallback: false })
  expect(selectDisplay(list, key, 2).display).toBe(second)
  expect(selectDisplay([main], key)).toEqual({ display: main, fallback: true })
  expect(selectDisplay(list, displayKey({ ...second, id: 7 })).display).toBe(second)
  expect(selectDisplay(list, displayKey({ ...main, id: 3 })).display).toBe(second)
  expect(selectDisplay([{ ...main, id: -1 }, second], displayKey({ ...second, id: -1 })).display).toBe(
    second
  )
})
it.runIf(process.platform === 'win32')(
  'positions a child behind content in a private, invisible Win32 host without touching Explorer',
  async () => {
    const { createRequire } = await import('node:module')
    const { windowsApi } = await import('../../src/main/windows/wallpaperLayer')
    const sys = (createRequire(import.meta.url)('koffi') as typeof import('koffi')).load('user32.dll')
    const make = sys.func(
      'intptr_t __stdcall CreateWindowExW(uint32,str16,str16,uint32,int,int,int,int,intptr_t,intptr_t,intptr_t,void *)'
    )
    const close = sys.func('int __stdcall DestroyWindow(intptr_t)')
    const read = sys.func('int __stdcall GetWindowRect(intptr_t,void *)')
    const move = sys.func('int __stdcall SetWindowPos(intptr_t,intptr_t,int,int,int,int,uint32)')
    const metric = sys.func('int __stdcall GetSystemMetrics(int)')
    const parent = make(0, 'STATIC', '', 0x80000000, 30, 50, 500, 400, 0, 0, 0, null)
    const child = make(0, 'STATIC', '', 0x80000000, 0, 0, 40, 40, 0, 0, 0, null)
    try {
      expect(parent && child).toBeTruthy()
      const api = windowsApi()
      // Recover the exact primary monitor despite a one-pixel DIP rounding error.
      const primary = { x: 0, y: 0, width: metric(0), height: metric(1) }
      expect(
        api.monitorBounds({ ...primary, width: primary.width - 1, height: primary.height + 1 })
      ).toEqual(primary)
      const b = { x: 42, y: 60, width: 128, height: 96 }
      expect(api.locate(parent, { ...b, x: -400 })).toBeUndefined()
      const layer = api.locate(parent, b)
      expect(layer).toMatchObject({ x: 12, y: 10 })
      const buffer = Buffer.alloc(8)
      buffer.writeBigUInt64LE(BigInt(child))
      const check = api.mount(
        {
          getNativeWindowHandle: () => buffer,
          isDestroyed: () => false
        } as unknown as import('electron').BrowserWindow,
        b,
        layer!
      )
      expect(check()).toBe(true)
      const box = Buffer.alloc(16)
      expect(read(child, box)).toBeTruthy()
      expect([0, 4, 8, 12].map((i) => box.readInt32LE(i))).toEqual([42, 60, 170, 156])
      // Simulate a shell move and a child resize after showing the wallpaper.
      expect(move(parent, 0, 35, 54, 500, 400, 0x14)).toBeTruthy()
      expect(move(child, 0, 4, 2, 120, 82, 0x14)).toBeTruthy()
      expect(check()).toBe(true)
      expect(read(child, box)).toBeTruthy()
      expect([0, 4, 8, 12].map((i) => box.readInt32LE(i))).toEqual([42, 60, 170, 156])
    } finally {
      if (child) close(child)
      if (parent) close(parent)
    }
  }
)
