import { expect, it, vi } from 'vitest'
import type { BrowserWindow, IpcMainEvent } from 'electron'
import { beforeQuit } from '../../src/main/lifecycle/shutdown'
import { createSenderCheck } from '../../src/main/ipc/mainWindow'

it.each(['saved', 'failed', 'early'])('退出过程只停止一次并等待保存 %s', async mode => {
  const calls: string[] = []
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const event = { preventDefault: vi.fn() }
  const listener = beforeQuit({
    isExiting: () => calls.includes('stop'),
    stop: () => calls.push('stop'),
    save: () => {
      if (mode === 'early') return
      calls.push('save')
      return mode === 'saved' ? Promise.resolve() : Promise.reject(Error('disk'))
    },
    saved: () => calls.push('saved'),
    quit: () => calls.push('quit')
  })
  try {
    listener(event)
    listener(event)
    expect(calls).toEqual(mode === 'early' ? ['stop'] : ['stop', 'save'])
    await Promise.resolve()
    await Promise.resolve()
    listener(event)
    expect(event.preventDefault).toHaveBeenCalledTimes(mode === 'early' ? 0 : 2)
    expect(calls).toEqual(mode === 'early' ? ['stop'] :
      mode === 'saved' ? ['stop', 'save', 'saved', 'quit'] : ['stop', 'save', 'quit'])
    expect(log).toHaveBeenCalledTimes(mode === 'failed' ? 1 : 0)
  } finally {
    log.mockRestore()
  }
})

it('主进程仅接受当前窗口及应用主文档的消息', () => {
  const base = 'file:///app/index.html'
  let closing = false
  let destroyed = false
  const mainFrame = { url: base + '#mini' }
  const sender = { isDestroyed: () => false, mainFrame }
  const event = { sender, senderFrame: mainFrame } as unknown as IpcMainEvent
  const win = { isDestroyed: () => destroyed, webContents: sender } as unknown as BrowserWindow
  const windows = new Map([['mini', win]])
  const check = createSenderCheck(windows, base, () => closing)
  expect(check(event)).toBe(true)
  expect(check(event, true)).toBe(false)
  windows.clear()
  expect(check(event)).toBe(false)
  windows.set('main', win)
  expect(check(event, true)).toBe(true)
  sender.mainFrame = { ...mainFrame }
  expect(check(event)).toBe(false)
  sender.mainFrame = mainFrame
  mainFrame.url = base + '?other'
  expect(check(event)).toBe(false)
  mainFrame.url = base
  destroyed = true
  expect(check(event)).toBe(false)
  destroyed = false
  closing = true
  expect(check(event)).toBe(false)
})
