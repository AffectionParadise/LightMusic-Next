import type { BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { playerSwitch } from '../../src/main/windows/playerSwitch'
import { present } from '../../src/main/windows/testWindow'

const display = { id: 1, workArea: { x: 0, y: 0, width: 1200, height: 900 }, displayFrequency: 120 }
const screens = vi.fn(() => [display])
vi.mock('electron', () => ({
  screen: { getAllDisplays: () => screens(), getDisplayMatching: () => display }
}))
vi.mock('../../src/main/windows/testWindow', () => ({ backgroundTest: true, present: vi.fn() }))

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
afterEach(() => {
  Object.defineProperty(process, 'platform', platform)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.mocked(present).mockReset()
})

function fixture() {
  Object.defineProperty(process, 'platform', { value: 'win32' })
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  // 保留已清除计时器的回调，模拟进入消息队列后才被取消的一帧。
  const frames: (() => void)[] = []
  vi.stubGlobal('setInterval', (frame: () => void) => frames.push(frame))
  vi.stubGlobal('clearInterval', vi.fn())
  function windowStub() {
    return {
      hide: vi.fn(),
      isVisible: () => true,
      isMinimized: () => false,
      isDestroyed: () => false,
      getBounds: () => ({ x: 40, y: 20, width: 461, height: 88 }),
      webContents: { send: vi.fn() }
    }
  }
  const main = windowStub()
  const mini = windowStub()
  const shift = vi.fn<(dy?: number) => void>()
  const controller = playerSwitch(main as unknown as BrowserWindow, mini as unknown as BrowserWindow, shift, true)
  const tick = (index: number, time: number) => {
    now = time
    frames[index]()
  }
  return { main, mini, shift, controller, tick, frames }
}

it('枚举暂空时直接完成切换，不启动使用失效屏幕的移动动画', () => {
  const { controller, frames, main, mini } = fixture()
  screens.mockReturnValueOnce([])
  controller.switchTo(true, false)
  expect(frames).toHaveLength(0)
  expect(main.hide).toHaveBeenCalledOnce()
  expect(mini.webContents.send).toHaveBeenLastCalledWith('mini-opacity', 1)
})

it('缩放后按剩余空间限制入场距离，快速反向时不改变位移', () => {
  const { controller, shift, tick } = fixture()
  screens.mockReturnValueOnce([{ ...display, workArea: { ...display.workArea, height: 114 } }])
  controller.switchTo(true, false)
  expect(shift).toHaveBeenLastCalledWith(-20)
  tick(0, 68)
  const before = shift.mock.lastCall
  controller.switchTo(false, false)
  expect(shift.mock.lastCall).toEqual(before)
  tick(1, 400)
  expect(shift.mock.lastCall).toEqual([])
})

it('移动迷你窗口时同步挂起，旧帧不能在位移清零后把透明度改回零', () => {
  const { controller, shift, tick, main, mini } = fixture()
  controller.switchTo(false, false)
  shift.mockImplementationOnce(() => controller.interrupt(false))
  tick(0, 52)
  expect(main.webContents.send).toHaveBeenLastCalledWith('player-offset', 0)
  expect(mini.webContents.send).toHaveBeenLastCalledWith('mini-opacity', 1)
  expect(mini.hide).toHaveBeenCalledOnce()
})

it('显示首帧时中断，不能在清理后安装计时器', () => {
  const { controller, frames, mini } = fixture()
  vi.mocked(present).mockImplementationOnce(() => controller.interrupt(false))
  controller.switchTo(false, false)
  expect(frames).toHaveLength(0)
  expect(mini.hide).toHaveBeenCalledOnce()
})

it('反向交接沿用当下位移，先前的末帧不能隐藏新的目标窗口', () => {
  const { controller, tick, main, mini } = fixture()
  controller.switchTo(false, false)
  tick(0, 52)
  const offset = main.webContents.send.mock.lastCall?.[1]
  expect(offset).toBeGreaterThan(-26)
  expect(offset).toBeLessThan(0)
  controller.switchTo(true, false)
  expect(main.webContents.send).toHaveBeenLastCalledWith('player-offset', offset)
  tick(0, 310)
  expect(mini.hide).not.toHaveBeenCalled()
  tick(1, 320)
  expect(main.hide).toHaveBeenCalledOnce()
  expect(mini.webContents.send).toHaveBeenLastCalledWith('mini-opacity', 1)
})
