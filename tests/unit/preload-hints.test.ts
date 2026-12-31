import { afterEach, expect, it, vi } from 'vitest'
import { installWindowHints } from '../../src/preload/windowHints'

afterEach(() => vi.unstubAllGlobals())

it('预加载只转发真实指针退出，键盘选区、伪造事件和未隐藏的文档不清除悬停', () => {
  const handlers = new Map<string, (event: { isTrusted: boolean }) => void>()
  const addEventListener = vi.fn((name, fn) => handlers.set(name, fn))
  const matches = vi.fn().mockReturnValue(true)
  const setAttribute = vi.fn()
  const doc = { documentElement: { matches, setAttribute }, hidden: false, addEventListener }
  vi.stubGlobal('window', { addEventListener })
  vi.stubGlobal('document', doc)
  const send = vi.fn()
  const on = vi.fn()
  installWindowHints({ send, on })
  expect(addEventListener).toHaveBeenCalledWith('pointercancel', expect.any(Function), true)
  const fire = (name: string, trusted = true) => handlers.get(name)!({ isTrusted: trusted })
  fire('blur', false)
  fire('visibilitychange')
  matches.mockReturnValueOnce(false)
  fire('pointercancel')
  expect(send).not.toHaveBeenCalled()
  doc.hidden = true
  fire('visibilitychange')
  fire('blur')
  fire('pointercancel')
  expect(send).toHaveBeenCalledTimes(3)
  expect(send).toHaveBeenCalledWith('hover-exit')
  expect(matches).toHaveBeenCalledWith(':hover:not([data-list-keys])')
  expect(on).toHaveBeenCalledWith('hint-regions', expect.any(Function))
  on.mock.calls[0][1](null, '[]')
  expect(setAttribute).toHaveBeenCalledWith('data-hint-regions', '[]')
})
