import { powerMonitor, screen, type BrowserWindow } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { watchIslandRecovery } from '../../src/main/windows/islandRecovery'
import { blockIslandActivation, restoreTaskbarLayer, watchIslandForeground } from '../../src/main/windows/islandTaskbar'

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    powerMonitor: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), {
      getAllDisplays: vi.fn(() => [{ workArea: { width: 1280, height: 720 } }])
    })
  }
})
vi.mock('../../src/main/windows/testWindow', () => ({ backgroundTest: false }))
vi.mock('../../src/main/windows/islandTaskbar', () => ({
  blockIslandActivation: vi.fn(),
  restoreTaskbarLayer: vi.fn(() => true),
  watchIslandForeground: vi.fn(() => vi.fn())
}))

const active = new Set<ReturnType<typeof watchIslandRecovery>>()

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  for (const item of active) item.close()
  active.clear()
  vi.clearAllMocks()
  vi.useRealTimers()
})

function setup(platform: NodeJS.Platform = 'win32') {
  const window = () => ({
    webContents: { invalidate: vi.fn() },
    isMinimized: () => false,
    isDestroyed: () => false,
    isFocusable: () => true,
    isAlwaysOnTop: () => true,
    isVisible: () => true
  }) as unknown as BrowserWindow
  const strip = window()
  const card = window()
  const surfaces = {
    ready: new Set([strip, card]),
    card: () => card,
    moving: () => false,
    docked: () => true,
    interrupt: vi.fn(),
    alignDock: vi.fn(),
    restoreLayout: vi.fn()
  }
  const recovery = watchIslandRecovery(strip, surfaces, platform)
  active.add(recovery)
  recovery.start()
  return { ...surfaces, strip, card, recovery }
}

it('合并密集屏幕消息，在无可用显示器时重试且保留第一轮截止时间', () => {
  const { recovery, restoreLayout } = setup('linux')
  vi.mocked(screen.getAllDisplays).mockReturnValueOnce([])
  screen.emit('display-added')
  vi.advanceTimersByTime(120)
  screen.emit('display-metrics-changed')
  vi.advanceTimersByTime(159)
  expect(recovery.pending()).toBe(true)
  expect(restoreLayout).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(recovery.pending()).toBe(false)
  expect(restoreLayout).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(900)
  expect(restoreLayout).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('解锁后只恢复仍在场的窗口，旧监听回调不能再次触发任务栏恢复', () => {
  const { ready, strip, card, recovery, alignDock } = setup()
  const old = vi.mocked(watchIslandForeground).mock.calls[0][0]
  powerMonitor.emit('lock-screen')
  expect(blockIslandActivation).toHaveBeenCalledTimes(2)
  ready.delete(card)
  powerMonitor.emit('unlock-screen')
  vi.advanceTimersByTime(140)
  expect(blockIslandActivation).toHaveBeenCalledWith(strip, false)
  expect(blockIslandActivation).not.toHaveBeenCalledWith(card, false)
  alignDock.mockClear()
  old(true)
  vi.advanceTimersByTime(80)
  expect(alignDock).not.toHaveBeenCalled()
  const current = vi.mocked(watchIslandForeground).mock.calls[1][0]
  current(true)
  vi.advanceTimersByTime(16)
  expect(alignDock).toHaveBeenCalledTimes(2)
  recovery.close()
  expect(vi.getTimerCount()).toBe(0)
})

it('恢复布局中同步关闭时清除原生订阅，不追加第二轮任务', () => {
  const { recovery, restoreLayout, strip } = setup()
  restoreLayout.mockImplementationOnce(recovery.close)
  screen.emit('display-removed')
  vi.advanceTimersByTime(140)
  expect(restoreLayout).toHaveBeenCalledOnce()
  expect(strip.webContents.invalidate).not.toHaveBeenCalled()
  expect(screen.listenerCount('display-removed')).toBe(0)
  expect(powerMonitor.listenerCount('resume')).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('前台恢复中关闭时不再启动 Win+D 轮询', () => {
  const { recovery } = setup()
  vi.mocked(restoreTaskbarLayer).mockImplementationOnce(() => {
    recovery.close()
    return true
  })
  vi.mocked(watchIslandForeground).mock.calls[0][0](true)
  expect(restoreTaskbarLayer).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
