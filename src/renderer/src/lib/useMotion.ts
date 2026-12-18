import { useSyncExternalStore } from 'react'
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
