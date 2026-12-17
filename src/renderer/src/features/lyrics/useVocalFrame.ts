import { useMemo, useSyncExternalStore } from 'react'
import type { Line } from '../../../../core/lyrics'
import { vocalTimeline } from '../../../../core/vocals'

export function useVocalFrame(lines: Line[], now: number) {
  const timeline = useMemo(() => vocalTimeline(lines), [lines])
  const position = timeline.position(now)
  return useMemo(() => timeline.frame(position), [timeline, position])
}

const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
function subscribe(onChange: () => void) {
  motionPreference.addEventListener('change', onChange)
  return () => motionPreference.removeEventListener('change', onChange)
}
export function useLyricReduce(enabled: boolean) {
  const reduced = useSyncExternalStore(subscribe, () => motionPreference.matches)
  return enabled || reduced
}
