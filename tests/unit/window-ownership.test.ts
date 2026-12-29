import { describe, expect, it } from 'vitest'
import { canPublishWindow, ownsWindow } from '../../src/main/windows/windowOwnership'

const windowStub = (destroyed = false) => ({ isDestroyed: () => destroyed })

describe('窗口实例所有权', () => {
  it('只接受角色表当前持有的实例', () => {
    const current = windowStub()
    expect(ownsWindow(current, current)).toBe(true)
    expect(ownsWindow(current, windowStub())).toBe(false)
    expect(ownsWindow(undefined, current)).toBe(false)
  })

  it('拒绝退出中、销毁中和被替换实例的回调', () => {
    const current = windowStub()
    expect(canPublishWindow(current, current, false)).toBe(true)
    expect(canPublishWindow(current, current, true)).toBe(false)
    expect(canPublishWindow(windowStub(), current, false)).toBe(false)
    const destroyed = windowStub(true)
    expect(canPublishWindow(destroyed, destroyed, false)).toBe(false)
  })
})
