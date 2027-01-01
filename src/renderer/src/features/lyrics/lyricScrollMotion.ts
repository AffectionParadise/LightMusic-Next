import { passageDuration, type Passage } from './lyricRun'
import type { Band } from '../../../../core/lyricReading'
import { rowSpring, handoffSpring, rowDelay, wideRowCurve, wideRowDelay, duetRowCurve } from '../../../../core/motion'
import type { RegularAppearance } from '../../../../shared/regularAppearance'

const displacement = (curve: number[]) => 'linear(' + curve.map(value => 1 - value).join(',') + ')'
const scrollEase = {
  duet: displacement(duetRowCurve), wide: displacement(wideRowCurve),
  handoff: displacement(handoffSpring), regular: displacement(rowSpring)
}

type Move = { distance: number; slope?: number; tail?: number }
type Options = {
  list: HTMLDivElement; target: number; previous: number; visible: Band & { passage?: Passage }
  look: RegularAppearance; duet: boolean; handoff: boolean; answerDelay: number
  live: boolean; age: number; interval: number; targetScroll?: number
}

// 横坐标控制点取 1/3 和 2/3，曲线参数即时间。两端斜率之和不超过 3，确保控制点有序。
export function glide(distance: number, speed: number, duration: number, exit = 0) {
  const slope = distance ? Math.max(0, Math.min(3, speed * duration / distance)) : 0
  const tail = distance ? Math.max(0, Math.min(3 - slope, exit * duration / distance)) : 0
  return { slope, tail, easing: `cubic-bezier(0.33333333, ${slope / 3}, 0.66666667, ${1 - tail / 3})` }
}

export function glideSpeed(distance: number, slope: number, duration: number, elapsed: number, tail = 0) {
  if (elapsed >= duration || elapsed < 0) return 0
  const t = elapsed / duration
  const v = slope * (1 - t) ** 2 + 2 * (3 - slope - tail) * (1 - t) * t + tail * t ** 2
  return distance * v / duration
}

