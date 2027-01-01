import { useSyncExternalStore } from 'react'
import { commandIds } from '../../../../shared/commandKeys'
import type { Prefs } from '../../../../shared/model'

const storageKey = 'lightmusic.commands.v1'
const recentLimit = 5
type Usage = { pinned: string[]; recent: string[]; frequency: Record<string, number> }
type Mode = Prefs['commandUsage']
const empty = (): Usage => ({ pinned: [], recent: [], frequency: {} })
function loadUsage(): Usage {
  const ids = (value: unknown) =>
    Array.isArray(value) ? [...new Set(value.filter((x): x is string => commandIds.includes(x)))] : []
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}')
    const frequency: Record<string, number> = {}
    for (const id of commandIds) {
      const value = data.frequency?.[id]
      if (Number.isSafeInteger(value) && value > 0) frequency[id] = value
    }
    return { pinned: ids(data.pinned), recent: ids(data.recent).slice(0, recentLimit), frequency }
  } catch {
    return empty()
  }
}

// 面板每次打开都会重建。临时记录只属于当前窗口的生命周期，不写 sessionStorage。
export class CommandHistory {
  private stored = loadUsage()
  private session = empty()
  private listeners = new Set<() => void>()
  private revision = 0
  subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => this.listeners.delete(notify)
  }
  snapshot = () => this.revision
  view(mode: Mode): Usage {
    if (mode === 'remember') return this.stored
    return { ...(mode === 'session' ? this.session : empty()), pinned: this.stored.pinned }
  }
  private publish(persist: boolean) {
    this.revision++
    for (const notify of this.listeners) notify()
    if (!persist) return true
    try {
      localStorage.setItem(storageKey, JSON.stringify(this.stored))
      return true
    } catch {
      return false
    }
  }
  clear() {
    this.stored = { ...empty(), pinned: this.stored.pinned }
    this.session = empty()
    return this.publish(true)
  }
  togglePin(id: string) {
    if (!commandIds.includes(id)) return
    const { pinned } = this.stored
    this.stored = { ...this.stored, pinned: pinned.includes(id) ? pinned.filter(x => x !== id) : [id, ...pinned] }
    this.publish(true)
  }
  record(mode: Mode, id: string) {
    if (mode === 'pinned' || !commandIds.includes(id)) return
    const key = mode === 'remember' ? 'stored' : 'session'
    const usage = this[key]
    this[key] = {
      ...usage,
      frequency: { ...usage.frequency, [id]: Math.min(Number.MAX_SAFE_INTEGER, (usage.frequency[id] || 0) + 1) },
      recent: [id, ...usage.recent.filter(x => x !== id)].slice(0, recentLimit)
    }
    this.publish(mode === 'remember')
  }
}

let history: CommandHistory | undefined
const current = () => history ??= new CommandHistory()
export const clearCommandUsage = () => current().clear()

export function useCommandUsage(mode: Mode) {
  const store = current()
  useSyncExternalStore(store.subscribe, store.snapshot)
  return { usage: store.view(mode), togglePin: (id: string) => store.togglePin(id), record: (id: string) => store.record(mode, id) }
}
