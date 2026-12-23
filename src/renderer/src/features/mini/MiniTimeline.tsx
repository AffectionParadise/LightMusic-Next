import { useMotion } from '../../lib/useMotion'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Clock, State } from '../../../../shared/model'
import { currentLine } from '../../../../core/lyrics'
import { MiniLines } from './MiniLines'
import type { Shared } from '../../App'
import { Progress } from '../../ui/Progress'

// Only the progress control and the current lyric depend on clock messages.
// Keep a single subscription per mini renderer, independent of the drawer/queue.
let sample: Clock | undefined
const subscribers = new Set<() => void>()
function subscribe(listener: () => void) {
  subscribers.add(listener)
  return () => {
    subscribers.delete(listener)
  }
}
export function miniTick(clock: Clock) {
  sample = clock
  for (const update of subscribers) update()
}
function latest(s: State) {
  return sample?.session === s.session && s.playing ? sample : undefined
}
export const miniPosition = (s: State) => latest(s)?.time ?? s.time

export function MiniByline({ s, children }: { s: State; children: ReactNode }) {
  const { miniLyric, offset } = s.prefs
  const index = useSyncExternalStore(subscribe, () =>
    miniLyric ? (s.lines[0]?.time < 0 ? 0 : currentLine(s.lines, miniPosition(s) + offset)) : -1
  )
  return <MiniLines s={s} index={index}>{children}</MiniLines>
}

export function MiniProgress(props: Shared & { total: number; video: boolean; liveFm: boolean }) {
  const { s } = props
  const motion = useMotion(s.prefs)
  const clock = useSyncExternalStore(subscribe, () => latest(s))
  const [drag, dragTo] = useState<{ session: number; time: number } | null>(null)
  return (
    <Progress
      {...props}
      smooth={!motion.reduce && !s.prefs.powerSave}
      time={clock?.time ?? s.time}
      total={clock?.duration || props.total}
      drag={drag}
      dragTo={dragTo}
    />
  )
}
