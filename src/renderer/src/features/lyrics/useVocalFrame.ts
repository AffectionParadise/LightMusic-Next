import { useMemo } from 'react'
export { useMotion } from '../../lib/useMotion'
import type { Line } from '../../../../core/lyrics'
import { vocalTimeline } from '../../../../core/vocals'

export function useVocalFrame(lines: Line[], now: number) {
  const timeline = useMemo(() => vocalTimeline(lines), [lines])
  const position = timeline.position(now)
  return useMemo(() => timeline.frame(position), [timeline, position])
}
