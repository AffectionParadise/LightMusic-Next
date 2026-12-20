import { str, searchRows, make, request } from '../../search/sourceSearch'
import { providerPlays } from '../../../shared/playCount'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { type Local } from '../../../shared/model'
import { obj, rowsOf, credits, clean } from '../../media/remote'
import { picture } from '../../../shared/picture'
import { mvBinding } from '../../media/mvBinding'
import { ncSearch } from '../../search/searchApi'
import { canRetry } from '../../integrations/neteaseRead'
import { z } from 'zod'

const artist = z.object({ id: str.nullish(), name: z.string(), picUrl: z.string().nullable().optional() })
const album = z.object({
  id: str.nullish(),
  name: z.string().nullish(),
  picUrl: z.unknown().optional(),
  blurPicUrl: z.unknown().optional()
})
const nc = z
  .object({
    id: str,
    name: z.string(),
    artists: z.array(artist).optional(),
    ar: z.array(artist).optional(),
    album: album.nullish(),
    al: album.nullish(),
    picUrl: z.unknown().optional(),
    coverUrl: z.unknown().optional(),
    duration: z.number().nullish(),
    dt: z.number().nullish()
  })
  .catchall(z.unknown())
// Keep blurPicUrl usable offline, but request a real cover in the same
// batched detail lookup as missing covers. No transient flag in saved data.
const blurred = new WeakSet<Local>()
function netEaseCover(song: Record<string, unknown>) {
  const album = obj(song.album),
    al = obj(song.al)
  return [album.picUrl, al.picUrl, song.picUrl, song.coverUrl].map(picture).find(Boolean)
}

type Song = Record<string, unknown>
const valid = (id: unknown) => /^[1-9]\d{0,22}$/.test(String(id))

// Fetch one page at most. A sparse or unordered response never changes the requested order.
async function details(keys: string[], signal: AbortSignal) {
  const ids = [...new Set(keys.filter(valid))].slice(0, 30)
  const found = new Map<string, Song>()
  if (!ids.length || signal.aborted) return found
  const query = encodeURIComponent(JSON.stringify(ids.map((id) => ({ id }))))
  const data = obj(
    await request(
      'https://music.163.com/api/v3/song/detail?c=' + query,
      AbortSignal.any([signal, AbortSignal.timeout(2400)])
    )
  )
  if (data.code != null && data.code !== 200) throw Error('schema ' + data.code)
  for (const song of rowsOf(data.songs)) {
    const key = String(song.id)
    if (ids.includes(key) && !found.has(key)) found.set(key, song)
  }
  return found
}

function repair(t: Local, song: Song) {
  const r = t.remote
  if (!r || String(r.id) !== String(song.id)) return
  const album = obj(song.al ?? song.album)
  const artists = credits(song.ar ?? song.artists)
  const duration = Number(song.dt || song.duration) / 1000
  if (duration > 0 && Number.isFinite(duration)) {
    if (!(t.duration > 0)) t.duration = Number(r.duration) || duration
    if (!(Number(r.duration) > 0)) r.duration = t.duration
  }
  const artistText = artists.map((a) => a.name).join(' / ')
  if (!r.artist) r.artist = t.artist || artistText
  if (!t.artist && typeof r.artist === 'string') t.artist = r.artist
  const previous = credits(r.credits)
  if (!previous.length && r.artist === artistText) r.credits = artists
  else
    for (const credit of previous) {
      const match = artists.find((a) => a.name === credit.name && valid(a.id))
      if (!valid(credit.id) && match) credit.id = match.id
    }
  if (previous.length) r.credits = previous
  const consistent = !valid(r.releaseId) || !valid(album.id) || String(r.releaseId) === String(album.id)
  if (!r.albumName) r.albumName = t.album || (consistent ? clean(album.name) : '')
  if (!t.album && typeof r.albumName === 'string') t.album = r.albumName
  if (!valid(r.releaseId) && valid(album.id) && (!album.name || clean(album.name) === r.albumName))
    r.releaseId = String(album.id)
  r.mvId ||= mvBinding('NC', song)
  r.qualityType ??= catalogueQuality('NC', song)
  if (consistent && (!r.albumThumbUrl || blurred.has(t))) {
    const cover = netEaseCover(song) || picture(obj(song.album).blurPicUrl) || picture(obj(song.al).blurPicUrl)
    if (cover) {
      r.albumThumbUrl = cover
      blurred.delete(t)
    }
  }
}

