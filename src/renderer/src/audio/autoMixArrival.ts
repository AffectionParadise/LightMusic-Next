import { autoMixCueSeconds } from '../../../core/transition'
import type { State, Prefs } from '../../../shared/model'
import { transitionCue, type MixCovers } from './transitionCue'

type Playback = Pick<State, 'prefs' | 'session' | 'playing' | 'autoAdvanceFrom' | 'stopping' | 'error' | 'deferred' | 'current'>
type Advance = { key: string; covers: MixCovers }

// 短衔接的提示属于后曲，前曲释放备用台时不能把它一并移除。
export function autoMixArrival(output: AudioNode) {
  let pending: { prefs: Prefs; covers?: MixCovers } | undefined
  let finish: (() => void) | undefined

  function clear() {
    pending = undefined
    finish?.()
    finish = undefined
  }

  function update(s: Playback, previous: number, changed: boolean, mixing: boolean, covered: boolean, advance?: Advance) {
    const p = s.prefs
    if (!mixing || p.transition !== 'automix' || !s.playing || s.stopping || s.error || s.deferred ||
        !(p.mixRing || p.mixCard)) return clear()
    if (changed) clear()
    // 预读失败仍有来源会话。长混音已有轮廓（包括按键隐藏的）时不补发。
    if (s.session !== previous && s.autoAdvanceFrom === previous && !covered)
      pending = { prefs: p, covers: advance?.key === s.current ? advance.covers : undefined }
    else if (pending) pending.prefs = p
  }

  function ready() {
    if (!pending) return
    const { prefs, covers } = pending
    pending = undefined
    const at = output.context.currentTime
    finish = transitionCue(output, () => output.context.currentTime - at, autoMixCueSeconds, prefs, covers)
  }

  return { update, ready, clear }
}
