import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import { motionPlan } from '../../../shared/graphics'
import type { Prefs } from '../../../shared/model'

const system = matchMedia('(prefers-reduced-motion: reduce)')
function subscribe(onChange: () => void) {
  system.addEventListener('change', onChange)
  return () => system.removeEventListener('change', onChange)
}
export function useMotion(p: Prefs) {
  const requested = useSyncExternalStore(subscribe, () => system.matches)
  return motionPlan(p, requested)
}

// A route can reuse the very same DOM node. Keep focus, scroll measurements
// and virtual rows intact. The enclosing surface already handles first entry.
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

    // Opacity alone keeps fixed descendants and drag targets in place.
    const fade = pane.animate([{ opacity: 0.74 }, { opacity: 1 }], {
      id: 'pane-change',
      duration: 180,
      easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)'
    })
    // Preserve the fade's phase on rapid changes, even if React replaced
    // the page node. Restarting at the lowest opacity creates a strobe.
    if (elapsed) fade.currentTime = elapsed
    return () => {
      if (fade.playState !== 'finished') interrupted.current = Number(fade.currentTime)
      fade.cancel()
    }
  }, [ref, view, disabled])
}
