import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { bindPlayerDocument, loadMiniDocument, loadPlayerDocument } from '../../src/main/windows/playerDocument'
import { currentForeground } from '../../src/main/windows/islandTaskbar'

vi.mock('electron', () => ({ app: { commandLine: { getSwitchValue: () => 'wayland' } } }))
vi.mock('../../src/main/windows/islandTaskbar', () => ({ currentForeground: vi.fn(() => 42) }))
vi.mock('../../src/main/windows/testWindow', () => ({ backgroundTest: false }))

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

function fixture() {
  const page = Object.assign(new EventEmitter(), {
    ipc: new EventEmitter(),
    mainFrame: {},
    setBackgroundThrottling: vi.fn()
  })
  const win = Object.assign(new EventEmitter(), {
    webContents: page,
    loadURL: vi.fn(async () => {}),
    destroy: vi.fn(),
    isDestroyed: () => false
  })
  return {
    page,
    win,
    active: vi.fn(() => true),
    window: win as unknown as BrowserWindow,
    frame: { sender: page, senderFrame: page.mainFrame }
  }
}

it('旧主窗口的导航、崩溃和关闭不能清除替代窗口的确认或停止播放', () => {
  const { window, active, page, win } = fixture()
  const main = { disconnect: vi.fn(), stopPlayback: vi.fn() }
  const resetSender = vi.fn()
  bindPlayerDocument(window, { current: active, resetSender, main })
  page.emit('did-start-navigation', { isMainFrame: false, isSameDocument: false })
  page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true })
  expect(main.disconnect).not.toHaveBeenCalled()
  page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
  expect(resetSender).toHaveBeenCalledWith(win)
  expect(main.disconnect).toHaveBeenCalledOnce()
  active.mockReturnValue(false)
  page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
  page.emit('render-process-gone')
  win.emit('closed')
  expect(main.disconnect).toHaveBeenCalledOnce()
  expect(resetSender).toHaveBeenCalledOnce()
  expect(main.stopPlayback).not.toHaveBeenCalled()
})

it('迷你首帧只接受本窗口顶层文档的一次无参通知，已切离时不激活', () => {
  vi.useFakeTimers()
  const { window, active, page, frame, win } = fixture()
  const handoff = vi.fn(() => true)
  loadMiniDocument(window, 'app://light/#mini', active, handoff)
  page.ipc.emit('mini-ready', { ...frame, senderFrame: {} })
  page.ipc.emit('mini-ready', { ...frame, sender: {} })
  page.ipc.emit('mini-ready', frame, 1)
  expect(handoff).not.toHaveBeenCalled()
  vi.mocked(currentForeground).mockReturnValueOnce(43)
  page.ipc.emit('mini-ready', frame)
  page.ipc.emit('mini-ready', frame)
  expect(handoff).toHaveBeenCalledOnce()
  expect(handoff).toHaveBeenCalledWith(false)
  expect(page.setBackgroundThrottling).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(10000)
  expect(win.destroy).not.toHaveBeenCalled()
})

it('首帧超时仅销毁当前迷你窗口，关闭时撤销计时', () => {
  vi.useFakeTimers()
  const first = fixture(), next = fixture(), closed = fixture()
  for (const item of [first, next, closed]) loadMiniDocument(item.window, 'app://light/#mini', item.active, () => true)
  first.active.mockReturnValue(false)
  closed.win.emit('closed')
  vi.advanceTimersByTime(9999)
  expect(next.win.destroy).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(next.win.destroy).toHaveBeenCalledOnce()
  expect(first.win.destroy).not.toHaveBeenCalled()
  expect(closed.win.destroy).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('主窗口首帧与页面加载只交接一次，迟到的旧窗口不显示', () => {
  const ready = vi.fn()
  const first = fixture(), next = fixture()
  for (const item of [first, next]) loadPlayerDocument(item.window, 'app://light/#main', true, item.active, ready)
  first.active.mockReturnValue(false)
  first.win.emit('ready-to-show')
  expect(ready).not.toHaveBeenCalled()
  next.page.emit('did-finish-load')
  next.win.emit('ready-to-show')
  next.page.emit('did-finish-load')
  expect(ready).toHaveBeenCalledOnce()
})

it('重置发送端时替换了窗口，旧导航不再断开新确认框', () => {
  const { window, active, page } = fixture()
  const main = { disconnect: vi.fn(), stopPlayback: vi.fn() }
  bindPlayerDocument(window, { current: active, resetSender: () => active.mockReturnValue(false), main })
  page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
  expect(main.disconnect).not.toHaveBeenCalled()
})

it.each(['main', 'mini'])('前台查询期间失去 %s 角色，不交接旧首帧', (role) => {
  vi.useFakeTimers()
  const { window, active, page, frame, win } = fixture()
  const ready = vi.fn(() => true)
  if (role === 'main') loadPlayerDocument(window, 'app://light/#main', true, active, ready)
  else loadMiniDocument(window, 'app://light/#mini', active, ready)
  vi.mocked(currentForeground).mockImplementationOnce(() => {
    active.mockReturnValue(false)
    return 42
  })
  if (role === 'main') win.emit('ready-to-show')
  else page.ipc.emit('mini-ready', frame)
  expect(ready).not.toHaveBeenCalled()
  expect(page.setBackgroundThrottling).not.toHaveBeenCalled()
  expect(win.destroy).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})