function partial(t: Local, full: boolean) {
  return (
    !t.remote?.albumThumbUrl || blurred.has(t) ||
    (full &&
      (!t.album || !t.artist || !t.duration || t.remote.qualityType == null || !valid(t.remote.releaseId)))
  )
}

export async function enrich(tracks: Local[], signal: AbortSignal, includeQuality = false) {
  const ids = tracks.filter((t) => partial(t, includeQuality)).map((t) => String(t.remote?.id))
  const found = await details(ids, signal).catch(() => undefined)
  if (signal.aborted || !found) return
  for (const track of tracks) {
    const song = found.get(String(track.remote?.id))
    if (song) repair(track, song)
  }
}

export async function playlistTracks(playlist: Song, term: string, offset: number, signal: AbortSignal) {
  if (String(playlist.id) !== term) throw Error('mismatch')
  if (!Array.isArray(playlist.trackIds) && !Array.isArray(playlist.tracks)) throw Error('schema')
  const initial = rowsOf(playlist.tracks)
  const order = Array.isArray(playlist.trackIds) && playlist.trackIds.length ? playlist.trackIds : initial
  const ids = order.slice(offset, offset + 30).map((row) => String(obj(row).id))
  const embedded = initial.filter(
    (t) => ids.includes(String(t.id)) && clean(t.name) && nc.safeParse(t).success
  )
  const known = new Map(decode({ result: { songs: embedded } }).map((t) => [String(t.remote?.id), t]))
  const missing = ids.filter((k) => !known.has(k) || partial(known.get(k)!, true))
  let found: Map<string, Song>
  try {
    found = await details(missing, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (!known.size || !canRetry(error, signal)) throw error
    found = new Map()
  }
  signal.throwIfAborted()
  const positions: number[] = []
  const songs = ids.flatMap((k, i) => {
    const song = found.get(k)
    const current = valid(k) && known.get(k)
    if (current) {
      if (song) repair(current, song)
      return [current]
    }
    const tracks =
      song && clean(song.name) && nc.safeParse(song).success ? decode({ result: { songs: [song] } }) : []
    if (!tracks.length) positions.push(offset + i + 1)
    return tracks
  })
  const count = Number(playlist.trackCount)
  const unlisted = Number.isSafeInteger(count) ? Math.max(0, count - order.length) : 0
  return {
    items: [],
    songs,
    total: order.length,
    more: offset + 30 < order.length,
    ...(unlisted || positions.length ? { ncGap: { positions, unlisted } } : {})
  }
}

export function decode(raw: unknown): Local[] {
  const result = z.object({ result: z.object({ songs: searchRows(nc).optional() }) }).parse(raw).result
  return (result.songs ?? []).map((t) => {
    const cover = netEaseCover(t)
    const song = make(
      'NC',
      {
        id: t.id,
        playCount: providerPlays(t),
        mvId: mvBinding('NC', t),
        qualityType: catalogueQuality('NC', t),
        name: t.name,
        artist: (t.artists || t.ar || []).map((a) => a.name).join(' / '),
        albumName: (t.album || t.al)?.name || '',
        credits: credits(t.artists || t.ar),
        releaseId: valid((t.album || t.al)?.id) ? String((t.album || t.al)?.id) : undefined,
        albumThumbUrl: cover || picture(t.album?.blurPicUrl) || picture(t.al?.blurPicUrl) || '',
        duration: (t.duration || t.dt || 0) / 1000
      },
      t
    )
    if (!cover && song.remote?.albumThumbUrl) blurred.add(song)
    return song
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return decode({ result: await ncSearch(q, 1, page, signal) })
}
