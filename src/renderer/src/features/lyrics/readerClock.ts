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
  let compensation = 0
  let seekFloor = 0
  let committed = 0
  function notify() {
    for (const listener of listeners) listener()
  }
  function read(snapshot = committed) {
    const position = lyricFrame(snapshot, frame, snapshot, speed)
    // 拖动落点是新音轨片段的下界。输出缓冲填满之前不能退回上一字。
    return Math.max(seekFloor, position - compensation)
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    read,
    // 快照更新可能在两个音频块之间。此时也要通知仍在显示的预览，不能等下一帧解码。
    commit(snapshot: number) {
      const before = read()
      committed = snapshot
      if (before !== read()) notify()
    },
    sample(snapshot: number, position: number, rate: number, latency = 0) {
      const next = lyricFrame(snapshot, position, frame, rate)
      if (frame === next && speed === rate) return
      if (next < seekFloor - 0.5 || next >= seekFloor + latency * rate) seekFloor = 0
      compensation = latency * rate
      frame = next
      speed = rate
      notify()
    },
    reset(floor = 0) {
      if (!frame && !compensation && seekFloor === floor) return
      seekFloor = floor
      compensation = 0
      frame = 0
      notify()
    }
  }
}
