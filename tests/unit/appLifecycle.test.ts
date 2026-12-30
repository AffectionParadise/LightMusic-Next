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
