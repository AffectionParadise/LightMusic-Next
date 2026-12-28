import { createContext, useContext, useRef, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { media } from '../../audio/audio'
import { readerClock } from './readerClock'

// 每帧只取一次媒体采样，供主唱、伴唱和提示共用。
export const LyricClock = createContext<ReturnType<typeof usePlaybackClock>>({
  read: () => 0,
  subscribe: () => () => {}
})

export function useWordTime() {
  const clock = useContext(LyricClock)
  return useSyncExternalStore(clock.subscribe, clock.read)
}

// 播放器与当前歌曲预览共用解码采样和 React 批次。暂停预览与示例时钟不订阅。
const readers = new Set<(time: number, rate: number) => void>()
let nextFrame = 0
let lastSample = -1
let sampleAt = 0
function readFrame(at: number) {
  const rate = media.playbackRate
  if (!media.paused && !media.seeking && !document.hidden && media.readyState >= 3) {
    const position = media.currentTime
    // 多帧可能收到相同音频块。仅短暂补间，解码器停滞时不能按计时器继续。
    if (position !== lastSample) {
      lastSample = position
      sampleAt = at
    }
    const sample = position + Math.min(0.014, (at - sampleAt) / 1000) * rate
    for (const read of readers) read(sample, rate)
  } else lastSample = -1
  if (readers.size) nextFrame = requestAnimationFrame(readFrame)
}

export function usePlaybackClock(time: number, playing: boolean, session: number, offset: number) {
  const clock = useMemo(readerClock, [session, playing])
  const snapshot = useRef(time)
  useLayoutEffect(() => {
    snapshot.current = time
  }, [time])
  useLayoutEffect(() => {
    if (!playing) return
    const player = media
    const sample = (position: number, rate: number) => {
      clock.sample(snapshot.current, position, rate)
    }
    const reset = () => {
      lastSample = -1
      clock.reset()
    }
    if (!readers.size) nextFrame = requestAnimationFrame(readFrame)
    readers.add(sample)
    player.addEventListener('seeking', reset)
    player.addEventListener('pause', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      readers.delete(sample)
      if (!readers.size) {
        cancelAnimationFrame(nextFrame)
        lastSample = -1
      }
      player.removeEventListener('seeking', reset)
      player.removeEventListener('pause', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [playing, clock])
  return useMemo(() => ({
    subscribe: clock.subscribe,
    read: () => clock.read(time) + offset
  }), [clock, time, offset])
}
