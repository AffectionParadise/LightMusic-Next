import { setImmediate as yieldTurn, setTimeout as delay } from 'node:timers/promises'
import { asRows, kwSong, tracks, playlistPage, type Row, type Results } from '../../catalogue/catalogue'
import { current, kwId, musicInfo, pc, recording, recover, web } from '../../catalogue/kuwo'
import { qualityType } from '../../../shared/quality'
import { clean, obj } from '../../media/remote'
import { artistGate, artistRequest, cancelArtistRequests } from './artistRequests'

type Songs = Results['songs']
type Slot = { id: string; album: string; duration: number; quality: number | undefined }
type Order = { total: number; slots: Slot[] }
type Batch = { pn: number; rows: Row[] }
type Session = {
  order?: Order
  primary?: Songs
  web?: { total: number; tail?: Batch }
  verified?: { page: number; batches: Map<number, Batch> }
  next: number
  used: Set<string>
  expires: number
}

// A page in flight only mutates its private copy. Never serve cached PC
// songs as evidence of a successful web lookup.
const sessions = new Map<string, Session>()
const lifetime = 120000
const fullLimit = 2000
const readPrimary = artistGate(0)
const readWeb = artistGate(1000)
export function clearArtistPages() {
  cancelArtistRequests()
  sessions.clear()
}
function remember(id: string, state: Session) {
  sessions.delete(id)
  if (sessions.size >= 8) sessions.delete(sessions.keys().next().value!)
  sessions.set(id, state)
}
function identity(data: Row, id: string, pn: number) {
  if (data.artistid != null && kwId(data.artistid) !== id) throw Error('schema id')
  if (data.pn != null && Number(data.pn) !== pn) throw Error('schema page')
  return data
}
function pcSongs(rows: Row[], id: string) {
  return tracks(rows, (t) => {
    const ids = clean(t.allartistid || t.artistid)
    if (ids && !ids.split(/\D+/).includes(id)) return []
    return kwSong(t)
  }).songs
}
function slotOf(t: Songs[number]): Slot {
  return {
    id: kwId(t.remote?.id),
    album: kwId(t.remote?.releaseId),
    duration: t.duration,
    quality: qualityType(t.remote?.qualityType)
  }
}
function slice(songs: Songs, page: number, total: number) {
  return playlistPage({ items: [], songs: songs.slice((page - 1) * 30, page * 30) }, page, total)
}

