import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { wordProgress } from '../../src/core/lyrics'
import { stageClock } from '../../src/folia/stageClock'

const packet = (session: number, time: number) => ({
  session, time, speed: 1, sent: Date.now(), paused: false, buffering: false
})
let frame: FrameRequestCallback | undefined
beforeEach(() => {
  vi.useFakeTimers()
  frame = undefined
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1 })
  vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('实播遵循预测上限，切换会话后旧帧和旧采样都不会绘制新歌词', () => {
  const draw = vi.fn()
  const clock = stageClock(draw)
  clock.configure(1, false)
  clock.receive(packet(1, 12))
  vi.advanceTimersByTime(40)
  clock.receive({ ...packet(1, 12.04), mediaTime: 10 })
  expect(draw).toHaveBeenLastCalledWith(1, 12.04, 10, true)
  const late = frame!
  vi.advanceTimersByTime(500)
  late(0)
  expect(draw.mock.lastCall![2]).toBeCloseTo(10.35)
  expect(draw.mock.lastCall![3]).toBe(false)
  draw.mockClear()
  clock.configure(2, false)
  late(0)
  clock.receive(packet(1, 99))
  expect(draw).not.toHaveBeenCalled()
  clock.receive(packet(2, 0))
  expect(draw).toHaveBeenLastCalledWith(2, 0, 0, false)
  clock.close()
})

it('换歌配置和首包之间不沿用旧预览的 8.965 秒，同曲补词也不能重置预览进度', () => {
  const draw = vi.fn()
  const clock = stageClock(draw)
  clock.configure(1, false)
  clock.receive({ ...packet(1, 8.965), previewDuration: 20 })
  const late = frame!
  draw.mockClear()
  clock.configure(2, false, false, 0)
  expect(draw).toHaveBeenCalledExactlyOnceWith(2, 0, 0, false)
  expect(frame).toBeUndefined()
  late(0)
  clock.receive(packet(1, 9))
  clock.configure(2, false, false, 15)
  expect(draw).toHaveBeenCalledOnce()
  clock.receive({ ...packet(2, 0), previewDuration: 20 })
  vi.advanceTimersByTime(80)
  clock.configure(2, false, false, 0)
  expect(draw.mock.lastCall![1]).toBeCloseTo(0.08)
  clock.configure(3, false, false, 35.5)
  expect(draw).toHaveBeenLastCalledWith(3, 35.5, 35.5, false)
  draw.mockClear()
  clock.configure(4, false, false, NaN)
  expect(draw).not.toHaveBeenCalled()
  clock.close()
})

it('重复预览采样不重置时钟，暂停冻结，恢复后回绕，关闭时清理定时器', () => {
  const draw = vi.fn()
  const clock = stageClock(draw)
  clock.configure(8, true)
  const preview = { ...packet(8, 0.75), previewDuration: 1 }
  clock.receive(preview)
  vi.advanceTimersByTime(125)
  clock.receive(preview)
  clock.receive({ ...preview, paused: true })
  expect(draw.mock.lastCall![1]).toBe(0.875)
  vi.advanceTimersByTime(250)
  clock.receive(preview)
  vi.advanceTimersByTime(125)
  expect(draw.mock.lastCall![1]).toBe(0)
  clock.close()
  clock.close()
  expect(vi.getTimerCount()).toBe(0)
  expect(clock.accepts(preview)).toBe(false)
})

it('停绘补送位置复用预览锚点，未提交的回拖或异会话采样不改变下一帧', () => {
  const draw = vi.fn()
  const clock = stageClock(draw)
  clock.configure(3, false)
  const preview = { ...packet(3, 0.8), previewDuration: 1 }
  clock.receive(preview)
  vi.advanceTimersByTime(350)
  expect(clock.signalTime(preview)).toBeCloseTo(0.15)
  expect(clock.signalTime({ ...preview, time: 0.4 })).toBe(0.4)
  expect(clock.signalTime(packet(3, -0.1))).toBe(-0.1)
  expect(clock.signalTime(packet(4, 10))).toBeUndefined()
  expect(clock.signalTime({ ...preview, paused: true })).toBeUndefined()
  expect(clock.signalTime({ ...preview, buffering: true })).toBeUndefined()
  expect(draw).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(50)
  frame!(400)
  expect(draw.mock.lastCall![1]).toBeCloseTo(0.2)
  clock.configure(3, true)
  expect(clock.signalTime(preview)).toBeUndefined()
  clock.close()
  expect(clock.signalTime(preview)).toBeUndefined()
})

it.each([1, 2])('软件绘制阻塞时，%s 倍速也只外推两个媒体采样，定位后立即更新', speed => {
  const draw = vi.fn()
  const clock = stageClock(draw)
  clock.configure(1, false, true)
  clock.receive({ ...packet(1, 3), speed })
  vi.advanceTimersByTime(40)
  const start = 3 + 0.04 * speed
  clock.receive({ ...packet(1, start), speed })
  const late = frame!
  vi.advanceTimersByTime(300)
  late(0)
  expect(draw.mock.lastCall![1]).toBeCloseTo(start + 0.08)
  expect(draw.mock.lastCall![3]).toBe(false)
  clock.receive({ ...packet(1, 1), paused: true })
  late(0)
  expect(draw).toHaveBeenLastCalledWith(1, 1, 1, false)
  clock.close()
})

it('町景暂停回跳时，两字的主词进度同为 75%，迟到的定位仍须切回前一字与对应副轨', () => {
  // 对应 TTML-complete 的两个位置。罗马音随原词切分，假名在第二秒就进入后一个音节。
  const pair = (first: string, last: string, split: number) => [
    { text: first, startTime: 1, endTime: split },
    { text: last, startTime: split, endTime: 5 }
  ]
  const main = pair('山', '川', 3)
  const roman = pair('yama', 'kawa', 3)
  const kana = pair('やま', 'かわ', 2)
  const paint = vi.fn()
  const clock = stageClock((_session, time) => {
    const index = main.findLastIndex(word => word.startTime <= time)
    const track = (words: typeof main) => words.map((_, i) => wordProgress(words, i, time))
    paint(main[index].text, wordProgress(main, index, time), track(roman), track(kana))
  })
  clock.configure(1, false, true)
  clock.receive({ ...packet(1, 4.5), paused: true })
  expect(paint).toHaveBeenLastCalledWith('川', 0.75, [1, 0.75], [1, 5 / 6])
  const back = { ...packet(1, 2.5), paused: true }
  vi.advanceTimersByTime(2383)
  expect(paint).toHaveBeenCalledOnce()
  clock.receive(back)
  expect(paint).toHaveBeenCalledTimes(2)
  expect(paint).toHaveBeenLastCalledWith('山', 0.75, [0.75, 0], [1, 1 / 6])
  expect(frame).toBeUndefined()
  clock.close()
})

it('绘制时重入关闭不会再次排帧', () => {
  const clock = stageClock(() => clock.close())
  clock.configure(2, false)
  clock.receive({ ...packet(2, 0), previewDuration: 2 })
  expect(frame).toBeUndefined()
})
