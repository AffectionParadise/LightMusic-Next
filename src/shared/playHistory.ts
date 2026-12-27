import type { Prefs, State } from './model'

export type HistoryEnd = 'active' | 'ended' | 'changed' | 'interrupted' | 'failed' | 'stopped'
export type HistoryEvent = {
  key: string
  id: string
  title: string
  artist: string
  /** Current report credit, when it differs from the historical snapshot. */
  reportArtist?: string
  album: string
  source: string
  /** Badge only. Account identifiers and local partition keys stay in the main process. */
  accountKind?: 'current' | 'device' | 'guest' | 'offline'
  list?: string
  origin?: string
  quality?: string
  video?: boolean
  podcast?: boolean
  started: number
  updated: number
  duration: number
  // Older snapshots may not establish whether playback began at zero.
  start?: number
  position: number
  ms: number
  // Media seconds actually traversed, separate from wall time and the playhead.
  covered: number
  end: HistoryEnd
  resume?: 'finished' | 'hidden' | 'reset'
  slots: Record<number, number>
}

// Decide boundaries on the complete retained timeline, before filtering by date or selection.
export const separateSessions = (newer: HistoryEvent, older: HistoryEvent) =>
  newer.started - older.updated > 1800000 || newer.started < older.started

// The renderer identifies events and optional slot boundaries. It never supplies report totals.
export const historyBatchLimit = 200000
export type HistoryScope = { keys: string[]; slots?: number[] }
export function validHistoryScope(raw: unknown): raw is HistoryScope {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const { keys, slots } = raw as HistoryScope
  return (
    Object.keys(raw).every((k) => k === 'keys' || k === 'slots') &&
    Array.isArray(keys) &&
    keys.length > 0 &&
    keys.length <= historyBatchLimit &&
    keys.every((k) => typeof k === 'string' && /^e[0-9]{1,15}$/.test(k)) &&
    (slots === undefined ||
      (Array.isArray(slots) &&
        slots.length <= 400000 &&
        slots.every((k) => Number.isInteger(k) && k >= 0 && k < 400000)))
  )
}

export type HistoryPage = {
  revision: number
  tailRevision?: number
  total: number
  events: HistoryEvent[]
  legacy?: string[]
  positions?: Record<string, number>
  undoUntil: number
}
export type HistoryAction = {
  type: 'history'
  action:
    | 'undo'
    | 'hide'
    | 'delete'
    | 'forget'
    | 'clearRecent'
    | 'finish'
    | 'reset'
    | 'dismiss'
    | 'csv'
    | 'json'
    | 'playlist'
    | 'privacy'
    | 'check'
  keys?: string[]
  title?: string
  enabled?: boolean
}
export const privateMode = (s: Pick<State, 'prefs' | 'privateSession'>) =>
  !!(s.privateSession || s.prefs.historyPrivate)
export const historyOn = (p: Prefs) => p.historyEnabled && p.historyLimit > 0
export const recordHistory = (s: State) => historyOn(s.prefs) && !privateMode(s)
export const completion = (e: HistoryEvent) => (e.duration > 0 ? Math.min(1, e.covered / e.duration) : 0)
export function statusOf(e: HistoryEvent, skip: number) {
  if (e.resume === 'finished' || completion(e) >= 0.9) return 'complete'
  if (e.end === 'active') return 'active'
  if (e.end === 'failed' || e.end === 'interrupted') return 'interrupted'
  if (e.ms < skip * 1000 && e.end !== 'ended') return 'skipped'
  return 'partial'
}
export function canResume(e: HistoryEvent) {
  return (
    !e.resume &&
    e.position >= 3 &&
    e.duration > 0 &&
    e.position < e.duration - Math.min(5, e.duration * 0.04) &&
    completion(e) < 0.9
  )
}
