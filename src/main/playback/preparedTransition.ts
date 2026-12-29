import { active, type State } from '../../shared/model'
import type { QueueEdits } from '../../core/queueEdits'
import { repeatFadeOffset } from '../../core/repeatFade'

// 返回可接管的起点，0 表示从头接管，undefined 表示预备轨不再适用。
export function preparedPosition(
  s: State,
  order: Pick<QueueEdits['order'], 'peek'>,
  sharedOutput: () => boolean,
  event: 'advance' | 'ended',
  key: unknown,
  position: unknown
) {
  const current = active(s)
  if (!current || current.video || typeof key !== 'string' || s.nextKey !== key) return
  const { transition, preload, mode, crossfadeSeconds, speed } = s.prefs
  if (transition === 'normal' && (event === 'advance' || !preload || !s.next)) return
  // 跳转、手选或重排后不得继续使用过期的随机条目。
  if (order.peek(s.queue, s.current, mode, 1, true) !== key) return
  if (event === 'ended') return 0
  if (!(s.duration > 0) || (!sharedOutput() && !s.outputInfo)) return
  const smart =
    transition === 'automix' && s.autoMix?.key === key && s.autoMix.session === s.session
      ? s.autoMix.plan
      : undefined
  const overlap = ['automix', 'crossfade'].includes(transition) ? crossfadeSeconds * speed : 0
  const window =
    Math.max(overlap + repeatFadeOffset(s), smart ? s.duration - smart.exit - smart.seconds * 0.5 : 0) + 0.6
  if (!(s.duration - s.time <= window)) return
  return smart &&
    typeof position === 'number' &&
    Number.isFinite(position) &&
    position >= smart.entry &&
    position <= smart.entry + smart.seconds * smart.rate + 0.4
    ? position
    : 0
}