async function primary(
  id: string,
  page: number,
  signal: AbortSignal,
  state: Session,
  rechecked = false
): Promise<Results> {
  const offset = (page - 1) * 30
  const order = state.order
  if (state.primary && order && state.primary.length > offset)
    return slice(state.primary, page, order.total)
  // Keep the initial 60-song request small. Only readers continuing past
  // those two pages need a complete, consistent ranking.
  const full =
    page === 3 && order && state.used.size === offset && order.total > offset && order.total <= fullLimit
  const pn = full ? 0 : page - 1
  const rn = full ? order.total : page === 1 ? 60 : 30
  const query = new URLSearchParams({
    encoding: 'utf8',
    rformat: 'json',
    pn: String(pn),
    rn: String(rn),
    stype: 'artist2music',
    artistid: id
  })
  const data = identity(
    await readPrimary(signal, () => pc('https://search.kuwo.cn/r.s?' + query, signal)),
    id,
    pn
  )
  const raw = asRows(data.musiclist)
  const total = Number(data.total)
  if (full) {
    const retrySnapshot = async () => {
      if (rechecked) throw Error('schema page')
      await delay(1000, undefined, { signal })
      return primary(id, page, signal, state, true)
    }
    if (total !== order.total) return retrySnapshot()
    if (raw.length !== total || !state.primary) throw Error('schema page')
    // tracks() caps a batch at 1000 rows. Yield between chunks so a cancelled
    // visit cannot block or overwrite the next artist.
    const seen = new Set<string>()
    const songs = state.primary.slice(0, offset)
    for (let i = 0; i < total; i += 100) {
      await yieldTurn(undefined, { signal })
      const chunk = pcSongs(raw.slice(i, i + 100), id)
      if (chunk.length !== Math.min(total - i, 100)) throw Error('schema id')
      for (const song of chunk) {
        const rid = kwId(song.remote?.id)
        if (!rid || seen.has(rid)) throw Error('schema page')
        seen.add(rid)
        if (!state.used.has(rid)) songs.push(song)
      }
    }
    if (songs.length !== total) return retrySnapshot()
    state.primary = songs
    state.order = { total, slots: songs.map(slotOf) }
    return slice(songs, page, total)
  }
  if (page > 1 && state.used.size && order && total !== order.total) throw Error('schema page')
  const songs = pcSongs(raw, id)
  if (page === 1) state.order = undefined
  if (Number.isSafeInteger(total) && total > 0 && (page === 1 || state.used.size)) {
    if (raw.length !== Math.min(rn, Math.max(0, total - offset)) || songs.length !== raw.length)
      throw Error('schema page')
    const slots = songs.map(slotOf)
    if (!slots.every((s) => s.id) || new Set(slots.map((s) => s.id)).size !== slots.length)
      throw Error('schema page')
    if (page === 1) {
      state.primary = songs
      state.order = { total, slots }
    } else if (order?.slots.length === offset && offset + slots.length <= fullLimit) {
      state.order = { total, slots: order.slots.concat(slots) }
    }
  }
  return playlistPage({ items: [], songs: songs.slice(0, 30) }, page, data.total, Math.min(30, raw.length))
}

async function webBatch(id: string, pn: number, signal: AbortSignal) {
  const data = identity(
    obj(await readWeb(signal, () => web('artist/artistMusic', { artistid: id, pn, rn: 20 }, signal))),
    id,
    pn
  )
  const rows = asRows(data.list)
  const total = Number(data.total)
  if (
    data.total == null ||
    data.total === '' ||
    !Number.isSafeInteger(total) ||
    total < 0 ||
    rows.some((t) => !recording(t) || (t.id != null && kwId(t.id) !== recording(t))) ||
    new Set(rows.map(recording)).size !== rows.length ||
    rows.length !== Math.min(20, Math.max(0, total - (pn - 1) * 20))
  )
    throw Error('schema page')
  return { rows, total, pn }
}

function compatible(slot: Slot, t: Row) {
  const album = kwId(t.albumid)
  return (
    recording(t) === slot.id &&
    current(t) &&
    Number(t.duration) > 0 &&
    slot.duration > 0 &&
    Math.abs(slot.duration - Number(t.duration)) <= 3 &&
    (!slot.album || !album || slot.album === album)
  )
}

async function align(slots: Slot[], rows: Row[], signal: AbortSignal) {
  const byId = new Map<string, Row>()
  for (const row of rows) {
    const id = recording(row)
    const prior = byId.get(id)
    if (
      prior &&
      (!current(prior) ||
        !current(row) ||
        Number(prior.duration) !== Number(row.duration) ||
        kwId(prior.albumid) !== kwId(row.albumid))
    )
      throw Error('schema page')
    byId.set(id, row)
  }
  const missing = slots.filter((slot) => !byId.has(slot.id))
  // A small hole at the boundary is recoverable. An unrelated page is not.
  if (missing.length > Math.floor(slots.length / 10)) throw Error('schema page')
  for (const slot of missing) {
    const row = await readWeb(signal, () => musicInfo(slot.id, signal))
    byId.set(slot.id, row)
  }
  return slots.map((slot) => {
    const row = byId.get(slot.id)!
    if (!compatible(slot, row)) throw Error('schema id')
    return row
  })
}

