import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'

const helper = '../helpers/electron-session.mjs'
const { lostWindowConnection, originalDocument, ownApplication, waitForProcesses } = await import(helper)
const processHelper = '../helpers/electron-process.mjs'
const { processWaits } = await import(processHelper)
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

const documentState = {
  id: 1, web: 2, renderer: 3, origin: 100, ready: 'complete', matches: true, alive: true, sameDocument: true
}
it('只接受仍在原窗口与原渲染进程内、能答复查询的同一份文档', () => {
  expect(originalDocument(documentState, documentState)).toBe(true)
  for (const invalid of [{ id: 4 }, { web: 4 }, { renderer: 4 }, { origin: 120 },
    { matches: false }, { ready: 'loading' }])
    expect(originalDocument(documentState, { ...documentState, ...invalid })).toBe(false)
  expect(originalDocument(documentState, null)).toBe(false)
  expect(originalDocument(null, documentState)).toBe(false)
  expect(originalDocument({ ...documentState, renderer: 0 }, { ...documentState, renderer: 0 })).toBe(false)
})

async function monitored() {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const context = new EventEmitter(), page = new EventEmitter()
  const evaluate = vi.fn().mockResolvedValue(documentState)
  const session = ownApplication({
    process: () => child, context: () => context, firstWindow: async () => page,
    browserWindow: async () => ({
      evaluateHandle: async () => ({ evaluate, dispose: async () => {} }), dispose: async () => {}
    }),
    evaluate: async () => {}, close: async () => { child.emit('close', 0) }
  })
  await session.firstWindow()
  await session.rememberDocument('main')
  return { session, context, page, evaluate }
}

it('协议报错早于上下文关闭时等同一轮通知，窗口单独关闭不能触发重开', async () => {
  const { session, context, page, evaluate } = await monitored()
  page.emit('close')
  expect(await session.disconnected(closed)).toBe(false)
  expect(evaluate).toHaveBeenCalledOnce()
  const result = session.disconnected(closed)
  queueMicrotask(() => context.emit('close'))
  expect(await result).toBe(true)
  expect(evaluate).toHaveBeenCalledTimes(2)
  await session.close()
})

it('断连复核失败或查询中渲染进程崩溃时保留原始失败', async () => {
  const { session, context, page, evaluate } = await monitored()
  context.emit('close')
  page.emit('close')
  evaluate.mockRejectedValueOnce(Error('主进程也已断开'))
  expect(await session.disconnected(closed)).toBe(false)
  evaluate.mockImplementationOnce(async () => { page.emit('crash'); return documentState })
  expect(await session.disconnected(closed)).toBe(false)
  await session.close()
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
  // Windows 要在退出命令之前取到子进程清单，即使页面连接已经关闭。
  if (process.platform === 'win32') {
    const getAppMetrics = vi.fn(() => [])
    const quit = vi.fn()
    const api = { app: { getAppMetrics, quit } }
    for (const [read] of app.evaluate.mock.calls) read(api)
    expect(getAppMetrics).toHaveBeenCalledBefore(quit)
  }
  expect(stopped).not.toHaveBeenCalled()
  child.emit('exit', 0)
  await Promise.resolve()
  expect(stopped).not.toHaveBeenCalled()
  child.emit('close', 0)
  await done
  expect(stopped).toHaveBeenCalledOnce()
})

it('退出请求仅在资料清单读取之后、调用关闭之前通知一次', async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const order: string[] = []
  const session = ownApplication({
    process: () => child, context: () => new EventEmitter(),
    evaluate: async () => { order.push('metrics'); return [] },
    close: async () => { order.push('close'); child.emit('close', 0) }
  }, { beforeClose: () => order.push('request') })
  await Promise.all([session.close(), session.close()])
  expect(order).toEqual(process.platform === 'win32' ? ['metrics', 'request', 'close'] : ['request', 'close'])
})

it.runIf(process.platform === 'win32')('退出清单仅按精确服务名区分视频采集、音频与网络进程', async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const getAppMetrics = () => [
    'video_capture.mojom.VideoCaptureService', 'network.mojom.NetworkService', 'audio.mojom.AudioService',
    'Video Capture', 'video_capture.mojom.VideoCaptureService'
  ].map((serviceName, i) => ({ pid: 999900 + i, type: i === 4 ? 'Tab' : 'Utility', serviceName }))
  const observed = vi.fn()
  const missing = vi.spyOn(process, 'kill').mockImplementation(() => { throw Object.assign(Error(), { code: 'ESRCH' }) })
  try {
    const session = ownApplication({
      process: () => child, context: () => new EventEmitter(),
      evaluate: (read: (arg: object) => unknown) => read({ app: { getAppMetrics } }),
      close: async () => { child.emit('close', 0) }
    }, { beforeClose: observed })
    await session.close()
    expect(observed.mock.calls[0][0].map((item: { type: string }) => item.type)).toEqual(
      ['VideoCapture', 'Network', 'Audio', 'Utility', 'Tab'])
  } finally {
    missing.mockRestore()
  }
})

