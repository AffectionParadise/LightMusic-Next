import { lyricFrame } from '../../../../core/motion'

// 正常解码块可领先输出快照 55 毫秒，仅补偿错过的入场。声部重叠时交接晚于第二主唱开始，
// 不能用其时间戳确定交接点。
export function missedEntrance(position: number, cue: number, rate: number) {
  const elapsed = (position - cue) * 1000 / rate
  return Number.isFinite(elapsed) && elapsed > 55 ? elapsed : 0
}

// 各阅读器独立维护输出快照，试听、暂停、跳转和偏移可不同。解码采样共享，但不回写音频。
export function readerClock() {
  const listeners = new Set<() => void>()
  let frame = 0
  let speed = 1
  function notify() {
    for (const listener of listeners) listener()
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    read(snapshot: number) {
      return lyricFrame(snapshot, frame, snapshot, speed)
    },
    sample(snapshot: number, position: number, rate: number) {
      const next = lyricFrame(snapshot, position, frame, rate)
      if (frame === next && speed === rate) return
      frame = next
      speed = rate
      notify()
    },
    reset() {
      if (!frame) return
      frame = 0
      notify()
    }
  }
}
