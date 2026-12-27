import type { State, Track } from '../shared/model'
import { catalogBuilder, updateCatalog } from './catalogSnapshot'
import { isQueueSuffix, queuePositions, queueSuffix, type Entry, type QueueView } from './queue'

// The library owns a mutable dictionary. Journal IDs only, never historical
// track objects. A window that sleeps through a bulk import gets a new base.
type Journal = { first: number; ids: string[] }
const journals = new WeakMap<State['tracks'], Journal>()
function journal(tracks: State['tracks']) {
  let log = journals.get(tracks)
  if (!log) {
    log = { first: 0, ids: [] }
    journals.set(tracks, log)
  }
  return log
}
export function trackChanged(s: Pick<State, 'tracks'>, id: string) {
  const log = journals.get(s.tracks)
  if (!log) return
  if (log.ids.length === 4096) {
    log.first += 2048
    log.ids.splice(0, 2048)
  }
  log.ids.push(id)
}

export function publishTrack(s: Pick<State, 'tracks'>, track: Track) {
  s.tracks[track.id] = track
  trackChanged(s, track.id)
}

type Base = Pick<State, 'queue' | 'queueView' | 'tracks' | 'lists' | 'lines'>
type Delta = Omit<State, keyof Base> & {
  sequence: number
  lines?: State['lines']
  queueBase: number
  catalogBase: number
  cursor: number
  lists?: State['lists']
  changes?: [string, Track | null][]
  queueView?: Omit<QueueView, 'upcoming'>
  // A number is the first index of a verified contiguous suffix, including
  // 0 for the whole queue and queue.length for an empty one.
  upcoming?: Uint32Array | number
  indices?: Uint32Array
  inserted?: Entry[]
  restorePrevious?: boolean
}
// Large object graphs would otherwise be cloned once by Electron and once
// by contextBridge before the renderer can use them. Bound temporary JSON
// strings and share the catalog's identifier strings after decoding.
const pageSize = 1024
type CatalogBase = Omit<State, 'tracks' | 'queue' | 'lists'> & {
  catalogPages: Uint8Array[]
  queuePages: Uint8Array[]
  listPages: (Omit<State['lists'][number], 'ids'> & { pages: Uint8Array[] })[]
  suffixStart?: number
}
export type QueueUpdate = State | CatalogBase | Delta

