import type { HistoryPage } from '../shared/playHistory'
import { createHistoryIndex } from './historyView'

export type HistorySnapshot = {
  head: HistoryPage
  index: ReturnType<ReturnType<typeof createHistoryIndex>['finish']>
  today: number
}
type Reader = {
  read: (offset: number) => Promise<HistoryPage>
  today: number
  previous?: HistorySnapshot
  preview?: (value: HistorySnapshot) => void
  progress?: (done: number, total: number) => void
  cancelled: () => boolean
}

// Only the first, active event advances between structural revisions. Keep dates, search
// identity and historical groups stable. Do not mutate the previous render or its menu targets.
function updateClock(previous: HistorySnapshot, head: HistoryPage) {
  const { index, today } = previous
  const active = head.events[0],
    before = index.events[0]
  if (JSON.stringify(active) === JSON.stringify(before)) return previous
  if (
    !active ||
    !before ||
    active.key !== before.key ||
    active.id !== before.id ||
    active.started !== before.started ||
    active.quality !== before.quality ||
    active.end !== before.end ||
    active.end !== 'active'
  )
    return
  const replace = (rows: typeof index.events) => {
    if (rows[0] !== before) return rows
    const result = rows.slice()
    result[0] = active
    return result
  }
  const byTrack = new Map(index.byTrack),
    stats = new Map(index.stats)
  byTrack.set(active.id, replace(byTrack.get(active.id)!))
  const totals = stats.get(active.id)!
  stats.set(active.id, { count: totals.count, ms: totals.ms + active.ms - before.ms })
  const days = index.days.slice()
  for (const row of [active, before])
    for (const key in row.slots) {
      const i = Math.floor(+key / 4) - today + 6
      if (i >= 0 && i < 7) days[i] += row.slots[+key] * (row === active ? 1 : -1)
    }
  return {
    head,
    today,
    index: {
      ...index,
      events: replace(index.events),
      session: replace(index.session),
      year: replace(index.year),
      byTrack,
      stats,
      days
    }
  }
}

// An offset only has meaning inside one revision. Never publish data stitched from different revisions.
export async function readHistoryPages({
  read,
  today,
  previous,
  preview,
  progress,
  cancelled
}: Reader): Promise<HistorySnapshot | undefined> {
  const head = await read(0)
  if (cancelled()) return
  const old = previous?.index.events
  const added = head.total - (old?.length ?? 0)
  const common = head.events.length - added - 1
  const shared =
    previous &&
    head.tailRevision !== undefined &&
    head.tailRevision === previous.head.tailRevision &&
    added >= 0 &&
    common >= 0 &&
    previous.index.events[common]?.key === head.events.at(-1)?.key
  // A clock update can change the active play without a revision bump.
  if (
    shared &&
    previous.today === today &&
    head.revision === previous.head.revision &&
    added === 0 &&
    JSON.stringify(previous.head.positions) === JSON.stringify(head.positions) &&
    previous.head.undoUntil === head.undoUntil
  ) {
    const next = updateClock(previous, head)
    if (next) return next
  }
  if (!head.events.length && head.total) throw Error('Empty history page')
  if (preview && !shared && head.events.length < head.total) {
    const first = createHistoryIndex(today)
    first.append(head.events)
    preview({ head, index: first.finish(), today })
  }
  const builder = createHistoryIndex(today)
  builder.append(head.events)
  let offset = head.events.length
  let lastYield = performance.now(),
    lastProgress = lastYield
  while (offset < head.total) {
    let rows
    if (shared && old) rows = old.slice(offset - added, offset - added + head.events.length)
    else {
      const next = await read(offset)
      if (cancelled()) return
      if (
        next.revision !== head.revision ||
        next.total !== head.total ||
        next.tailRevision !== head.tailRevision
      )
        return
      rows = next.events
    }
    if (!rows.length || rows.length > head.total - offset) throw Error('Invalid history page')
    builder.append(rows)
    offset += rows.length
    const now = performance.now()
    if (now - lastProgress > 80) {
      progress?.(offset, head.total)
      lastProgress = now
    }
    // A fresh IPC page already yields to the browser. Cached tail reads need an explicit break.
    if (shared && now - lastYield >= 8) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (cancelled()) return
      lastYield = performance.now()
    }
  }
  return { head, index: builder.finish(), today }
}
