import { ownerKey, type StoredPlay } from './historyAccounts'
import { type HistoryEnd } from '../shared/playHistory'
import { dayMs } from './listeningRange'

export type Row = StoredPlay

export const historyNumber = (v: unknown, max = Number.MAX_SAFE_INTEGER) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : 0

const text = (v: unknown, max = 512) => (typeof v === 'string' ? v.slice(0, max) : '')

const reasons: HistoryEnd[] = ['ended', 'changed', 'failed', 'interrupted', 'stopped']

export function restoreHistoryRecord(raw: unknown): Row | undefined {
  if (!raw || typeof raw !== 'object') return
  const r = raw as Row
  if (
    !text(r.id) ||
    (r.owner !== undefined && (!ownerKey(r.owner) || !text(r.source, 80))) ||
    !Number.isSafeInteger(r.started) ||
    !historyNumber(r.started, 8640000000000000) ||
    !/^e[0-9]{1,15}$/.test(text(r.key))
  )
    return
  const slots: Record<number, number> = {}
  let remaining = historyNumber(r.ms)
  if (r.slots && typeof r.slots === 'object')
    for (const [k, v] of Object.entries(r.slots)) {
      if (
        Number.isInteger(+k) &&
        +k >= 0 &&
        +k < 400000 &&
        Number.isSafeInteger(v) &&
        historyNumber(v, dayMs) &&
        v <= remaining
      ) {
        slots[+k] = v
        remaining -= v
      }
    }
  return {
    key: r.key,
    id: text(r.id),
    title: text(r.title),
    artist: text(r.artist),
    album: text(r.album),
    source: text(r.source, 80),
    owner: ownerKey(r.owner),
    list: text(r.list) || undefined,
    origin: text(r.origin, 180) || undefined,
    quality: text(r.quality, 100) || undefined,
    video: r.video === true,
    podcast: r.podcast === true,
    started: r.started,
    updated: Math.max(r.started, historyNumber(r.updated, 8640000000000000)),
    duration: historyNumber(r.duration),
    start: r.start === 0 || historyNumber(r.start) ? r.start : undefined,
    position: historyNumber(r.position),
    ms: historyNumber(r.ms),
    covered: historyNumber(r.covered),
    end: reasons.includes(r.end) ? r.end : 'interrupted',
    resume: ['finished', 'reset', 'hidden'].includes(r.resume || '') ? r.resume : undefined,
    slots
  }
}