it('退出观察失败仍正常关闭应用并保留诊断错误', async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const close = vi.fn(async () => { child.emit('close', 0) })
  const failure = Error('观察失败')
  const session = ownApplication({
    process: () => child, context: () => new EventEmitter(), close
  }, { beforeClose: () => { throw failure } })
  await expect(session.close()).rejects.toBe(failure)
  expect(close).toHaveBeenCalledOnce()
})

it.each([0, 1])('关闭回执中断后仍须等管道关闭，并保留原错误和退出码 %s', async code => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const failure = Error('关闭回执丢失')
  const close = vi.fn(async () => { throw failure })
  const session = ownApplication({ process: () => child, context: () => new EventEmitter(), close })
  const caught = vi.fn()
  const stopped = session.close().catch(caught)
  await new Promise(resolve => setImmediate(resolve))
  expect(close).toHaveBeenCalledOnce()
  child.emit('exit', code)
  await new Promise(resolve => setImmediate(resolve))
  expect(caught).not.toHaveBeenCalled()
  child.emit('close', code)
  await stopped
  if (code) {
    const error = caught.mock.calls[0][0]
    expect(error).toBeInstanceOf(AggregateError)
    expect(error.errors[0]).toBe(failure)
    expect(error.errors[1].message).toContain('测试应用异常退出 1')
  } else expect(caught.mock.calls[0][0]).toBe(failure)
  expect(close).toHaveBeenCalledOnce()
})

it.runIf(process.platform === 'win32')('关闭回执失败且启动壳已退出，仍要等本次图形进程并只发送一次关闭请求', async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null })
  const failure = Error('回执中断')
  const order: string[] = []
  const probe = vi.spyOn(process, 'kill').mockImplementationOnce(() => {
    order.push('active')
    return true
  }).mockImplementation(() => {
    order.push('gone')
    throw Object.assign(Error(), { code: 'ESRCH' })
  })
  try {
    // 不提供创建时间，确保只走测试替身，不打开系统句柄。
    const session = ownApplication({
      process: () => child, context: () => new EventEmitter(),
      evaluate: async () => [{ pid: 999991, type: 'GPU' }],
      close: async () => { order.push('close'); child.emit('close', 0); throw failure }
    }, { afterClose: () => order.push('done') })
    await expect(session.close()).rejects.toBe(failure)
    await expect(session.close()).rejects.toBe(failure)
    expect(order).toEqual(['close', 'active', 'gone', 'done'])
    expect(probe.mock.calls).toEqual([[999991, 0], [999991, 0]])
  } finally {
    probe.mockRestore()
  }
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

it('启动器退出后等到最后一个服务释放，只探测活着的本轮进程', async () => {
  const missing = () => { throw Object.assign(Error(), { code: 'ESRCH' }) }
  const probe = vi.spyOn(process, 'kill')
    .mockImplementationOnce(missing).mockReturnValueOnce(true).mockImplementation(missing)
  try {
    await waitForProcesses([{ pid: 999991, type: 'Browser' }, { pid: 999992, type: 'GPU' }])
    expect(probe.mock.calls).toEqual([[999991, 0], [999992, 0], [999992, 0]])
    await expect(waitForProcesses([{ pid: -1 }])).rejects.toThrow('测试进程号无效')
  } finally {
    probe.mockRestore()
  }
})

it('进程号已不可见时仍要等原实例的句柄就绪，无法确认身份才沿用探测', async () => {
  const missing = vi.spyOn(process, 'kill').mockImplementation(() => {
    throw Object.assign(Error(), { code: 'ESRCH' })
  })
  const seen: number[] = []
  try {
    await waitForProcesses([{ pid: 999991, type: 'GPU' }, { pid: 999992, type: 'Utility' }], (pid: number) => {
      seen.push(pid)
      return pid === 999992 ? 'unknown' : seen.length === 1 ? 'active' : 'gone'
    })
    expect(seen).toEqual([999991, 999992, 999991])
    expect(missing.mock.calls).toEqual([[999992, 0]])
  } finally {
    missing.mockRestore()
  }
})

it('只持有本轮实例句柄，进程号复用时不跟踪新进程，退出和取消都只释放一次', async () => {
  const close = vi.fn()
  const open = vi.fn((pid: number) => pid)
  const poll = vi.fn().mockReturnValueOnce(258).mockReturnValueOnce(0).mockReturnValue(258)
  const waits = processWaits({ open, timing: () => ({ created: 10.6 }), poll, close })
  const child = { pid: 999991, creationTime: 10 }
  const reused = { pid: 999992, creationTime: 1 }
  waits.capture([child, child, reused, { pid: 999993, creationTime: 11 }, { pid: process.pid, creationTime: 10 }])
  expect(waits.read(reused.pid)).toBe('replaced')
  expect(waits.read(child.pid)).toBe('active')
  await waitForProcesses([child, reused], waits.read)
  expect(waits.read(child.pid)).toBe('gone')
  expect(poll.mock.calls).toEqual([[child.pid], [child.pid]])
  waits.dispose()
  waits.dispose()
  waits.capture([{ pid: 999994, creationTime: 10 }])
  expect(open.mock.calls).toEqual([[999991], [999992], [999993]])
  expect(close.mock.calls).toEqual([[999992], [999991], [999993]])
})