function credited(rows: Row[], id: string) {
  // Collaborations may list only the lead ID. A co-credit must match a
  // directly attributed name on these pages.
  const names = new Set(
    rows
      .filter((t) => kwId(t.artistid) === id)
      .map((t) =>
        clean(t.artist)
          .split(/[&、＆]/)[0]
          .trim()
      )
      .filter(Boolean)
  )
  return (t: Row) =>
    kwId(t.artistid) === id ||
    clean(t.artist)
      .split(/[&、＆]/)
      .some((n) => names.has(n.trim()))
}

// Without a PC ranking there is no way to infer a missing ID from a
// duplicate. Recheck each side of a conflict at most once, never splice in a
// song from a later page or replace a boundary already shown to the user.
function conflict(first: Batch, next: Batch | undefined, used: Set<string>, skip: number) {
  const seen = new Set(used)
  for (const row of first.rows.slice(0, skip)) seen.add(recording(row))
  for (const [batch, rows] of [
    [first, first.rows.slice(skip)],
    [next, next?.rows ?? []]
  ] as const) {
    let overlaps = 0
    for (const row of rows) {
      const id = recording(row)
      if (seen.has(id)) overlaps++
      seen.add(id)
    }
    if (overlaps > 2) throw Error('schema page')
    if (overlaps) return batch
  }
}

async function backup(id: string, page: number, signal: AbortSignal, state: Session) {
  const offset = (page - 1) * 30,
    pn = Math.floor(offset / 20) + 1
  const previous = state.web
  const order = state.order
  // Keep at most the two verified batches for this one pending UI page.
  // A refusal on its other half must not force another request for good data.
  const verified = (state.verified ??= { page, batches: new Map<number, Batch>() })
  async function read(n: number, refresh = false) {
    const hit = verified.batches.get(n)
    if (hit && order) return { ...hit, total: order.total }
    const batch =
      !refresh && previous?.tail?.pn === n
        ? { ...previous.tail, total: previous.total }
        : await webBatch(id, n, signal)
    if (order && batch.total === order.total && batch.rows.length) {
      const slots = order.slots.slice((n - 1) * 20, n * 20)
      const byId = new Map(batch.rows.map((t) => [recording(t), t]))
      const belongs = credited(batch.rows, id)
      if (
        slots.length === batch.rows.length &&
        slots.every((s) => {
          const t = byId.get(s.id)
          return t && compatible(s, t) && belongs(t)
        })
      )
        verified.batches.set(n, batch)
    }
    return batch
  }
  let first = await read(pn)
  const total = first.total
  if (previous && previous.total !== total) throw Error('schema page')
  let next = pn * 20 < total ? await read(pn + 1) : undefined
  if (next && next.total !== total) throw Error('schema page')
  const slots = state.order?.total === total ? state.order.slots.slice(offset, offset + 30) : undefined
  const ranked = slots?.length && slots.length === Math.min(30, total - offset)
  const skip = offset % 20
  if (ranked) {
    // Deep pages can alternate between very different rankings. Refresh
    // only the affected 20-row batch, and only for a known ranking. Never
    // replace an unrelated response with a flood of individual lookups.
    const present = new Set(first.rows.concat(next?.rows || []).map(recording))
    const missing = slots.flatMap((s, i) => (present.has(s.id) ? [] : [i + skip]))
    if (missing.length > Math.floor(slots.length / 10) && order?.slots.some((s) => present.has(s.id))) {
      const refresh = async (batch: Batch) => {
        const fresh = await read(batch.pn, true)
        if (fresh.total !== total) throw Error('schema page')
        return fresh
      }
      if (missing.some((i) => i < 20)) first = await refresh(first)
      if (next && missing.some((i) => i >= 20)) next = await refresh(next)
    }
  } else {
    const stale = conflict(first, next, state.used, skip)
    if (stale) {
      if (stale === first && skip) throw Error('schema page')
      const recheck = async (batch: Batch) => {
        const fresh = await webBatch(id, batch.pn, signal)
        const prior = new Set(batch.rows.map(recording))
        if (fresh.total !== total || fresh.rows.filter((row) => !prior.has(recording(row))).length > 2)
          throw Error('schema page')
        return fresh
      }
      const fresh = await recheck(stale)
      // An unchanged right page can only be repaired from the left if the
      // conflicting song has not been displayed. Pin any published prefix.
      if (
        stale === next &&
        fresh.rows.every(
          (row, i) => recording(row) === recording(stale.rows[i]) && !state.used.has(recording(row))
        )
      ) {
        const left = await recheck(first)
        if (first.rows.slice(0, skip).some((row, i) => recording(row) !== recording(left.rows[i])))
          throw Error('schema page')
        first = left
      }
      if (stale === first) first = fresh
      else next = fresh
      if (conflict(first, next, state.used, skip)) throw Error('schema page')
    }
  }
  const rows = first.rows.concat(next?.rows || [])
  const raw = rows.slice(skip, skip + 30)
  const selected = ranked ? await align(slots, rows, signal) : raw

  const belongs = credited(rows, id)
  const result = tracks(selected, (t) => {
    if (!current(t) || !belongs(t)) return []
    const rid = recording(t)
    if (t.DC_TARGETID != null && kwId(t.DC_TARGETID) !== rid) throw Error('schema id')
    return kwSong({ ...t, id: rid })
  })
  if (result.songs.length !== selected.length) throw Error('schema id')
  for (const [index, t] of result.songs.entries()) {
    const slot = ranked ? slots[index] : state.order?.slots.find((s) => s.id === t.remote?.id)
    if (slot && t.remote?.id === slot.id && slot.quality !== undefined && compatible(slot, selected[index]))
      t.remote.qualityType = slot.quality
  }
  state.web = { total, tail: next && !(offset % 20) && next.rows.length > 10 ? next : undefined }
  return playlistPage(result, page, total, raw.length)
}

