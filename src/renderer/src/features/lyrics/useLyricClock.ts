import { createContext, useContext, useRef, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { media } from '../../audio/audio'
import { playbackTiming } from '../../audio/outputTiming'
import { useLocalReference } from './localReference'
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
const readers = new Set<(time: number, rate: number, latency: number) => void>()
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
    // 播放快照已扣除处理链延迟，逐帧采样也先换到相同时间基准。
    const timing = playbackTiming()
    const positionAtGraph = sample - (timing?.graph() ?? 0) * rate
    const latency = timing?.latency() ?? 0
    for (const read of readers) read(positionAtGraph, rate, latency)
  } else lastSample = -1
  if (readers.size) nextFrame = requestAnimationFrame(readFrame)
}

// 参数面板挂载首帧和退场时可能拿到较旧的页面快照。跟播时直接订阅同一首歌的播放时钟，
// 只在读取时分别叠加偏移。播放页卸载后，面板仍可使用自己的采样。
type PlayingClock = { session: number; subscribe: ReturnType<typeof readerClock>['subscribe']; read: () => number }
let primary: PlayingClock | undefined
const bindings = new Set<() => void>()
function watchPlayer(listener: () => void) {
  bindings.add(listener)
  return () => { bindings.delete(listener) }
}
function bindPlayer(source?: PlayingClock) {
  primary = source
  for (const notify of bindings) notify()
}

export function usePlaybackClock(time: number, playing: boolean, session: number, offset: number, studio: boolean,
  referenceId?: string) {
  const alignment = useLocalReference(referenceId, session)
  const clock = useMemo(readerClock, [session, playing])
  const snapshot = useRef(time)
  const pausedSession = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    // 恢复后重新建立输出延迟，第一批采样不能把已停住的行推回上一句。主动定位会另设下界。
    if (playing && !studio) {
      if (pausedSession.current === session && !media.seeking) clock.reset(time)
      clock.commit(time)
    }
    pausedSession.current = playing ? undefined : session
    snapshot.current = time
  }, [clock, time, playing, studio, session])
  const source = useSyncExternalStore(watchPlayer, () =>
    studio && playing && primary?.session === session ? primary : undefined)
  useLayoutEffect(() => {
    if (!playing || source) return
    const channel = { session, subscribe: clock.subscribe, read: clock.read }
    if (!studio) bindPlayer(channel)
    const player = media
    const sample = (position: number, rate: number, latency: number) => {
      const shift = alignment.current?.read(player.currentTime, rate) ?? 0
      clock.sample(snapshot.current, position, rate, latency - shift / rate)
    }
    const reset = (event: Event) => {
      lastSample = -1
      alignment.current?.reset()
      // seek 事件先于新的 IPC 快照到达。同步更新本地基准，避免 readerClock
      // 用旧句的 snapshot 保护首帧，回跳后焦点仍停在后方歌词。
      const floor = event.type === 'seeking' ? player.currentTime : 0
      if (event.type === 'seeking') snapshot.current = floor
      clock.reset(floor, event.type === 'seeking')
    }
    if (!readers.size) nextFrame = requestAnimationFrame(readFrame)
    readers.add(sample)
    player.addEventListener('seeking', reset)
    player.addEventListener('pause', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      if (primary === channel) bindPlayer()
      readers.delete(sample)
      if (!readers.size) {
        cancelAnimationFrame(nextFrame)
        lastSample = -1
      }
      player.removeEventListener('seeking', reset)
      player.removeEventListener('pause', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [playing, clock, session, studio, source, alignment])
  return useMemo(() => ({
    subscribe: source?.subscribe ?? clock.subscribe,
    read: () => (source ? source.read() : clock.read(time)) + offset
  }), [clock, time, offset, source])
}
