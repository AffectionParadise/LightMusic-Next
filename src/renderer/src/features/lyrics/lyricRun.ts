import { rowDuration } from '../../../../core/motion'
import type { Line } from '../../../../core/lyrics'
import type { Band } from '../../../../core/lyricReading'

export type LyricRun = { gap: number; following: number; before?: number; after?: number } | 'intro' | 'approach'
export type Passage = { duration: number; speed: number; pitch: number; reserve: number }

// 只在两拍都短于当前换行动效时共享位移。长停顿必须保留真实的阅读停留。
export function blendBeats(run: LyricRun, limit: number) {
  if (typeof run === 'string' || !run.following || Math.max(run.gap, run.following) >= limit) return 0
  return Math.max(0, Math.min(1, (180 - Math.min(run.gap, run.following)) / 60))
}

// 同刻多行交接时，跨过两三行所需的行程可能远大于一拍。仅用下沿的剩余空间延长交接，
// 只多借不到一拍，下一拍从未完成的位置和速度继续，不改变歌词的起止时间。
export function passageDuration(passage: Passage, distance: number, limit: number) {
  const { duration, pitch, reserve } = passage
  // 上一拍的余量和下一拍的预读可让单步接近两行。提前减速会让下一拍突然追赶。
  const excess = Math.max(0, distance / pitch - 2)
  const extra = Math.min(0.8, excess, reserve / pitch * 0.5)
  return Math.min(limit, duration * (1 + extra))
}

// 至少三句连续进入才预读。原生样本的主体位移约 400 毫秒，额外留出半段行程的时间，
// 遇到用户指定的更短动效、重叠声部、换边或间奏即断开。
export function lyricRun(lines: Line[], index: number, duration: number, rate: number): LyricRun | undefined {
  const limit = Math.min(duration, 600)
  function gapAt(i: number, ceiling = limit, intoWait = false) {
    const a = lines[i], b = lines[i + 1]
    if (!a || !b || a.kind || (b.kind && !intoWait) || a.backing?.length || b.backing?.length ||
        a.side || b.side || a.singer || b.singer || a.agent !== b.agent) return 0
    const end = a.endTime ?? a.words.at(-1)?.endTime ?? a.time
    if (end - b.time > 0.001) return 0
    // 以源毫秒为边界，避免浮点尾差将恰好等于换行时长的间隔划成短句。
    const gap = Math.round((b.time - a.time) * 1000) / rate
    return gap > 0 && gap < ceiling ? gap : 0
  }
  // 只跨过两侧紧邻短句的单个长拍。前后句都用同一个判定，避免只接上中间一拍。
  function step(i: number) {
    // 末句之后紧接间奏提示时，借最后一拍减速到提示位置。提示本身不参与匀速滚动。
    if (lines[i + 1]?.kind === 'instrumental' && gapAt(i - 1) && gapAt(i - 2))
      return gapAt(i, limit, true)
    return gapAt(i) || (gapAt(i - 1) && gapAt(i + 1) && gapAt(i, Math.min(rowDuration, duration * 1.6)))
  }
  const following = step(index + 1)
  const gap = step(index)
  if (gap && (following || step(index - 1))) {
    // 仅在短拍挤在一起时读相邻节奏，避免一次急促的换行把整列推到峰值速度。
    if (following && Math.min(gap, following) < 120) {
      const before = step(index - 1)
      const after = step(index + 2)
      return { gap, following, before, after }
    }
    return { gap, following }
  }
  // 退出短句后只为下一行保留必要空间，避免低锚点在恢复常规定位的瞬间裁掉下一句。
  if (!gap && step(index - 1) && step(index - 2) && gapAt(index, Infinity)) return 'intro'
  // 下一拍刚超出密集阈值但仍短于换行动画时，只保留必要的可见空间。
  if (gap && gapAt(index + 1, duration)) return 'intro'
  if (following && step(index + 2)) {
    if (lines[index]?.kind === 'instrumental') return 'intro'
    if (gapAt(index, Infinity)) return 'approach'
  }
}

// 以相邻行中心距离计算步长，长的一拍多走一段。两行放不下时仍由原来的声部定位保护高亮字。
export function runWaypoint(
  run: LyricRun, pitch: number, height: number, preferred: number, here: Band, next: Band,
  landing = preferred + pitch, limit = Infinity, pair?: { origin: number; end: number }
) {
  const remaining = height - (next.bottom - here.top)
  if (pitch <= 0 || next.bottom <= here.bottom || remaining <= 0) return
  const guard = Math.min(remaining / 2, height * 0.075, pitch * 0.26)
  const lower = next.bottom - height + guard
  const upper = here.top - Math.min(guard, 2)
  // 等待演唱时只给即将进入的首句留位置，不让间奏提示自行匀速滑动。
  if (typeof run === 'string') {
    // 普通句提前分担第一拍的部分行程，保留当前句的阅读空间。
    const lead = run === 'approach' ? pitch * 0.35 : 0
    return { goal: Math.min(upper, Math.max(preferred + lead, lower)), nextBottom: next.bottom }
  }
  // 夹在两句之间的较长一拍可能超过动画上限。停留时间不能分到位移和速度里，
  // 否则前一拍会先慢下来，随后一拍却要在更短的时间内走完长距离。
  const gap = Math.min(run.gap, limit)
  const following = Math.min(run.following, limit)
  const { before = 0, after = 0 } = run
  // 前后各看两拍。若连续两拍短于 240 毫秒，提前分担位移，越过密集点后对称收回。
  const advance = after ? Math.max(0, 1 - (following + after) / 240) : 0
  const release = before ? Math.max(0, 1 - (before + gap) / 240) : 0
  const weight = following ? gap / (gap + following) : 0.4
  const bias = 0.65 * (advance - release)
  const offset = pitch * Math.min(1.1, Math.max(0.15, Math.min(0.82, weight + 0.1) + bias))
  // 下一句恢复常规锚点时，长行的上沿留白会把停靠位置推高。留出平滑减速的距离，不能越过终点。
  const stop = following ? upper : Math.min(upper, landing - pitch * 0.33)
  const blend = pair && pair.end > pair.origin ? blendBeats(run, limit) : 0
  const average = pair && blend ? (pair.end - pair.origin) / (gap + following) : 0
  const base = preferred + offset
  const aim = pair ? base + (pair.origin + average * gap - base) * blend : base
  const goal = Math.min(upper, Math.max(Math.min(stop, aim), Math.min(lower, landing)))
  // 跨越一次时钟采样以便承接速度。若剩余空间很小，应先把下一句带进视口。
  const reserve = Math.max(0, goal + height - next.bottom - 3)
  const duration = gap + Math.min(gap * 0.16, 36, gap * reserve / pitch * 0.65)
  const interval = Math.max((gap + following) / 2, Math.min(120, (gap + following + Math.max(before, after)) / 3))
  const exit = Math.max(0, Math.min(0.7 * pitch, 2 * (landing - goal)))
  const speed = following ? pitch / interval * (1 - blend) + average * blend : exit / gap
  return { goal, nextBottom: next.bottom, passage: { duration, speed, pitch, reserve } }
}
