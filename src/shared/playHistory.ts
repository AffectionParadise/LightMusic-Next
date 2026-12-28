import type { Prefs, State } from './model'

export type HistoryEnd = 'active' | 'ended' | 'changed' | 'interrupted' | 'failed' | 'stopped'
export type HistoryEvent = {
  key: string
  id: string
  title: string
  artist: string
  /** 与历史快照不同时记录当前报告署名。 */
  reportArtist?: string
  album: string
  source: string
  /** 仅用于徽标，账号标识和本地分区键留在主进程。 */
  accountKind?: 'current' | 'device' | 'guest' | 'offline'
  list?: string
  origin?: string
  quality?: string
  video?: boolean
  podcast?: boolean
  started: number
  updated: number
  duration: number
  // 旧快照可能无法证明从零开始播放。
  start?: number
  position: number
  ms: number
  // 实际走过的媒体秒数，区别于现实耗时和播放头位置。
  covered: number
  end: HistoryEnd
  resume?: 'finished' | 'hidden' | 'reset'
  slots: Record<number, number>
}

// 在完整留存时间轴上划定边界，再按日期或选择过滤。
export const separateSessions = (newer: HistoryEvent, older: HistoryEvent) =>
  newer.started - older.updated > 1800000 || newer.started < older.started

// 渲染进程只标识事件和可选时段边界，禁止提供报告汇总值。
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
