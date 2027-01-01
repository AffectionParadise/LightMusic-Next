import type { Prefs, Track } from '../../../../shared/model'
import { lyricTracks } from '../../../../core/lyricReading'
import type { Line } from '../../../../core/lyrics'
import type { Entry } from '../../../../shared/queue'

export function lyricCopyText(line: Line, p: Pick<Prefs, 'lyricCopyMode' | 'translation' | 'romaji' |
  'lyricHideOriginal' | 'lyricReadingFirst'>) {
  if (p.lyricCopyMode === 'original') return line.text
  const parts = p.lyricCopyMode === 'visible'
    ? lyricTracks(line, p).map(track => line[track])
    : [line.text, line.roman, p.translation ? line.sub : undefined]
  return parts.filter(part => part?.trim()).join('\n')
}

// 双击前浏览器已经发过两次单击，单击模式只接收第一次。键盘和辅助技术仍可直接激活。
export function lyricPointerSeek(mode: Prefs['lyricMouseSeek'], detail: number, touch: boolean, double: boolean) {
  if (double) return !touch && mode === 'double'
  return detail === 0 || touch || (mode === 'single' && detail === 1)
}

// 只有普通歌词的真实时间轴直接消费主播放时钟。示例和动效保留独立时钟，跟随模式只同步启停。
export function previewPlayback(input: {
  mode: Prefs['lyricPreviewStart']
  enabled: boolean
  audition: boolean
  playing: boolean
  ready: boolean
  live: boolean
}) {
  const { mode, enabled, audition, playing, ready, live } = input
  const followPlayer = live && enabled && (playing || !audition)
  const running = ready && enabled && (playing || audition || (!followPlayer && mode !== 'follow'))
  return { running, followPlayer }
}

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
