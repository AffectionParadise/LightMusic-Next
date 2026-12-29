import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import { motionPlan } from '../../../shared/graphics'
import type { Prefs } from '../../../shared/model'

const system = matchMedia('(prefers-reduced-motion: reduce)')
const noLink = matchMedia('(forced-colors: active), (prefers-reduced-motion: reduce)')
function watchLink(onChange: () => void) {
  noLink.addEventListener('change', onChange)
  return () => noLink.removeEventListener('change', onChange)
}
export function useLinkLimit() {
  return useSyncExternalStore(watchLink, () => noLink.matches)
}
function subscribe(onChange: () => void) {
  system.addEventListener('change', onChange)
  return () => system.removeEventListener('change', onChange)
}
export function useMotion(p: Prefs) {
  const requested = useSyncExternalStore(subscribe, () => system.matches)
  return motionPlan(p, requested)
}

// 路由可能复用同一节点，保留焦点、滚动测量和虚拟行。外层已处理首次入场。
export function usePaneMotion(
  ref: RefObject<HTMLElement | null>,
  view: string | number,
  disabled: boolean
) {
  const previous = useRef(view)
  const interrupted = useRef(0)
  useLayoutEffect(() => {
    const changed = previous.current !== view
    previous.current = view
    const elapsed = interrupted.current
    interrupted.current = 0
    const pane = ref.current
    if (!changed || disabled || !pane || pane.closest('[hidden], [inert]')) return

    // 只变透明度以保持固定定位子项和拖动目标的位置。
    const fade = pane.animate([{ opacity: 0.74 }, { opacity: 1 }], {
      id: 'pane-change',
      duration: 180,
      easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)'
    })
    // 快速切换时即使页面节点被替换，也保留淡化进度，避免反复从最低透明度开始而闪烁。
    if (elapsed) fade.currentTime = elapsed
    return () => {
      if (fade.playState !== 'finished') interrupted.current = Number(fade.currentTime)
      fade.cancel()
    }
  }, [ref, view, disabled])
}
