import { expect, it, vi } from 'vitest'
import { windowAudio } from '../../src/renderer/src/audio/windowAudio'
import { silent } from '../../src/renderer/src/lib/windowState'
import { empty, type Clock } from '../../src/shared/model'

function setup() {
  const start = vi.fn((notify: (clock: Clock) => void) => ({
    notify, apply: vi.fn(), dispose: vi.fn(), position: () => ({ session: 2, current: 'song', handoff: 'deck', time: 12 })
  }))
  const player = windowAudio(start)
  const tick = vi.fn()
  const first = player.attach(tick)
  const graph = start.mock.results[0].value
  return { start, player, graph, first, tick }
}

it('刷新组件时同一轮交接时钟，不关闭播放中的音频图或重复应用过期状态', async () => {
  const { start, player, graph, first, tick } = setup()
  graph.notify(silent)
  first.dispose()
  graph.notify(silent)
  const nextTick = vi.fn()
  const second = player.attach(nextTick)
  await Promise.resolve()
  first.dispose()
  first.apply(empty())
  second.apply(empty())
  graph.notify({ ...silent, time: 21 })
  expect(tick).toHaveBeenCalledOnce()
  expect(nextTick).toHaveBeenCalledWith(expect.objectContaining({ time: 21 }))
  expect(graph.apply).toHaveBeenCalledOnce()
  expect(start).toHaveBeenCalledOnce()
  expect(graph.dispose).not.toHaveBeenCalled()
  second.dispose()
  second.dispose()
  await Promise.resolve()
  expect(graph.dispose).toHaveBeenCalledOnce()
})

it('音频模块重建时立刻释放旧图，旧图的清理和迟到时钟都不影响新图', async () => {
  const { start, player, graph, first } = setup()
  first.dispose()
  player.close()
  expect(graph.dispose).toHaveBeenCalledOnce()
  const tick = vi.fn()
  const next = player.attach(tick)
  await Promise.resolve()
  const current = start.mock.results[1].value
  graph.notify(silent)
  expect(tick).not.toHaveBeenCalled()
  current.notify(silent)
  expect(tick).toHaveBeenCalledOnce()
  expect(current.dispose).not.toHaveBeenCalled()
  next.dispose()
  await Promise.resolve()
  player.close()
  expect(current.dispose).toHaveBeenCalledOnce()
})

it.each([
  [{}, 12],
  [{ session: 3 }, 0],
  [{ current: 'next' }, 0],
  [{ handoff: 'other' }, 0],
  [{ deferred: true }, 0]
])('接管时仅同一首同一播放台可使用旧图的解码位置 %o', (change, time) => {
  const { player, start, tick } = setup()
  const state = { ...empty(), current: 'song', session: 2, handoff: 'deck', time: 0 }
  const next = player.attach(tick, player.close())
  const graph = start.mock.results[1].value
  next.apply({ ...state, ...change })
  next.apply(state)
  expect(graph.apply).toHaveBeenNthCalledWith(1, expect.objectContaining({ time }))
  expect(graph.apply).toHaveBeenNthCalledWith(2, state)
  expect(state.time).toBe(0)
  player.close()
})
