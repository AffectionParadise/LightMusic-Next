import type { IslandBridge, IslandClock, IslandLayout, IslandState } from '../../../../shared/island'

export const bridge = window.light as unknown as IslandBridge
export const compact = location.hash === '#island'
export type View = { s: IslandState; layout: IslandLayout }

// 时钟更新不触发封面解码、控件或焦点管理。
export let clock: IslandClock | undefined
const listeners = new Set<() => void>()
export function subscribe(update: () => void) {
  listeners.add(update)
  return () => {
    listeners.delete(update)
  }
}

export function publishClock(value: IslandClock | undefined) {
  clock = value
  if (value) for (const notify of listeners) notify()
}
