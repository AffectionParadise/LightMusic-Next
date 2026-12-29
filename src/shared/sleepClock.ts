export type SleepMode = 'duration' | 'finish' | 'at' | 'at-end' | 'tracks' | 'current'
export type SleepOptions = {
  sleepSource?: 'panel' | 'command'
  latest?: number
  fadeSeconds?: 0 | 15 | 30
  quitAfter?: boolean
}
export type SleepPlan = SleepOptions & {
  sleepId?: number
  sleepMode?: SleepMode
  timer?: number
  finishTrack?: boolean
  remainingTracks?: number
  waitingKey?: string
}
export type SleepReason =
  | 'time'
  | 'track'
  | 'limit'
  | 'unavailable'
  | 'wake'
  | 'chapter'
  | 'skipped'
  | 'changed'
  | 'failed'
  | 'empty'
  | 'live'
  | 'now'
export type SleepResult = { reason: SleepReason; at: number; quit?: boolean }
export type SleepTarget = { key: string; reliable: boolean }
