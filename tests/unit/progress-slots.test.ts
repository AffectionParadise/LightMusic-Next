import { expect, it, vi } from 'vitest'
import { progressSlots } from '../../src/renderer/src/ui/progressSlots'

it('orders slots stably, snapshots definitions and disposes only the original registration', () => {
  const slots = progressSlots()
  const change = vi.fn()
  const stop = slots.subscribe(change)
  const a = { id: 'a', slot: 'progress.layer' as const, View: () => null }
  const dispose = slots.register(a)
  const initial = slots.snapshot()
  slots.register({ ...a, id: 'b', slot: 'progress.trailing' })
  slots.register({ ...a, id: 'c', slot: 'progress.leading', order: 0 })
  a.id = 'changed'
  expect(initial.map(item => item.id)).toEqual(['a'])
  expect(slots.snapshot().map(item => item.id)).toEqual(['c','a','b'])
  expect(() => slots.register({ ...a, id: 'b' })).toThrow()
  expect(() => slots.register({ ...a, order: Infinity })).toThrow()
  dispose()
  expect(change).toHaveBeenCalledTimes(4)
  stop()
  slots.register({ ...a, id: 'a' })
  dispose()
  expect(slots.snapshot().map(item => item.id)).toEqual(['c','b','a'])
  expect(change).toHaveBeenCalledTimes(4)
})
