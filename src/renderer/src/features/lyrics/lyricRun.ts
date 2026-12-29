import { rowDuration } from '../../../../core/motion'
import type { Line } from '../../../../core/lyrics'
import type { Band } from '../../../../core/lyricReading'

export type LyricRun = { gap: number; following: number } | 'intro'
export type Passage = { duration: number; speed: number }

// 至少三句连续进入才预读。原生样本的主体位移约 400 毫秒，额外留出半段行程的时间，
// 遇到用户指定的更短动效、重叠声部、换边或间奏即断开。
export function lyricRun(lines: Line[], index: number, duration: number, rate: number): LyricRun | undefined {
  const limit = Math.min(duration, 600)
  function gapAt(i: number, ceiling = limit) {
    const a = lines[i], b = lines[i + 1]
    if (!a || !b || a.kind || b.kind || a.backing?.length || b.backing?.length ||
        a.side || b.side || a.singer || b.singer || a.agent !== b.agent) return 0
    const end = a.endTime ?? a.words.at(-1)?.endTime ?? a.time
    if (end - b.time > 0.001) return 0
    // 以源毫秒为边界，避免浮点尾差将恰好等于换行时长的间隔划成短句。
    const gap = Math.round((b.time - a.time) * 1000) / rate
    return gap > 0 && gap < ceiling ? gap : 0
  }
  if (lines[index]?.kind === 'instrumental' && gapAt(index + 1) && gapAt(index + 2)) return 'intro'
  const before = gapAt(index - 1)
  const following = gapAt(index + 1)
  if (!before && !following) return
  // 两个短间隔之间允许夹一拍稍长的歌词。只预留下一行的位置，动画依然受设置的时长限制。
  const gap = before && following ? gapAt(index, Math.min(rowDuration, duration * 1.6)) : gapAt(index)
  if (gap) return { gap, following }
}

// 以相邻行中心距离计算步长，长的一拍多走一段。两行放不下时仍由原来的声部定位保护高亮字。
export function runWaypoint(
  run: LyricRun, pitch: number, height: number, preferred: number, here: Band, next: Band
) {
  const remaining = height - (next.bottom - here.top)
  if (pitch <= 0 || next.bottom <= here.bottom || remaining <= 0) return
  const guard = Math.min(remaining / 2, height * 0.075, pitch * 0.26)
  const lower = next.bottom - height + guard
  const upper = here.top - Math.min(guard, 2)
  // 等待演唱时只给即将进入的首句留位置，不让间奏提示自行匀速滑动。
  if (run === 'intro') return { goal: Math.min(upper, Math.max(preferred, lower)), nextBottom: next.bottom }
  const { gap, following } = run
  const weight = following ? gap / (gap + following) : 0.4
  const offset = pitch * Math.max(0.2, Math.min(0.82, weight + 0.1))
  const goal = Math.min(upper, Math.max(preferred + offset, lower))
  // 跨越一次时钟采样以便承接速度。若剩余空间很小，应先把下一句带进视口。
  const reserve = Math.max(0, goal + height - next.bottom - 3)
  const duration = gap + Math.min(gap * 0.16, 36, gap * reserve / pitch * 0.65)
  const speed = following ? 2 * pitch / (gap + following) : 0.7 * pitch / gap
  return { goal, nextBottom: next.bottom, passage: { duration, speed } }
}
