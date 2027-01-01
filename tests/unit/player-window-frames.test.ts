import { type BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'
import { expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { displayPartition } from '../../src/main/windows/displaySession'
import { playerDisplay, playerWindowFrames } from '../../src/main/windows/playerWindowFrames'

const home = { id: 1, workArea: { x: 0, y: 0, width: 1600, height: 900 } }
const other = { id: 2, workArea: { x: -1600, y: 0, width: 1600, height: 900 } }
const created: BrowserWindowConstructorOptions[] = []
let connected = [home, other]

vi.mock('electron', () => ({
  app: {
    isHardwareAccelerationEnabled: () => true,
    getGPUFeatureStatus: () => ({ gpu_compositing: 'enabled' }),
    commandLine: { hasSwitch: () => false }
  },
  screen: {
    getPrimaryDisplay: () => {
      if (!connected.length) throw new Error('没有可用主屏')
      return home
    },
    getDisplayMatching: ({ x }: { x: number }) => x < 0 ? other : home,
    getAllDisplays: () => connected
  },
  BrowserWindow: class {
    constructor(private options: BrowserWindowConstructorOptions) {
      created.push(options)
    }
    getNormalBounds() { return this.options }
  }
}))
vi.mock('../../src/main/windows/mainCorners', () => ({ needsClientFrame: () => false }))

it('主窗最小化只按正常边界选屏，消失时回退主屏', () => {
  const player = {
    isDestroyed: vi.fn(() => false),
    isMinimized: vi.fn(() => true),
    getBounds: vi.fn(() => home.workArea),
    getNormalBounds: vi.fn(() => other.workArea)
  }
  const win = player as unknown as BrowserWindow
  expect(playerDisplay(win)).toBe(other)
  expect(player.getBounds).not.toHaveBeenCalled()
  player.isMinimized.mockReturnValue(false)
  expect(playerDisplay(win)).toBe(home)
  player.isDestroyed.mockReturnValue(true)
  expect(playerDisplay(win)).toBe(home)
  expect(playerDisplay(undefined)).toBe(home)
  expect(player.getBounds).toHaveBeenCalledOnce()
})

it('断开原主屏时按仍连接的屏幕创建窗口，枚举空档内不查询主屏', () => {
  const s = empty()
  s.prefs.rememberWindow = true
  const saved = { x: 450, y: 22, width: 980, height: 700 }
  const frames = playerWindowFrames({
    s,
    mainWindow: () => undefined,
    savedBounds: () => saved,
    dir: 'main',
    icon: {} as Electron.NativeImage,
    appTitle: 'LightMusic'
  })
  try {
    connected = [other]
    const first = frames.create('main').w.getNormalBounds()
    expect(first.x + first.width).toBeLessThanOrEqual(0)
    connected = []
    for (const role of ['main', 'mini', 'desktop'] as const) {
      frames.create(role)
      const hidden = created.at(-1)!
      expect(hidden.show).toBe(false)
      expect(hidden.width).toBeGreaterThan(0)
      expect(hidden.height).toBeGreaterThan(0)
    }
    connected = [home]
    expect(frames.create('main').w.getNormalBounds()).toMatchObject(saved)
  } finally {
    connected = [home, other]
    created.length = 0
  }
})

it('三种窗口保留独立分区、初始尺寸、沙箱和首帧调度策略', () => {
  const s = empty()
  s.prefs.rememberWindow = true
  s.prefs.backgroundThrottling = false
  const saved = { x: -1200, y: 22, width: 980, height: 700 }
  const frames = playerWindowFrames({
    s,
    mainWindow: () => undefined,
    savedBounds: (role) => role === 'main' ? saved : undefined,
    dir: 'main',
    icon: {} as Electron.NativeImage,
    appTitle: 'LightMusic'
  })
  created.length = 0
  frames.create('main')
  frames.create('mini')
  frames.create('desktop')
  for (const options of created) {
    expect(options).toMatchObject({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true }
    })
  }
  expect(created[0]).toMatchObject({ ...saved, webPreferences: { partition: undefined, backgroundThrottling: false } })
  expect(created[1]).toMatchObject({
    minWidth: 340, maxWidth: 640, height: 88,
    webPreferences: { partition: displayPartition, backgroundThrottling: false }
  })
  expect(created[2]).toMatchObject({
    skipTaskbar: true, transparent: true,
    webPreferences: { partition: displayPartition, backgroundThrottling: true }
  })
  frames.disableTransparentMini()
  expect(frames.create('mini').transparent).toBe(false)
})
