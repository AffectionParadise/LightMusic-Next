import type { Track } from '../../../../shared/model'
import type { Entry } from '../../../../shared/queue'

// 行时间和合并后的偏移均以秒计。标签、无障碍提示和实际跳转使用同一位置。
export function lyricSeekTime(time: number, offset: number) {
  return Math.max(0, time - offset)
}

/** 统一歌词阅读速度的优先级，预览、练习、视频和普通音频共享同一规则。 */
export function lyricPlaybackRate(input: {
  preview: boolean
  speed: number
  videoSpeed: number
  notesSpeed: number | undefined
  queue: Entry[]
  current: string
  tracks: Record<string, Track>
}) {
  if (input.preview) return input.speed
  if (input.notesSpeed) return input.notesSpeed
  if (input.speed === input.videoSpeed) return input.speed
  const id = input.queue.find(entry => entry.key === input.current)?.id
  return id && input.tracks[id]?.video ? input.videoSpeed : input.speed
}

/** 生成阅读器状态类名，避免 JSX 在多个状态之间重复拼接。 */
export function lyricReaderClassName(input: {
  reduced: boolean
  reading: boolean
  synced: boolean
  playing: boolean
}) {
  return 'lyric-scroll' +
    (input.reduced ? ' low-motion' : '') +
    (input.reading ? ' reading' : '') +
    (input.synced ? '' : ' untimed') +
    (input.playing ? ' playing' : '')
}
