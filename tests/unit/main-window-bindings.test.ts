import { describe, expect, it, vi } from 'vitest'
import { createMainWindowBindings } from '../../src/main/ipc/mainWindow'

describe('主窗口装配绑定', () => {
  it('统一读取主窗口并只允许可信发送者进入 IPC', () => {
    const main = { id: 'main' } as never
    const windows = new Map([['main', main]])
    const trusted = vi.fn((event: unknown, onlyMain?: boolean) => event === 'ok' && onlyMain === true)
    const bindings = createMainWindowBindings(windows, trusted)
    expect(bindings.mainWindow()).toBe(main)
    expect(bindings.windowFor('ok' as never)).toBe(main)
    expect(bindings.windowFor('bad' as never)).toBeUndefined()
    expect(trusted).toHaveBeenCalledWith('ok', true)
  })

  it('窗口替换后读取最新实例', () => {
    const windows = new Map<string, never>()
    const bindings = createMainWindowBindings(windows, () => true)
    const first = {} as never
    const second = {} as never
    windows.set('main', first)
    expect(bindings.mainWindow()).toBe(first)
    windows.set('main', second)
    expect(bindings.mainWindow()).toBe(second)
  })
})
