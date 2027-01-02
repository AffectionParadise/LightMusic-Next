import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { exitTargets, observeExitPressure } from '../../src/main/lifecycle/exitPressure'
import { assistExit, exitPriority, scanExitThreads } from '../../src/services/integrations/exitThreads'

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

  it('常规清理包含低于普通级的网络线程，保留 GPU 已达到基准 8 的线程', () => {
    for (const q of [-15, -4, -2]) expect(exitPriority(0x20, q)).toBe(0)
    for (const q of [-15, -6]) expect(exitPriority(0x8000, q)).toBe(-2)
    expect(exitPriority(0x8000, -2)).toBeUndefined()
    for (const q of [-1, 0, 1, 2, 0x7fffffff]) {
      expect(exitPriority(0x20, q)).toBeUndefined()
      expect(exitPriority(0x8000, q)).toBeUndefined()
    }
    expect(exitPriority(0x80, -15)).toBeUndefined()
  })

  it('确认退出后的最后一个普通线程最多提高一档，不逐轮叠加', () => {
    expect(exitPriority(0x20, 0, 'last')).toBe(1)
    expect(exitPriority(0x8000, -2, 'last')).toBe(-1)
    for (const q of [-15, -4, -1, 1, 2, 0x7fffffff]) {
      expect(exitPriority(0x20, q, 'last')).toBeUndefined()
      expect(exitPriority(0x8000, q, 'last')).toBeUndefined()
    }
    expect(exitPriority(0x8000, 0, 'last')).toBeUndefined()
    expect(exitPriority(0x80, 0, 'last')).toBeUndefined()
  })

  it('仅助手自身的后台线程可以直接升至基准 9，已有普通和更高档的线程保持原值', () => {
    for (const q of [-4, -2]) expect(exitPriority(0x20, q, 'self')).toBe(1)
    for (const q of [-1, 0, 1, 2]) expect(exitPriority(0x20, q, 'self')).toBeUndefined()
  })
})

describe('Windows 退出线程快照', () => {
  function scan(rows: number[][], result = 259) {
    const ids: number[] = []
    const last = scanExitThreads(parent, row => {
      const next = rows.shift()
      if (!next) return result
      const [id, status = 259, priority = 8, relative = 0, pid = parent] = next
      row.writeUInt32LE(status, 0)
      row.writeUInt32LE(pid, 16)
      row.writeUInt32LE(id, 20)
      row.writeInt32LE(priority, 32)
      row.writeInt32LE(relative, 36)
      return 0
    }, id => ids.push(id))
    return { last, ids }
  }

  it('忽略已结束的线程，普通清理保留低优先级目标', () => {
    expect(scan([[1, 0, 4, -4], [2], [3, 1]])).toEqual({ last: 2, ids: [] })
    expect(scan([[1, 259, 6, -2], [2]])).toEqual({ last: 0, ids: [1] })
  })

  it('空快照、两条活动线程、身份异常、优先级不符或中途失败均不作最后线程处理', () => {
    expect(scan([]).last).toBe(0)
    expect(scan([[1], [2]]).last).toBe(0)
    expect(scan([[1], [2, 0, 8, 0, parent + 1]]).last).toBe(0)
    expect(scan([[1, 259, 9]]).last).toBe(0)
    expect(scan([[1]], 5).last).toBe(0)
  })
})

it('只跟踪本轮新启动的助手，进程号消失后仍要等原始句柄，精确创建时间优先', async () => {
  const helper = '../helpers/electron-process.mjs'
  const { processWaits } = await import(helper)
  const close = vi.fn()
  const poll = vi.fn().mockReturnValueOnce(258).mockReturnValueOnce(0)
  const created = () => 1050.75
  const open = vi.fn((id: number) => id)
  const waits = processWaits({ open, created, timing: () => ({ created: created() }), poll, close })
  const spawned = [1000, 1050]
  waits.capture([{ pid: 711, spawned }, { pid: 712, spawned: [1051, 1052] },
    { pid: 713, spawned, creationTime: 1002 }, { pid: 714, spawned: [1050, 1000] }])
  expect(waits.read(711)).toBe('active')
  waits.capture([{ pid: 711, spawned }])
  expect(waits.read(711)).toBe('gone')
  expect(waits.read(712)).toBe('replaced')
  expect(waits.read(713)).toBe('replaced')
  expect(waits.read(714)).toBe('unknown')
  waits.dispose()
  expect(open).toHaveBeenCalledTimes(3)
  expect(close).toHaveBeenCalledTimes(3)
})

function api() {
  return {
    open: vi.fn(() => 7),
    close: vi.fn(),
    identity: vi.fn(() => ({ parent, pid: target.pid, created: target.creationTime + 0.55 })),
    alive: vi.fn(() => true),
    visit: vi.fn(),
    checkSelf: vi.fn(),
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
    expect(system.checkSelf).toHaveBeenCalledTimes(2)
    const [first, last] = system.checkSelf.mock.invocationCallOrder
    expect(first).toBeLessThan(system.open.mock.invocationCallOrder[0])
    expect(last).toBeGreaterThan(system.close.mock.invocationCallOrder[0])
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
    expect(system.checkSelf).toHaveBeenCalledTimes(2)
  })
})
