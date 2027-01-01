import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { registerAppLifecycle } from '../../src/main/lifecycle/appLifecycle'
import { createServiceShutdown } from '../../src/main/lifecycle/serviceShutdown'

describe('应用生命周期装配', () => {
  it('单实例锁失败时只退出，不启动服务', () => {
    const host = {
      requestSingleInstanceLock: vi.fn(() => false),
      quit: vi.fn(),
      once: vi.fn(),
      on: vi.fn(),
      releaseSingleInstanceLock: vi.fn()
    }
    const deps = {
      bring: vi.fn(),
      listen: vi.fn(),
      beforeQuit: vi.fn(),
      start: vi.fn()
    }

    expect(registerAppLifecycle(host as never, deps)).toBe(false)
    expect(host.quit).toHaveBeenCalledOnce()
    expect(deps.listen).not.toHaveBeenCalled()
    expect(deps.start).not.toHaveBeenCalled()
  })

  it('成功时按连接、退出和启动顺序注册回调', () => {
    const listeners = new Map<string, (...args: never[]) => void>()
    const host = {
      requestSingleInstanceLock: vi.fn(() => true),
      quit: vi.fn(),
      once: vi.fn((event: string, listener: () => void) =>
        listeners.set(event, listener as (...args: never[]) => void)
      ),
      on: vi.fn((event: string, listener: (...args: never[]) => void) => listeners.set(event, listener)),
      releaseSingleInstanceLock: vi.fn()
    }
    const order: string[] = []
    const deps = {
      bring: vi.fn(() => order.push('bring')),
      listen: vi.fn(() => order.push('listen')),
      beforeQuit: vi.fn(() => order.push('before-quit')),
      start: vi.fn(() => order.push('start'))
    }

    expect(registerAppLifecycle(host as never, deps)).toBe(true)
    expect(order).toEqual(['listen', 'start'])
    listeners.get('second-instance')?.()
    listeners.get('before-quit')?.()
    listeners.get('quit')?.()
    expect(order).toEqual(['listen', 'start', 'bring', 'before-quit'])
    expect(host.releaseSingleInstanceLock).toHaveBeenCalledOnce()
  })
})

describe('调试启动器退出', () => {
  function launch(packaged = false, start = vi.fn()) {
    const host = Object.assign(new EventEmitter(), {
      isPackaged: packaged, requestSingleInstanceLock: () => true,
      quit: vi.fn(), releaseSingleInstanceLock: vi.fn()
    })
    registerAppLifecycle(host as never, {
      bring: vi.fn(), listen: vi.fn(), beforeQuit: vi.fn(), start
    })
    return host
  }

  it('初始化时启动器已消失，不再启动服务或创建轮询', () => {
    vi.useFakeTimers()
    vi.stubEnv('LIGHTMUSIC_DEBUG_OWNER', String(process.ppid))
    const probe = vi.spyOn(process, 'kill').mockImplementation(() => {
      throw Object.assign(Error(), { code: 'ESRCH' })
    })
    try {
      const start = vi.fn()
      const host = launch(false, start)
      expect(start).not.toHaveBeenCalled()
      expect(host.quit).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
      expect(probe).toHaveBeenCalledWith(process.ppid, 0)
    } finally {
      probe.mockRestore()
      vi.useRealTimers()
      vi.unstubAllEnvs()
    }
  })

  it('只有直属启动器确定消失时才走一次正常退出', () => {
    vi.useFakeTimers()
    vi.stubEnv('LIGHTMUSIC_DEBUG_OWNER', String(process.ppid))
    const probe = vi.spyOn(process, 'kill').mockReturnValueOnce(true).mockReturnValueOnce(true)
      .mockImplementationOnce(() => { throw Object.assign(Error(), { code: 'EPERM' }) })
      .mockImplementation(() => { throw Object.assign(Error(), { code: 'ESRCH' }) })
    try {
      const host = launch()
      vi.advanceTimersByTime(500)
      expect(host.quit).not.toHaveBeenCalled()
      vi.advanceTimersByTime(250)
      expect(host.quit).toHaveBeenCalledOnce()
      vi.advanceTimersByTime(3000)
      expect(probe.mock.calls).toEqual(Array(4).fill([process.ppid, 0]))
      expect(host.quit).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      probe.mockRestore()
      vi.useRealTimers()
      vi.unstubAllEnvs()
    }
  })

  it('普通启动、错配的父进程和安装包均不检测，主动退出撤销检测', () => {
    vi.useFakeTimers()
    try {
      vi.stubEnv('LIGHTMUSIC_DEBUG_OWNER', undefined)
      launch()
      vi.stubEnv('LIGHTMUSIC_DEBUG_OWNER', String(process.pid))
      launch()
      vi.stubEnv('LIGHTMUSIC_DEBUG_OWNER', String(process.ppid))
      launch(true)
      expect(vi.getTimerCount()).toBe(0)
      const host = launch()
      expect(vi.getTimerCount()).toBe(1)
      host.emit('will-quit')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
      vi.unstubAllEnvs()
    }
  })
})

describe('服务退出编排', () => {
  it('按阶段释放且重复调用不重复释放', () => {
    const events: string[] = []
    const stop = createServiceShutdown(
      () => events.push('mark-exiting'),
      [[() => events.push('stop-a'), () => events.push('stop-b')], [() => events.push('stop-c')]]
    )

    stop()
    stop()

    expect(events).toEqual(['mark-exiting', 'stop-a', 'stop-b', 'stop-c'])
  })
})

it('单项清理失败时仍释放其余资源，重复退出不重试已执行的清理', () => {
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  const late = vi.fn()
  const final = vi.fn()
  const stop = createServiceShutdown(vi.fn(), [[() => { throw Error('closed') }, late], [final]])
  try {
    stop()
    stop()
    expect(late).toHaveBeenCalledOnce()
    expect(final).toHaveBeenCalledOnce()
    expect(report).toHaveBeenCalledOnce()
  } finally {
    report.mockRestore()
  }
})
