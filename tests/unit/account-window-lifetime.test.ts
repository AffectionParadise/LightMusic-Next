import { expect, it, vi } from 'vitest'
import { SourceAccounts } from '../../src/main/integrations/sourceAccounts'

function website() {
  const windows: ReturnType<typeof makeWindow>[] = []
  function makeWindow(cancel: () => void) {
    const controller = new AbortController()
    return {
      cancel, dispose: vi.fn(() => controller.abort()), focus: vi.fn(), finish: vi.fn(),
      client: { signal: controller.signal, fetch: vi.fn(), csrf: async () => '' }
    }
  }
  const manager = new SourceAccounts({
    installed: source => source === 'YY', local: () => [], provider: () => undefined, accept: async () => {},
    open: (_, cancel) => {
      const window = makeWindow(cancel)
      windows.push(window)
      return window
    }
  })
  return { manager, windows, open: () => manager.handle({ op: 'website', source: 'YY', revision: 0 }) }
}

it('旧网站窗口的第二次关闭通知不会移除新窗口', async () => {
  const { windows, manager, open } = website()
  await open()
  windows[0].cancel()
  await open()
  windows[0].cancel()
  await open()
  expect(windows).toHaveLength(2)
  expect(windows[0].dispose).toHaveBeenCalledOnce()
  expect(windows[1].focus).toHaveBeenCalledOnce()
  manager.dispose()
  expect(windows[1].dispose).toHaveBeenCalledOnce()
})

it('服务退出后不得重新打开分区或重复销毁网站窗口', async () => {
  const { windows, manager, open } = website()
  await open()
  manager.dispose()
  manager.dispose()
  windows[0].cancel()
  expect((await open()).error).toBe('changed')
  expect(windows).toHaveLength(1)
  expect(windows[0].dispose).toHaveBeenCalledOnce()
})