export function lyricScrollMotion() {
  const running = new Map<Animation, Move>()
  const compensated = new Map<HTMLElement, string>()
  let exit: { row: number; at: number; speed: number; pausedAt?: number } | undefined
  // 暂停回执可能刚好越过下一句。只接续即将到达的相邻行，定位和切歌会清空记录。
  function arriving(row: number) {
    return exit?.row === row && (exit.pausedAt === undefined || Number(document.timeline.currentTime) - exit.pausedAt < 80)
  }
  function pause(paused: boolean) {
    if (exit) {
      const now = Number(document.timeline.currentTime)
      if (paused) exit.pausedAt ??= now
      else if (exit.pausedAt !== undefined) {
        exit.at += now - exit.pausedAt
        exit.pausedAt = undefined
      }
    }
    for (const animation of running.keys()) {
      if (paused && animation.playState === 'running') animation.pause()
      if (!paused && animation.playState === 'paused') animation.play()
    }
  }
  function stop() {
    exit = undefined
    for (const animation of running.keys()) {
      animation.onfinish = null
      animation.cancel()
    }
    running.clear()
    for (const [row, translate] of compensated) {
      if (row.style.translate === translate) row.style.removeProperty('translate')
    }
    compensated.clear()
  }

  // 播放换行会先提交终点，再用逐行位移抵消。中途定位时把原主唱的剩余位移
  // 还原为真实滚动位置，避免取消补偿的瞬间先闪到旧终点。
  function interrupt(list: HTMLDivElement, anchor: number) {
    const row = list.children[anchor]
    for (const [animation, { distance }] of running) {
      const effect = animation.effect as KeyframeEffect
      if (effect.target !== row) continue
      const progress = effect.getComputedTiming().progress
      if (progress != null) list.scrollTop -= distance * (1 - progress)
      break
    }
    stop()
  }

  // ResizeObserver 和逐字前缘会在同一帧内重复触发布局测量。只要还有滚动弹簧，
  // 让当前过渡先完成，避免重排把 scrollTop 改写两次而出现直接跳行。
  function busy() {
    for (const animation of running.keys()) {
      if (animation.playState === 'running' || animation.playState === 'paused') return true
    }
    return false
  }

  function move({ list, target, previous, visible, look, duet, handoff, answerDelay, live, age, interval,
    targetScroll }: Options) {
    const scroll = targetScroll ?? list.scrollTop
    const delta = scroll - previous
    const rest = new Map<Element, { distance: number; speed: number }>()
    // 相邻行的起步延迟不同。必须分别接续，套用主唱行的进度会让已移开的上行瞬间倒退。
    for (const [animation, { distance, slope, tail }] of running) {
      const effect = animation.effect as KeyframeEffect
      if (!effect.target) continue
      const timing = effect.getComputedTiming()
      if (timing.progress == null) continue
      rest.set(effect.target, {
        distance: distance * (1 - timing.progress),
        speed: slope === undefined ? 0 :
          glideSpeed(distance, slope, Number(timing.duration), Number(animation.currentTime), tail)
      })
    }
    // 极矮阅读区不够保留移动余量时，允许最后一帧的速度短暂跨过动画结束点。
    const now = Number(document.timeline.currentTime)
    const late = exit?.row === target && now >= exit.at && now - exit.at < 40 ? exit.speed : 0
    stop()

    // 下一句会在本次换行结束前进入时，整列同速推进。末句继承上一段速度再减速停靠。
    const normal = !duet && !handoff
    const short = normal && interval > 0 && interval < look.duration
    const carry = rest.get(list.children[target])
    const incoming = carry?.speed ?? late
    const dense = short || (normal && !!incoming)
    const passage = short ? visible.passage : undefined
    let duration = duet ? look.duetDuration : look.duration
    if (passage) {
      duration = passageDuration(passage, delta + (carry?.distance ?? 0), duration)
      exit = { row: target + 1, at: now + duration, speed: passage.speed }
    } else if (short) duration = Math.min(duration, interval * 1.6)
    else if (normal && incoming) {
      // 以当前速度匀减速停靠，避免短句结束后拖着很小的余量缓慢爬行。
      const brake = 2 * (delta + (carry?.distance ?? 0)) / incoming
      if (brake > 0) duration = Math.min(duration, brake)
    }
    const easing = duet ? scrollEase.duet : look.smooth ? scrollEase.wide :
      handoff ? scrollEase.handoff : scrollEase.regular
    if (dense || rest.size) age = 0
    const start = live || dense ? (age ? performance.now() - age : document.timeline.currentTime) : null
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
      const element = row as HTMLElement
      const startTranslate = !element.style.translate
      // 已有动画的行可能在同一帧收到第二次目标。保留它的完整剩余位移，
      // 不能再次套用可见区上限，否则 scrollTop 已前进而行体只补了一半，
      // 重排会呈现为“直接跳行”。新进入的行仍按上下沿限幅，避免预读撑出视口。
      const travelDistance = inherited ? travel : distance
      if (startTranslate) {
        // 在写入 scrollTop 前抵消行位移。动画末帧也须抵消该行内样式，直至完成回调清理。
        element.style.translate = '0 ' + travelDistance + 'px'
        compensated.set(element, element.style.translate)
      }
      const curve = dense ? glide(travelDistance, inherited?.speed ?? late, duration, passage?.speed) : undefined
      const key = travelDistance + '/' + (curve?.slope ?? '') + '/' + (startTranslate ? 'pre' : 'raw')
      let template = templates.get(key)
      if (!template) {
        template = new KeyframeEffect(null, {
          translate: startTranslate ? ['0 0px', '0 ' + -travelDistance + 'px'] : ['0 ' + travelDistance + 'px', '0 0px']
        },
          { duration, easing: curve?.easing ?? easing, composite: 'add', fill: startTranslate ? 'both' : 'backwards' })
        templates.set(key, template)
      }
      const effect = new KeyframeEffect(template)
      effect.target = row
      effect.updateTiming({ delay })
      const animation = new Animation(effect, document.timeline)
      if (start == null) {
        animation.play()
        // 先应用 backwards 填充帧，再让时间线推进。这样 scrollTop 在布局提交
        // 后不会先露出一帧裸位移，密集换行也能从上一句连续滑入。
        animation.currentTime = 0
      } else {
        const startAt = Number(start)
        animation.startTime = startAt
        // live 动画使用媒体时钟回溯后的 startTime。立即写入当前时间，
        // 让 backwards 填充帧在本次布局提交中生效，避免下一帧才出现反向补偿。
        animation.currentTime = Math.max(0, Number(document.timeline.currentTime) - startAt)
      }
      running.set(animation, { distance: travelDistance, slope: curve?.slope, tail: curve?.tail })
      animation.onfinish = () => {
        // 拖动和重排可能已替换同一行的动画，旧回调不能清除新的补偿。
        if (animation.playState !== 'finished' || !running.delete(animation)) return
        animation.onfinish = null
        if (compensated.get(element) === element.style.translate) element.style.removeProperty('translate')
        compensated.delete(element)
        animation.cancel()
      }
    }
  }
  return { move, stop, interrupt, arriving, pause, busy }
}
