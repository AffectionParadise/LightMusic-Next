import { lyricFrame } from '../../../../core/motion'

// A normal decoder block can lead the output snapshot by up to 55 ms.
// Recover only a missed entrance. An overlap hands off *after* the second
// lead has already started, so its timestamp cannot date the handoff.
export function missedEntrance(position: number, cue: number, rate: number) {
  const elapsed = (position - cue) * 1000 / rate
  return Number.isFinite(elapsed) && elapsed > 55 ? elapsed : 0
}

// Each reader has its own output snapshot (audition, pause, seek and offset
// can differ). The decoder sample is shared, but never written back to audio.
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