it('无法读取创建时间或等待状态时不能误报进程退出', () => {
  const close = vi.fn()
  const timing = vi.fn().mockReturnValueOnce(undefined).mockReturnValue({ created: 10 })
  const waits = processWaits({ open: (pid: number) => pid, timing, poll: () => 0xffffffff, close })
  waits.capture([{ pid: 999991, creationTime: 10 }, { pid: 999992, creationTime: 10 }])
  expect(close.mock.calls).toEqual([[999991]])
  expect(waits.read(999991)).toBe('unknown')
  expect(waits.read(999992)).toBe('unknown')
  waits.dispose()
  expect(close.mock.calls).toEqual([[999991], [999992]])
})

it('只在原句柄就绪时读退出时间，共享清理先读到也要保留最后一次存活和回收区间', async () => {
  const events: string[] = []
  let time = 1000
  const api = {
    open: () => 17,
    poll: () => time < 1900 ? 258 : 0,
    timing: (_handle: number, exited: boolean) => {
      if (!exited) return { created: 1, cpu: 800.5 }
      events.push('exit')
      return { exit: 1250.5, cpu: 831.75 }
    },
    close: () => events.push('close')
  }
  const waits = processWaits(api, () => ({ wall: time, tick: time - 1000 }))
  const item = { pid: 999991, type: 'Network', creationTime: 1 }
  waits.capture([item])
  expect(waits.read(item.pid)).toBe('active')
  time = 1800
  expect(waits.read(item.pid)).toBe('active')
  expect(events).toEqual([])
  time = 1900
  await waitForProcesses([item], waits.read)
  waits.dispose()
  expect(waits.read(item.pid)).toBe('gone')
  expect(waits.diagnostics(item.pid)).toEqual({ exitToSignalMs: [549, 651], cpuMs: 31 })
  expect(events).toEqual(['exit', 'close'])
})

it.each([0, 5, 0xc0000005, undefined])('只在原句柄就绪后读一次实际退出码 %s，读取失败也能回收', value => {
  const close = vi.fn()
  const exitCode = vi.fn(() => {
    if (value === undefined) throw Error('退出码不可读')
    return value
  })
  const waits = processWaits({
    open: () => 22, timing: () => ({ created: 1, exit: 1, cpu: 3 }),
    poll: vi.fn().mockReturnValueOnce(258).mockReturnValue(0), exitCode, close
  }, () => ({ wall: 1, tick: 1 }))
  const pid = 999993
  waits.capture([{ pid, creationTime: 1 }])
  expect(waits.read(pid)).toBe('active')
  expect(exitCode).not.toHaveBeenCalled()
  expect(waits.read(pid)).toBe('gone')
  waits.dispose()
  expect(waits.diagnostics(pid).exitCode).toBe(value)
  expect(waits.diagnostics(pid).cpuMs).toBe(0)
  expect(exitCode).toHaveBeenCalledExactlyOnceWith(22)
  expect(exitCode).toHaveBeenCalledBefore(close)
  expect(close).toHaveBeenCalledOnce()
})

it('退出时间不可读、晚于观察或发生系统校时时不推断阻塞耗时，不影响句柄回收', () => {
  for (const fault of ['failed', 'future', 'adjusted', 'first', 'clock']) {
    let done = false
    const close = vi.fn()
    const waits = processWaits({
      open: () => 17, poll: () => done ? 0 : 258, exitCode: () => 17,
      timing: (_handle: number, exited: boolean) => {
        if (!exited) return { created: 1, cpu: 40 }
        if (fault === 'failed') throw Error('无法取得时间')
        return { exit: fault === 'future' ? 4000 : 1100, cpu: 20 }
      }, close
    }, () => {
      if (fault === 'clock') throw Error('无法读取时钟')
      return { wall: done ? 2000 : 1000, tick: done ? (fault === 'adjusted' ? 10 : 1000) : 0 }
    })
    waits.capture([{ pid: 999992, creationTime: 1 }])
    if (fault !== 'first') expect(waits.read(999992)).toBe('active')
    done = true
    expect(waits.read(999992)).toBe('gone')
    expect(waits.diagnostics(999992)).toEqual({ exitCode: 17 })
    waits.dispose()
    expect(close).toHaveBeenCalledOnce()
  }
})
