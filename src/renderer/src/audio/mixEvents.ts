export type MixPlayback =
  | 'plain'
  | 'stems'
  | 'neural'
  | 'mdx'
  | 'worklet'
  | 'buffer'
  | 'late'
  | 'start'
  | 'stalled'
  | 'unconfirmed'
  | 'cancelled'
  | 'decode'
let state: MixPlayback | undefined
const listeners = new Set<() => void>()
export const mixEvents = {
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
  get: () => state,
  set(value: MixPlayback) {
    if (state !== value) {
      state = value
      for (const fn of listeners) fn()
    }
  }
}