async function readPage(id: string, page: number, signal: AbortSignal): Promise<Results> {
  const old = sessions.get(id)
  const active = old && old.expires > Date.now()
  const continuing = active && old.next === page
  const state: Session = {
    order: active ? old.order : undefined,
    primary: continuing ? old.primary : undefined,
    verified:
      active && old.verified?.page === page ? { page, batches: new Map(old.verified.batches) } : undefined,
    web: continuing ? old.web : undefined,
    used: continuing ? new Set(old.used) : new Set(),
    next: page + 1,
    expires: Date.now() + lifetime
  }
  const fallback = () => backup(id, page, signal, state)
  let result: Results
  try {
    result = state.web
      ? await fallback()
      : await recover(signal, () => primary(id, page, signal, state), fallback)
  } catch (error) {
    // An upstream cooldown can exceed the normal cache lifetime. Keep the
    // exact boundary, never the failed page, until a retry is possible.
    if (active && (continuing || page === 1) && !signal.aborted && error instanceof Error) {
      const limited = error.message === 'HTTP 429'
      if (limited && 'retryAt' in error && typeof error.retryAt === 'number')
        old.expires = Math.max(old.expires, error.retryAt + lifetime)
      if ((limited || error.message === 'schema page') && state.verified?.batches.size) {
        old.verified = state.verified
        old.expires = Math.max(old.expires, Date.now() + lifetime)
      } else old.verified = undefined
    }
    throw error
  }
  signal.throwIfAborted()
  for (const song of result.songs) {
    const rid = kwId(song.remote?.id)
    if (!rid || state.used.has(rid)) throw Error('schema page')
    state.used.add(rid)
  }
  state.verified = undefined
  state.expires = Date.now() + lifetime
  if (state.web || result.more === false) state.primary = undefined
  if (page !== 1 && sessions.get(id) !== old) throw Error('schema page')
  remember(id, state)
  return result
}
export async function artistPage(id: string, page: number, signal: AbortSignal) {
  if (!kwId(id)) throw Error('id')
  return artistRequest(id, page, signal, (s) => readPage(id, page, s))
}
