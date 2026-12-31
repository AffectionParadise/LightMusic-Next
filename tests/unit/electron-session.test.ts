import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'

const helper = '../helpers/electron-session.mjs'
const { lostWindowConnection, ownApplication } = await import(helper)
const closed = new Error('page.waitForTimeout: Target page, context or browser has been closed')
const healthy = {
  pageClosed: true, contextClosed: true, sameDocument: true, alive: true, exited: false, crashed: false
}

it('仅识别原窗口和原文档都存活的浏览器连接中断', () => {
  expect(lostWindowConnection(closed, healthy)).toBe(true)
  expect(lostWindowConnection(new Error('browserContext.newCDPSession: Target page, context or browser has been closed\nBrowser logs:'), healthy)).toBe(true)
  for (const key of Object.keys(healthy) as (keyof typeof healthy)[])
    expect(lostWindowConnection(closed, { ...healthy, [key]: !healthy[key] })).toBe(false)
  for (const message of ['Timeout 7000ms exceeded', 'page.waitForFunction: Target crashed', '断言失败'])
    expect(lostWindowConnection(new Error(message), healthy)).toBe(false)
})

it('断开渲染控制后先通知主进程，等到启动进程退出才允许重开', async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const context = new EventEmitter()
  const app = {
    process: () => child, context: () => context,
    evaluate: vi.fn().mockResolvedValue(undefined), close: vi.fn().mockResolvedValue(undefined)
  }
  const session = ownApplication(app)
  context.emit('close')
  const stopped = vi.fn()
  const first = session.close()
  expect(session.close()).toBe(first)
  const done = first.then(stopped)
  await vi.waitFor(() => expect(app.close).toHaveBeenCalledOnce())
  expect(app.evaluate).toHaveBeenCalledBefore(app.close)
  expect(stopped).not.toHaveBeenCalled()
  child.emit('exit', 0)
  await Promise.resolve()
  expect(stopped).not.toHaveBeenCalled()
  child.emit('close', 0)
  await done
  expect(stopped).toHaveBeenCalledOnce()
})

it.each([[1, null], [null, 'SIGTERM']] as const)('退出码 %s、信号 %s 异常时禁止重开', async (code, signal) => {
  for (const early of [true, false]) {
    const child = Object.assign(new EventEmitter(), { exitCode: early ? code : null, signalCode: early ? signal : null })
    const session = ownApplication({
      process: () => child, context: () => new EventEmitter(),
      close: async () => { child.emit('close', code, signal) }
    })
    await expect(session.close()).rejects.toThrow('测试应用异常退出 ' + (signal ?? code))
  }
})

it('主进程控制也已中断时清理会失败，不能继续启动新资料', async () => {
  vi.useFakeTimers()
  try {
    const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
    const session = ownApplication({
      process: () => child, context: () => new EventEmitter(), close: async () => {}
    })
    const result = expect(session.close()).rejects.toThrow('等待测试应用退出超时')
    await vi.runAllTimersAsync()
    await result
  } finally {
    vi.useRealTimers()
  }
})

it('启动读取失败也要关闭测试实例，保留最先发生的错误', async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const app = {
    process: () => child, context: () => new EventEmitter(),
    firstWindow: vi.fn().mockRejectedValue(Error('没有窗口')),
    close: vi.fn(async () => { child.emit('close', 0) })
  }
  const open = async () => {
    await using session = ownApplication(app)
    await session.firstWindow()
  }
  await expect(open()).rejects.toThrow('没有窗口')
  expect(app.close).toHaveBeenCalledOnce()
})
