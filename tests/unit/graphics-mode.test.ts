import { EventEmitter } from 'node:events'
import type { App } from 'electron'
import { expect, it, vi } from 'vitest'
import { observeGraphics } from '../../src/main/lifecycle/graphicsMode'

function fixture(flags: Record<string, string> = {}) {
  const state: { softwareGraphics?: boolean } = {}
  const changed = vi.fn()
  let accelerated = false
  let status = 'unavailable_software'
  const app = Object.assign(new EventEmitter(), {
    commandLine: {
      hasSwitch: (flag: string) => Object.hasOwn(flags, flag),
      getSwitchValue: (flag: string) => flags[flag] ?? ''
    },
    isHardwareAccelerationEnabled: () => accelerated,
    getGPUFeatureStatus: () => ({ gpu_compositing: status })
  })
  const start = () => observeGraphics(app as unknown as App, state, changed)
  const update = (ok: boolean, mode: string) => {
    accelerated = ok
    status = mode
    app.emit('gpu-info-update')
  }
  return { app, start, update, state, changed }
}

it('启动时等待显卡就绪，重复通知不刷新，掉回软件后可再次恢复', () => {
  const { app, state, start, changed, update } = fixture()
  const stop = start()
  expect(state.softwareGraphics).toBe(true)
  expect(changed).not.toHaveBeenCalled()
  update(true, 'enabled')
  update(true, 'enabled')
  expect(state.softwareGraphics).toBe(false)
  expect(changed).toHaveBeenCalledTimes(1)
  update(true, 'disabled_software')
  update(false, 'enabled')
  expect(state.softwareGraphics).toBe(true)
  expect(changed).toHaveBeenCalledTimes(2)
  update(true, 'enabled_on')
  expect(state.softwareGraphics).toBe(false)
  expect(changed).toHaveBeenCalledTimes(3)
  stop()
  expect(app.listenerCount('gpu-info-update')).toBe(0)
  update(false, 'unavailable_software')
  expect(state.softwareGraphics).toBe(false)
})

it('合成状态尚未上报时保留软件预算，收到明确就绪通知后才启用硬件预算', () => {
  const { start, state, update, changed } = fixture()
  update(true, '')
  const stop = start()
  expect(state.softwareGraphics).toBe(true)
  update(true, 'unknown')
  expect(changed).not.toHaveBeenCalled()
  update(true, 'enabled')
  expect(state.softwareGraphics).toBe(false)
  expect(changed).toHaveBeenCalledTimes(1)
  stop()
})

it('显卡状态已就绪时不依赖后续事件', () => {
  const { start, state, update, changed } = fixture()
  update(true, 'enabled')
  const stop = start()
  expect(state.softwareGraphics).toBe(false)
  expect(changed).not.toHaveBeenCalled()
  stop()
})

it.each([['disable-gpu', ''], ['use-angle', 'swiftshader'], ['use-gl', 'swiftshader-webgl']])(
  '显式指定 %s 时合成状态变化不会解除软件保护', (key, value) => {
    const { start, state, update, changed } = fixture({ [key]: value })
    const stop = start()
    update(true, 'enabled')
    expect(state.softwareGraphics).toBe(true)
    expect(changed).not.toHaveBeenCalled()
    stop()
  }
)
