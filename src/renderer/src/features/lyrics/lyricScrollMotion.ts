import type { Band } from '../../../../core/lyricReading'
import { rowSpring, handoffSpring, rowDelay, wideRowCurve, wideRowDelay, duetRowCurve } from '../../../../core/motion'
import type { RegularAppearance } from '../../../../shared/regularAppearance'

const displacement = (curve: number[]) => 'linear(' + curve.map(value => 1 - value).join(',') + ')'
const scrollEase = {
  duet: displacement(duetRowCurve), wide: displacement(wideRowCurve),
  handoff: displacement(handoffSpring), regular: displacement(rowSpring)
}

type Move = { distance: number; slope?: number }
type Options = {
  list: HTMLDivElement; target: number; previous: number; visible: Band
  look: RegularAppearance; duet: boolean; handoff: boolean; answerDelay: number
  live: boolean; age: number; interval: number
}

// 横坐标控制点取 1/3 和 2/3，曲线参数即时间。限制初始斜率，确保向目标单调收敛。
export function glide(distance: number, speed: number, duration: number) {
  const slope = distance ? Math.max(0, Math.min(3, speed * duration / distance)) : 0
  return { slope, easing: `cubic-bezier(0.33333333, ${slope / 3}, 0.66666667, 1)` }
}

export function glideSpeed(distance: number, slope: number, duration: number, elapsed: number) {
  if (elapsed >= duration || elapsed < 0) return 0
  const t = elapsed / duration
  return distance * (1 - t) * (slope + (6 - 3 * slope) * t) / duration
}

export function lyricScrollMotion() {
  const running = new Map<Animation, Move>()
  function stop() {
    for (const animation of running.keys()) animation.cancel()
    running.clear()
  }

  function move({ list, target, previous, visible, look, duet, handoff, answerDelay, live, age, interval }: Options) {
    const scroll = list.scrollTop
    const delta = scroll - previous
    const rest = new Map<Element, { distance: number; speed: number }>()
    // 相邻行的起步延迟不同。必须分别接续，套用主唱行的进度会让已移开的上行瞬间倒退。
    for (const [animation, { distance, slope }] of running) {
      const effect = animation.effect as KeyframeEffect
      if (!effect.target) continue
      const timing = effect.getComputedTiming()
      if (timing.progress == null) continue
      rest.set(effect.target, {
        distance: distance * (1 - timing.progress),
        speed: slope === undefined ? 0 : glideSpeed(distance, slope, Number(timing.duration), Number(animation.currentTime))
      })
    }
    stop()

    // 下一句会在本次换行结束前进入时，整列同速推进。末句继承上一段速度再减速停靠。
    const normal = !duet && !handoff
    const short = normal && interval > 0 && interval < look.duration
    const dense = short || (normal && !!rest.get(list.children[target])?.speed)
    const duration = duet ? look.duetDuration : short ? Math.min(look.duration, interval * 1.6) : look.duration
    const easing = duet ? scrollEase.duet : look.smooth ? scrollEase.wide :
      handoff ? scrollEase.handoff : scrollEase.regular
    if (dense || rest.size) age = 0
    const start = live ? (age ? performance.now() - age : document.timeline.currentTime) : null
    // 只约束当前发声区域，避免窄窗口中的高亮字在入场时被裁掉。
    const lower = Math.min(0, scroll - visible.top + 2)
    const upper = Math.max(0, scroll + list.clientHeight - visible.bottom - 2)
    const top = Math.min(previous, scroll)
    const bottom = Math.max(previous, scroll) + list.clientHeight
    let first = Math.max(0, target - 3)
    let end = Math.min(list.children.length - 1, target + 3)
    while (first > 0 && (list.children[first] as HTMLElement).offsetTop > top) first--
    while (end < list.children.length - 1 && (list.children[end] as HTMLElement).offsetTop < bottom) end++
    first = Math.max(0, first - 1)
    // 距离和缓动相同的行复用两个端点，逐行只设置起步时间。
    const templates = new Map<string, KeyframeEffect>()
    for (let i = first; i <= end; i++) {
      const row = list.children[i]
      const inherited = rest.get(row)
      const travel = delta + (inherited?.distance ?? 0)
      const distance = Math.max(lower, Math.min(travel, upper))
      if (!distance) continue
      const rank = (i - target) * Math.sign(delta) + 1
      const delay = duet ? answerDelay : handoff || dense ? 0 :
        (look.smooth ? wideRowDelay(rank) / 15 : rowDelay(rank) / 48) * look.stagger
      if (age >= duration + delay) continue
      const curve = dense ? glide(distance, inherited?.speed ?? 0, duration) : undefined
      const key = distance + '/' + (curve?.slope ?? '')
      let template = templates.get(key)
      if (!template) {
        template = new KeyframeEffect(null, { translate: ['0 ' + distance + 'px', '0 0px'] },
          { duration, easing: curve?.easing ?? easing, composite: 'add', fill: 'backwards' })
        templates.set(key, template)
      }
      const effect = new KeyframeEffect(template)
      effect.target = row
      effect.updateTiming({ delay })
      const animation = new Animation(effect, document.timeline)
      if (start == null) animation.play()
      else animation.startTime = start
      running.set(animation, { distance, slope: curve?.slope })
      animation.onfinish = () => running.delete(animation)
    }
  }
  return { move, stop }
}
