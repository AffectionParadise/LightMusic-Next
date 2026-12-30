import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stageSelections } from '../../src/folia/stageSelections'

describe('Folia stage selection bursts', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const frame = (mode: string, seed = 'song') => ({ mode, seed, animateStyleSwitch: true })

  it('同一歌曲重开时立即替换会话并撤销旧的节拍配置', () => {
    const receive = vi.fn()
    const queue = stageSelections(receive)
    queue.select({ ...frame('a'), session: 1 })
    queue.select({ ...frame('b'), session: 1, analysis: { beatTimes: [1] } })
    queue.select({ ...frame('c'), session: 2 })
    expect(receive).toHaveBeenLastCalledWith({ ...frame('c'), session: 2 })
    vi.runAllTimers()
    expect(receive).toHaveBeenCalledTimes(2)
  })

  it('同一首歌重开也不能继承前一会话尚未挂载的时间轴与字幕', () => {
    const receive = vi.fn()
    const queue = stageSelections(receive)
    queue.select({ ...frame('a'), session: 4 })
    queue.select({ ...frame('b'), session: 4, lines: ['旧行'], captions: ['旧字幕'] })
    queue.select({ ...frame('c'), session: 5 })
    vi.runAllTimers()
    expect(receive).toHaveBeenCalledTimes(2)
    expect(receive).toHaveBeenLastCalledWith({ ...frame('c'), session: 5 })
  })

  it('coalesces only intermediate styles and retains the last timeline, including explicit clears', () => {
    const receive = vi.fn()
    const queue = stageSelections(receive)
    queue.select(frame('a'))
    queue.select({ ...frame('b'), lines: ['old'] })
    queue.select({ ...frame('c'), lines: [] })
    vi.advanceTimersByTime(48)
    queue.select(frame('d'))
    expect(receive).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(28)
    expect(receive).toHaveBeenLastCalledWith({ ...frame('d'), lines: [] })
    expect(receive).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(250)
    queue.select(frame('e'))
    expect(receive).toHaveBeenLastCalledWith(frame('e'))
  })

  it('keeps an immediate reversal on the mounted style and never replays a retired timer', () => {
    const receive = vi.fn()
    const queue = stageSelections(receive)
    queue.select(frame('a'))
    queue.select({ ...frame('b'), lines: ['new'] })
    queue.select(frame('a'))
    expect(receive).toHaveBeenLastCalledWith({ ...frame('a'), lines: ['new'] })
    queue.select(frame('b'))
    queue.cancel()
    vi.runAllTimers()
    expect(receive).toHaveBeenCalledTimes(2)
  })

  it('bypasses the wait for song changes, direct previews and reduced motion', () => {
    const receive = vi.fn()
    const queue = stageSelections(receive)
    queue.select(frame('a'))
    queue.select({ ...frame('b'), lines: ['old'] })
    queue.select(frame('c', 'next'))
    expect(receive).toHaveBeenLastCalledWith(frame('c', 'next'))
    queue.select({ ...frame('d', 'next'), animateStyleSwitch: false })
    queue.select({ mode: 'e', seed: 'next' })
    expect(receive).toHaveBeenCalledTimes(4)
    vi.runAllTimers()
    expect(receive).toHaveBeenCalledTimes(4)
  })
})
