import type { State, Track } from '../shared/model'
import { queuePositions, type Entry, type QueueView } from './queue'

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

type Base = Pick<State, 'queue' | 'queueView' | 'tracks' | 'lists'>
type Delta = Omit<State, keyof Base> & {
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
export type QueueUpdate = State | Delta
function sameLists(a: State['lists'], b: State['lists']) {
  return (
    a.length === b.length &&
    a.every((list, i) => {
      const other = b[i]
      return (
        list.id === other.id &&
        list.title === other.title &&
        list.kind === other.kind &&
        list.ids.length === other.ids.length &&
        list.ids.every((id, j) => id === other.ids[j])
      )
    })
  )
}

// Each renderer has its own cursor. Update lists even if an editor changed
// the ID array in place. Index by occurrence, not song ID, for repeated songs.
export class QueueSender {
  private previous?: Base
  private prior?: Entry[]
  private cursor = 0
  private origin = 0
  send(s: State): QueueUpdate {
    const previous = this.previous
    const { queue, queueView, tracks, lists, ...rest } = s
    if (!queueView || (queue.length < 512 && !lists.some((l) => l.ids.length >= 512))) {
      this.previous = this.prior = undefined
      return s
    }
    const log = journal(tracks)
    const end = log.first + log.ids.length
    const reset = () => {
      this.origin = this.cursor = end
      this.prior = undefined
      this.previous = { queue, queueView, tracks, lists: snapshot(lists) }
      return s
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
    if (!sameLists(lists, previous.lists)) delta.lists = lists
    if (queueView !== previous.queueView) {
      const { upcoming, ...fields } = queueView
      delta.queueView = fields
      if (upcoming !== previous.queueView.upcoming) {
        const start = queue.length - upcoming.length
        if (start >= 0 && upcoming.every((key, i) => queue[start + i].key === key)) {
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
    this.previous = { queue, queueView, tracks, lists: delta.lists ? snapshot(lists) : previous.lists }
    return delta
  }
}
function snapshot(lists: State['lists']) {
  return lists.map((l) => ({ ...l, ids: l.ids.slice() }))
}

export class QueueReceiver {
  private prior?: Entry[]
  private previous?: Base
  private cursor = 0
  receive(update: QueueUpdate): State | undefined {
    if ('queue' in update) {
      const { queue, queueView, tracks, lists } = update
      this.prior = undefined
      this.previous = { queue, queueView, tracks, lists }
      this.cursor = 0
      return update
    }
    const {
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
    if (!p?.queueView || p.queueView.version !== queueBase || catalogBase !== this.cursor) return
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
      keys = new Array<string>(queue.length - upcoming)
      for (let i = upcoming; i < queue.length; i++) keys[i - upcoming] = queue[i].key
    } else if (upcoming) {
      keys = new Array<string>(upcoming.length)
      for (let i = 0; i < upcoming.length; i++) {
        const e = queue[upcoming[i]]
        if (!e) return
        keys[i] = e.key
      }
    }
    let tracks = p.tracks
    if (changes) {
      tracks = { ...tracks }
      for (const [id, track] of changes) {
        if (track) tracks[id] = track
        else delete tracks[id]
      }
    }
    if (queue !== p.queue) this.prior = p.queue
    this.cursor = cursor
    this.previous = {
      queue,
      queueView: queueView ? { ...queueView, upcoming: keys } : p.queueView,
      tracks,
      lists: lists ?? p.lists
    }
    return { ...rest, ...this.previous }
  }
}
