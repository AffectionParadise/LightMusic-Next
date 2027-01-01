import { expect, test, vi } from 'vitest'
import { watchPixelRatio } from '../../src/renderer/src/ui/displayLayout'

function display() {
  const queries: EventTarget[] = []
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  const host = {
    devicePixelRatio: 1,
    matchMedia() {
      const query = new EventTarget()
      queries.push(query)
      return query
    },
    requestAnimationFrame(callback: FrameRequestCallback) {
      frames.set(++id, callback)
      return id
    },
    cancelAnimationFrame(frame: number) {
      frames.delete(frame)
    }
  }
  function tick() {
    for (const [frame, callback] of [...frames]) {
      if (frames.delete(frame)) callback(0)
    }
  }
  return { win: host as unknown as Window, host, queries, frames, tick }
}

test('同尺寸换屏不发事件时菜单按帧校正一次，迟到通知不重复定位', () => {
  const { win, host, queries, frames, tick } = display()
  const change = vi.fn()
  const stop = watchPixelRatio(win, change, true)
  tick()
  expect(change).not.toHaveBeenCalled()
  host.devicePixelRatio = 1.75
  tick()
  queries[0].dispatchEvent(new Event('change'))
  queries[1].dispatchEvent(new Event('change'))
  tick()
  expect(change).toHaveBeenCalledTimes(1)
  host.devicePixelRatio = 1
  change.mockImplementationOnce(stop)
  tick()
  expect(change).toHaveBeenCalledTimes(2)
  expect(frames.size).toBe(0)
  host.devicePixelRatio = 2
  queries.at(-1)!.dispatchEvent(new Event('change'))
  expect(change).toHaveBeenCalledTimes(2)
})

test('常驻控件沿用分辨率通知，换屏后重新订阅且没有常驻动画帧', () => {
  const { win, host, queries, frames } = display()
  const change = vi.fn()
  const stop = watchPixelRatio(win, change)
  host.devicePixelRatio = 1.25
  queries[0].dispatchEvent(new Event('change'))
  host.devicePixelRatio = 1.5
  queries[0].dispatchEvent(new Event('change'))
  expect(change).toHaveBeenCalledTimes(1)
  queries[1].dispatchEvent(new Event('change'))
  expect(change).toHaveBeenCalledTimes(2)
  expect(frames.size).toBe(0)
  stop()
})
