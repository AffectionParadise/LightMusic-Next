import { createHash } from 'node:crypto'
import type { HistoryEvent } from '../shared/playHistory'

/** Internal to the main process and the library snapshot. Never send owner keys via IPC. */
export type StoredPlay = HistoryEvent & { owner?: string }
export type RecentPlay = Pick<StoredPlay, 'id' | 'source' | 'owner'>
export const ownerKey = (value: unknown) =>
  typeof value === 'string' && /^(guest|[a-f0-9]{64})$/.test(value) ? value : undefined

export function historyAccounts(sources: readonly string[], user: (source: string) => string | undefined) {
  return new Map(sources.map(source => {
    const id = user(source)
    const owner = id ? createHash('sha256').update(JSON.stringify([source, id])).digest('hex') : 'guest'
    return [source, owner]
  }))
}

export function restoreRecent(raw: unknown, fallback: string[], events: StoredPlay[]): RecentPlay[] {
  const latest = new Map(events.map(e => [e.id, e]))
  if (!Array.isArray(raw)) return fallback.map(id => {
    const event = latest.get(id)
    return { id, source: event?.source ?? '', owner: event?.owner }
  })
  const entries: RecentPlay[] = []
  for (const row of raw) {
    if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 512 ||
        typeof row.source !== 'string' || row.source.length > 80) continue
    const owner = ownerKey(row.owner)
    if (row.owner !== undefined && (!owner || !row.source)) continue
    entries.push({ id: row.id, source: row.source, owner })
  }
  return entries
}

export function visiblePlay(row: RecentPlay, accounts: Map<string, string>) {
  return !row.owner || !accounts.has(row.source) || accounts.get(row.source) === row.owner
}

export function publicPlay(row: StoredPlay, accounts: Map<string, string>): HistoryEvent {
  if (!row.owner && !row.source) return row
  const { owner, ...event } = row
  if (event.source) event.accountKind = !owner ? 'device' : !accounts.has(event.source) ? 'offline' :
    owner === 'guest' ? 'guest' : 'current'
  return event
}

// Keep the global ordering for merged views, with independent slots for each source account.
// Switching accounts is a projection, never an implicit removal.
export function recentView(entries: RecentPlay[], accounts: Map<string, string>, limit: number) {
  const seen = new Set<string>()
  const count = new Map<string, number>()
  const ids = new Set<string>()
  const keep = entries.filter(row => {
    const owner = row.owner ? row.source + ':' + row.owner : ''
    const key = owner + '\0' + row.id
    if (seen.has(key)) return false
    seen.add(key)
    const size = (count.get(owner) ?? 0) + 1
    count.set(owner, size)
    if (limit > 0 && size > limit) return false
    if ((!limit || ids.size < limit) && visiblePlay(row, accounts)) ids.add(row.id)
    return true
  })
  return { keep, ids: [...ids] }
}