// Compact only pages with the same scalar fields. Mixed layouts, nested
// metadata and noncanonical keys retain the original wire representation.
type Scalar = string | boolean | number | null
type Column = { first: Scalar; tail?: Scalar[] }
type Columns = { keys: string[]; values: Column[]; count: number }
function compact(batch: (string | Track | null)[]): Columns | undefined {
  if (batch.length < 64) return
  const keys = Object.keys(batch[1] as Track)
  if (!keys.includes('id') || keys.includes('__proto__')) return
  const values: Columns['values'] = []
  for (let i = 0; i < batch.length; i += 2) {
    if (batch[i] !== null) return
    const track = batch[i + 1] as Track
    const fields = Object.keys(track)
    if (fields.length !== keys.length) return
    for (let j = 0; j < keys.length; ++j) {
      if (fields[j] !== keys[j]) return
      const item = track[keys[j] as keyof Track]
      if (item !== null && typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') return
      const prior = values[j]
      if (!i) values.push({ first: item })
      else if (prior.tail) prior.tail.push(item)
      else if (item !== prior.first) prior.tail = [item]
    }
  }
  return { keys, values, count: batch.length / 2 }
}

export function usesCatalogPages(s: Pick<State, 'queue' | 'lists' | 'tracks'>) {
  return s.queue.length >= 8192 || s.lists.reduce((n, l) => n + l.ids.length, 0) >= 8192 ||
    Object.keys(s.tracks).length >= 8192
}

function initialState(s: State): State | CatalogBase {
  if (!usesCatalogPages(s)) return s
  const { tracks, queue, lists, queueView, ...state } = s
  const encoder = new TextEncoder()
  const catalogPages: Uint8Array[] = []
  const order: string[] = []
  const batch: (string | Track | null)[] = []
  function flush() {
    catalogPages.push(encoder.encode(JSON.stringify(compact(batch) ?? batch)))
    batch.length = 0
  }
  for (const id in tracks) {
    if (!Object.hasOwn(tracks, id)) continue
    // The overwhelmingly common case already carries the full ID on the song.
    batch.push(tracks[id].id === id ? null : id, tracks[id])
    order.push(id)
    if (batch.length === pageSize * 2) flush()
  }
  if (batch.length) flush()
  function pages(rows: Entry[] | string[]) {
    const result: Uint8Array[] = []
    for (let i = 0; i < rows.length; i += pageSize)
      result.push(encoder.encode(JSON.stringify(rows.slice(i, i + pageSize).map((row, j) =>
        typeof row === 'string' && order[i + j] === row ? i + j : row))))
    return result
  }
  const suffixStart = queueView && isQueueSuffix(queue, queueView.upcoming)
    ? queue.length - queueView.upcoming.length : undefined
  return {
    ...state,
    catalogPages,
    queuePages: pages(queue),
    listPages: lists.map(({ ids, ...list }) => ({ ...list, pages: pages(ids) })),
    queueView: queueView && suffixStart != null ? { ...queueView, upcoming: [] } : queueView,
    suffixStart
  }
}

function unpack({ catalogPages, queuePages, listPages, suffixStart, queueView, ...state }: CatalogBase, partition: boolean): State {
  const decoder = new TextDecoder()
  const builder = partition ? catalogBuilder() : undefined
  const plain: State['tracks'] = Object.create(null)
  const order: string[] = []
  const shared = new Map<string, string>()
  const intern = (text: string) => {
    const known = shared.get(text)
    if (known !== undefined) return known
    if (shared.size < 16384) shared.set(text, text)
    return text
  }
  for (const bytes of catalogPages) {
    const batch = JSON.parse(decoder.decode(bytes))
    if (!Array.isArray(batch)) {
      const { keys, values, count } = batch as Columns
      for (let i = 0; i < count; ++i) {
        const track: Record<string, unknown> = {}
        for (let j = 0; j < keys.length; ++j) {
          const column = values[j]
          const offset = column.tail ? count - column.tail.length : count
          track[keys[j]] = column.tail && i >= offset ? column.tail[i - offset] : column.first
        }
        insert(track as Track)
      }
      continue
    }
    for (let i = 0; i < batch.length; i += 2) {
      insert(batch[i + 1], batch[i] ?? undefined)
    }
  }
  function insert(t: Track, id = t.id) {
    order.push(id)
    if (t.folderId) t.folderId = intern(t.folderId)
    if (t.folder) t.folder = intern(t.folder)
    if (t.album) t.album = intern(t.album)
    if (t.artist) t.artist = intern(t.artist)
    if (builder) builder.put(id, t)
    else plain[id] = t
  }
  const tracks = builder?.finish() ?? plain
  const canonical = (id: string) => {
    const song = tracks[id]
    return song?.id === id ? song.id : id
  }
  const queue: Entry[] = []
  for (const bytes of queuePages) {
    const rows: Entry[] = JSON.parse(decoder.decode(bytes))
    for (const entry of rows) {
      entry.id = canonical(entry.id)
      queue.push(entry)
    }
  }
  const lists = listPages.map(({ pages, ...list }) => {
    const ids: string[] = []
    for (const bytes of pages)
      for (const id of JSON.parse(decoder.decode(bytes))) ids.push(typeof id === 'number' ? order[id] : canonical(id))
    return { ...list, ids }
  })
  return {
    ...state,
    tracks,
    queue,
    lists,
    queueView: queueView && suffixStart != null ? { ...queueView, upcoming: queueSuffix(queue, suffixStart) } : queueView
  }
}

function sameLists(a: State['lists'], b: State['lists']) {
  return (
    a.length === b.length &&
    a.every((list, i) => {
      const other = b[i]
      if (
        list.id !== other.id ||
        list.title !== other.title ||
        list.kind !== other.kind ||
        list.ids.length !== other.ids.length
      ) return false
      for (let j = 0; j < list.ids.length; j++) if (list.ids[j] !== other.ids[j]) return false
      return true
    })
  )
}

// Each renderer has its own cursor. Update lists even if an editor changed
// the ID array in place. Index by occurrence, not song ID, for repeated songs.
export class QueueSender {
  private sequence = 0
  private previous?: Base
  private prior?: Entry[]
  private cursor = 0
  private origin = 0
  send(s: State): QueueUpdate {
    const previous = this.previous
    const { queue, queueView, tracks, lists, lines, ...rest } = s
    // Once active, keep the journal until a new dictionary or view replaces
    // it. Never walk a large catalog on ordinary progress/state messages.
    if (!queueView || (previous?.tracks !== tracks && !lines?.length && queue.length < 512 &&
        lists.reduce((n, l) => n + l.ids.length, 0) < 512 && Object.keys(tracks).length < 512)) {
      this.previous = this.prior = undefined
      return s
    }
    const log = journal(tracks)
    const end = log.first + log.ids.length
    const reset = () => {
      this.origin = this.cursor = end
      this.prior = undefined
      this.sequence = 0
      this.previous = { queue, queueView, tracks, lines, lists: snapshot(lists) }
      return initialState(s)
    }
    if (!previous?.queueView || previous.tracks !== tracks || this.cursor < log.first) return reset()
    let indices: Uint32Array | undefined, inserted: Entry[] | undefined
    // Reuse one prior occurrence array on undo/redo. Never retain its catalog.
    const restorePrevious = queue !== previous.queue && queue === this.prior
    if (queue !== previous.queue && !restorePrevious) {
      const known = queuePositions(previous.queue)
      inserted = []
      indices = new Uint32Array(queue.length)
      for (let i = 0; i < queue.length; i++) {
        const index = previous.queue[i] === queue[i] ? i : known.get(queue[i].key)
        indices[i] =
          index != null && previous.queue[index] === queue[i]
            ? index
            : previous.queue.length + inserted.push(queue[i]) - 1
        if (inserted.length > queue.length / 2) return reset()
      }
    }
    const delta: Delta = {
      ...rest,
      sequence: ++this.sequence,
      queueBase: previous.queueView.version,
      catalogBase: this.cursor - this.origin,
      cursor: end - this.origin,
      indices,
      inserted,
      restorePrevious
    }
    if (this.cursor !== end) {
      const ids = new Set(log.ids.slice(this.cursor - log.first))
      delta.changes = Array.from(ids, (id) => [id, tracks[id] ?? null])
    }
    // Lyrics are published as immutable arrays. An unrelated settings or
    // artwork update must not restart the Folia timeline.
    if (lines !== previous.lines) delta.lines = lines
    if (!sameLists(lists, previous.lists)) delta.lists = lists
    if (queueView !== previous.queueView) {
      const { upcoming, ...fields } = queueView
      delta.queueView = fields
      if (upcoming !== previous.queueView.upcoming) {
        const start = queue.length - upcoming.length
        if (isQueueSuffix(queue, upcoming)) {
          delta.upcoming = start
        } else {
          const offsets = queuePositions(queue)
          const wire = new Uint32Array(upcoming.length)
          for (let i = 0; i < upcoming.length; i++) {
            const pos = offsets.get(upcoming[i])
            if (pos === undefined) return reset()
            wire[i] = pos
          }
          delta.upcoming = wire
        }
      }
    }
    this.cursor = end
    if (queue !== previous.queue) this.prior = previous.queue
    this.previous = { queue, queueView, tracks, lines, lists: delta.lists ? snapshot(lists) : previous.lists }
    return delta
  }
}
function snapshot(lists: State['lists']) {
  return lists.map((l) => ({ ...l, ids: l.ids.slice() }))
}

export class QueueReceiver {
  private sequence = 0
  constructor(private readonly partition = true) {}
  private prior?: Entry[]
  private previous?: Base
  private cursor = 0
  receive(update: QueueUpdate): State | undefined {
    if ('catalogPages' in update) update = unpack(update, this.partition)
    if ('queue' in update) {
      const { queue, queueView, tracks, lists, lines } = update
      this.sequence = 0
      this.prior = undefined
      this.previous = { queue, queueView, tracks, lists, lines }
      this.cursor = 0
      return update
    }
    const {
      sequence,
      lines,
      queueBase,
      catalogBase,
      cursor,
      indices,
      inserted,
      restorePrevious,
      queueView,
      upcoming,
      changes,
      lists,
      ...rest
    } = update
    const p = this.previous
    if (!p?.queueView || p.queueView.version !== queueBase || catalogBase !== this.cursor ||
        sequence !== this.sequence + 1) return
    let queue = p.queue
    if (restorePrevious) {
      if (!this.prior || indices) return
      queue = this.prior
    }
    if (indices) {
      queue = new Array<Entry>(indices.length)
      for (let i = 0; i < indices.length; i++) {
        const pos = indices[i]
        const e = pos < p.queue.length ? p.queue[pos] : inserted?.[pos - p.queue.length]
        if (!e) return
        queue[i] = e
      }
    }
    let keys = p.queueView.upcoming
    if (typeof upcoming === 'number') {
      if (!Number.isInteger(upcoming) || upcoming < 0 || upcoming > queue.length) return
      keys = queueSuffix(queue, upcoming)
    } else if (upcoming) {
      keys = new Array<string>(upcoming.length)
      for (let i = 0; i < upcoming.length; i++) {
        const e = queue[upcoming[i]]
        if (!e) return
        keys[i] = e.key
      }
    }
    const tracks = changes ? updateCatalog(p.tracks, changes) : p.tracks
    if (queue !== p.queue) this.prior = p.queue
    this.cursor = cursor
    this.sequence = sequence
    this.previous = {
      queue,
      lines: lines ?? p.lines,
      queueView: queueView ? { ...queueView, upcoming: keys } : p.queueView,
      tracks,
      lists: lists ?? p.lists
    }
    return { ...rest, ...this.previous }
  }
}
