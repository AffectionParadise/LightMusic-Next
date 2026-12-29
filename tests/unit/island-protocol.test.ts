import { describe, expect, it } from 'vitest'
import { acceptsIslandAction } from '../../src/main/windows/islandProtocol'

describe('音乐岛窗口动作协议', () => {
  it('按窗口角色限制动作范围', () => {
    expect(acceptsIslandAction('island', 'ready', undefined, 'win32')).toBe(true)
    expect(acceptsIslandAction('island', 'focus', undefined, 'win32')).toBe(false)
    expect(acceptsIslandAction('island-card', 'expand', undefined, 'win32')).toBe(false)
    expect(acceptsIslandAction('island-menu', 'ready', undefined, 'win32')).toBe(true)
    expect(acceptsIslandAction('island-menu', 'close', undefined, 'win32')).toBe(false)
  })

  it('校验来源、艺人、跳转和平台参数', () => {
    expect(acceptsIslandAction('island-card', 'source', -1, 'win32')).toBe(true)
    expect(acceptsIslandAction('island-card', 'source', 2147483647, 'win32')).toBe(true)
    expect(acceptsIslandAction('island-card', 'source', 2147483648, 'win32')).toBe(false)
    expect(acceptsIslandAction('island-card', 'online', undefined, 'linux')).toBe(false)
    expect(acceptsIslandAction('island-card', 'credit', 29, 'win32')).toBe(true)
    expect(acceptsIslandAction('island-card', 'credit', 30, 'win32')).toBe(false)
    expect(acceptsIslandAction('island-card', 'seek', Number.NaN, 'win32')).toBe(false)
    expect(acceptsIslandAction('island-card', 'seek', 12.5, 'win32')).toBe(true)
    expect(acceptsIslandAction('island-card', 'ready', 1, 'win32')).toBe(false)
    expect(acceptsIslandAction('island-card', 'unknown', undefined, 'win32')).toBe(false)
  })
})
