import { expect, it, vi } from 'vitest'
import { windowAudio } from '../../src/renderer/src/audio/windowAudio'
import { silent } from '../../src/renderer/src/lib/windowState'
import { empty, type Clock } from '../../src/shared/model'

function setup() {
  const start = vi.fn((notify: (clock: Clock) => void) => ({
    notify, apply: vi.fn(), dispose: vi.fn(), canReplace: vi.fn(() => false)
  }))
  const player = windowAudio(start)
  const tick = vi.fn()
  const first = player.attach(tick)
  first.apply(empty())
  const graph = start.mock.results[0].value
  graph.apply.mockClear()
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

it('合并连续引擎更新，在安全边界只启动最新版，旧图的迟到时钟失效', () => {
  const { start, player, graph, first, tick } = setup()
  const obsolete = vi.fn((notify: (clock: Clock) => void) => start(notify))
  const latest = vi.fn((notify: (clock: Clock) => void) => start(notify))
  player.replace(obsolete)
  player.replace(latest)
  first.apply(empty())
  graph.notify(silent)
  expect(tick).toHaveBeenCalledOnce()
  expect(graph.dispose).not.toHaveBeenCalled()
  expect(latest).not.toHaveBeenCalled()
  graph.canReplace.mockReturnValue(true)
  graph.dispose.mockImplementation(() => graph.notify(silent))
  const state = empty()
  first.apply(state)
  first.apply(state)
  expect(obsolete).not.toHaveBeenCalled()
  expect(latest).toHaveBeenCalledOnce()
  expect(graph.dispose).toHaveBeenCalledOnce()
  expect(graph.apply).toHaveBeenCalledOnce()
  graph.notify(silent)
  expect(tick).toHaveBeenCalledOnce()
  const current = latest.mock.results[0].value
  expect(current.apply).toHaveBeenCalledTimes(2)
  current.notify(silent)
  expect(tick).toHaveBeenCalledTimes(2)
})

it('热更新后组件重挂保留旧图，真正卸载后首次挂载使用最新工厂', async () => {
  const { player, start, graph, first, tick } = setup()
  const latest = vi.fn((notify: (clock: Clock) => void) => start(notify))
  first.dispose()
  player.replace(latest)
  const second = player.attach(tick)
  await Promise.resolve()
  second.apply(empty())
  expect(latest).not.toHaveBeenCalled()
  second.dispose()
  await Promise.resolve()
  expect(graph.dispose).toHaveBeenCalledOnce()
  player.attach(tick).apply(empty())
  expect(latest).toHaveBeenCalledOnce()
})

it('收到有效播放快照才创建音频图，卸载和过期快照不占用设备', async () => {
  const start = vi.fn(() => ({ apply: vi.fn(), dispose: vi.fn(), canReplace: vi.fn(() => false) }))
  const player = windowAudio(start)
  const first = player.attach(vi.fn())
  first.dispose()
  await Promise.resolve()
  first.apply(empty())
  expect(start).not.toHaveBeenCalled()
  const next = player.attach(vi.fn())
  const state = empty()
  state.prefs.output = 'exclusive'
  next.apply(state)
  expect(start).toHaveBeenCalledExactlyOnceWith(expect.any(Function), state)
  expect(start.mock.results[0].value.apply).toHaveBeenCalledExactlyOnceWith(state)
})
