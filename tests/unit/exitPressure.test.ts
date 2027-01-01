import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { exitTargets, observeExitPressure } from '../../src/main/lifecycle/exitPressure'
import { assistExit, exitPriority } from '../../src/services/integrations/exitThreads'

const parent = 451
const target = { pid: 452, creationTime: 2300 }
const gpu = { ...target, type: 'GPU' as const }
const utility = (pid: number, serviceName: string) => ({ ...target, pid, type: 'Utility' as const, serviceName })

describe('退出阶段的调度范围', () => {
  it('只接纳自己的主进程、渲染进程、GPU 与指定的 Chromium 服务，忽略翻译名称', () => {
    const rows = exitTargets([
      gpu, { ...target, pid: 453, type: 'Browser' }, { ...target, pid: 454, type: 'Tab' },
      { ...target, pid: process.pid, type: 'Browser' },
      utility(455, 'network.mojom.NetworkService'), utility(456, 'audio.mojom.AudioService'),
      utility(457, 'video_capture.mojom.VideoCaptureService'), utility(458, 'Network Service'), utility(459, '其他任务')
    ])
    expect(rows.map(row => row.pid)).toEqual([452, process.pid, 455, 456, 457, 454])
  })

  it('补回卸载前的渲染进程，重复编号使用最终快照的创建时间', () => {
    const tab = { ...target, type: 'Tab' as const }
    const old = { ...tab, pid: 461 }
    const host = Object.assign(new EventEmitter(), { getAppMetrics: vi.fn()
      .mockReturnValueOnce([tab, old]).mockReturnValue([{ ...tab, creationTime: 4600 }]) })
    const launch = vi.fn()
    let ticks = 0
    observeExitPressure(host as never, () => ({ total: ++ticks, idle: 0 }), launch)
    host.emit('before-quit')
    host.emit('quit')
    expect(launch).toHaveBeenCalledExactlyOnceWith([{ pid: target.pid, creationTime: 4600 }, { pid: 461, creationTime: 2300 }])
  })

  it.each([[100, 15, 1], [100, 16, 0], [0, 0, 0], [100, -1, 0]])(
    '退出期间累计 %i，空闲 %i 时只在真正退出后执行 %i 次', (total, idle, count) => {
      const host = Object.assign(new EventEmitter(), { getAppMetrics: vi.fn(() => [gpu]) })
      const launch = vi.fn()
      const sample = vi.fn().mockReturnValueOnce({ total: 0, idle: 0 }).mockReturnValue({ total, idle })
      observeExitPressure(host as never, sample, launch)
      host.emit('before-quit')
      host.emit('before-quit')
      host.emit('will-quit')
      expect(launch).not.toHaveBeenCalled()
      host.emit('quit')
      host.emit('quit')
      expect(sample).toHaveBeenCalledTimes(2)
      expect(launch).toHaveBeenCalledTimes(count)
      expect(host.getAppMetrics).toHaveBeenCalledTimes(1 + count)
    })

  it('调度失败不会阻断后续退出监听', () => {
    const host = Object.assign(new EventEmitter(), { getAppMetrics: () => [gpu] })
    const ended = vi.fn()
    let ticks = 0
    observeExitPressure(host as never, () => ({ total: ++ticks, idle: 0 }), () => { throw Error('无法启动') })
    host.emit('before-quit')
    host.once('quit', ended)
    host.emit('quit')
    expect(ended).toHaveBeenCalledOnce()
  })

  it('不更改普通及更高优先级，不介入未知进程类', () => {
    for (const q of [-15, -4]) expect(exitPriority(0x20, q)).toBe(0)
    for (const q of [-15, -6]) expect(exitPriority(0x8000, q)).toBe(-2)
    for (const q of [-2, -1, 0, 1, 2, 0x7fffffff]) {
      expect(exitPriority(0x20, q)).toBeUndefined()
      expect(exitPriority(0x8000, q)).toBeUndefined()
    }
    expect(exitPriority(0x80, -15)).toBeUndefined()
  })
})

function api() {
  return {
    open: vi.fn(() => 7),
    close: vi.fn(),
    identity: vi.fn(() => ({ parent, pid: target.pid, created: target.creationTime + 0.55 })),
    alive: vi.fn(() => true),
    visit: vi.fn(),
    finished: vi.fn(() => true)
  }
}

describe('退出进程身份与句柄', () => {
  const request = () => ({ owner: parent, started: Date.now(), targets: [target, target] })
  it('拒绝非直属父进程、过期请求和空列表', () => {
    const load = vi.fn(api)
    assistExit(request(), parent + 1, load)
    assistExit({ ...request(), started: Date.now() - 3500 }, parent, load)
    assistExit({ ...request(), targets: [] }, parent, load)
    expect(load).not.toHaveBeenCalled()
  })
  it('拒绝编号复用、父进程变化、时间未知和无权打开的进程', () => {
    const system = api()
    system.open.mockReturnValueOnce(0)
    system.identity.mockReturnValueOnce({ parent, pid: 456, created: 2301 })
      .mockReturnValueOnce({ parent: 453, pid: 457, created: 2300 })
      .mockReturnValueOnce({ parent, pid: 458, created: NaN })
    const targets = [455, 456, 457, 458].map(pid => ({ ...target, pid }))
    assistExit({ ...request(), targets }, parent, () => system)
    expect(system.visit).not.toHaveBeenCalled()
    expect(system.close).toHaveBeenCalledTimes(3)
  })
  it('只复查存活的原实例，后建线程也覆盖，结束后不再等待', () => {
    const system = api()
    system.alive.mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValue(false)
    system.finished.mockReturnValue(false)
    assistExit(request(), parent, () => system)
    expect(system.open).toHaveBeenCalledOnce()
    expect(system.visit).toHaveBeenCalledTimes(2)
    expect(system.finished).toHaveBeenCalledTimes(2)
    expect(system.close).toHaveBeenCalledExactlyOnceWith(7)
  })
  it('父进程也要比对创建时间，不能使用复用编号的其他实例', () => {
    const system = api()
    system.identity.mockReturnValueOnce({ parent: 12, pid: parent, created: 2301 })
      .mockReturnValueOnce({ parent: 12, pid: parent, created: 2300 })
    const input = { ...request(), targets: [{ ...target, pid: parent }] }
    assistExit(input, parent, () => system)
    expect(system.visit).not.toHaveBeenCalled()
    assistExit(input, parent, () => system)
    expect(system.visit).toHaveBeenCalledExactlyOnceWith(7, parent)
    expect(system.close).toHaveBeenCalledTimes(2)
  })
  it('等待失败也归还全部成功打开的句柄', () => {
    const system = api()
    system.finished.mockImplementation(() => { throw Error('等待失败') })
    expect(() => assistExit(request(), parent, () => system)).toThrow('等待失败')
    expect(system.close).toHaveBeenCalledExactlyOnceWith(7)
  })
})
