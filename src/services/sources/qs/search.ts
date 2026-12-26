import { clearTimeout, setTimeout } from 'node:timers'
import { setTimeout as delay } from 'node:timers/promises'
import { sectionFields } from '../../catalogue/songSections'
import { supplement } from '../../catalogue/songFields'
import { parseItems } from '../../search/sourceSearch'
import { providerPlays } from '../../../shared/playCount'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { sodaCover } from '../../catalogue/sodaCover'
import { sodaSearchUrl } from '../../search/searchApi'
import { metadata, get } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, clean, field, json, obj, remoteTrack, rowsOf, credits } from '../../media/remote'

// The public index ignores real_offset and re-ranks its result on every read.
// Keep only the latest public page set for scrolling. Never cache playback
// candidates, private app responses or artist/album enrichment.
let snapshot: { term: string; songs: Local[]; until: number } | undefined
let expiry: ReturnType<typeof setTimeout> | undefined
let revision = 0
export function clearCatalogue() {
  revision++
  clearTimeout(expiry)
  expiry = undefined
  snapshot = undefined
}
function transportError(error: unknown) {
  return (
    error instanceof Error &&
    /^(ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET)$/.test(
      String(obj(error.cause).code)
    )
  )
}
async function publicIndex(term: string, signal: AbortSignal) {
  const url =
    'https://api-vehicle.volcengine.com/v2/search/type?keyword=' +
    term +
    '&search_type=music&real_offset=0&limit=200&search_source=qishui'
  try {
    return await body(url, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (!transportError(error)) throw error
    // A Windows resolver miss may be transient. Use the original deadline
    // and the system resolver again, never a pinned IP or a different origin.
    await delay(200, undefined, { signal })
    signal.throwIfAborted()
    return body(url, signal)
  }
}
async function sodaSearchFallback(
  term: string,
  page: number,
  signal: AbortSignal,
  matching: boolean,
  version: number
) {
  signal.throwIfAborted()
  if (page > 7) return []
  const start = (page - 1) * 30
  if (!matching && page > 1 && snapshot?.term === term && snapshot.until > Date.now())
    return structuredClone(snapshot.songs.slice(start, start + 30))
  const response = json(await publicIndex(term, signal))
  signal.throwIfAborted()
  const list = field(response, 'data', 'list')
  if (!Array.isArray(list)) throw Error('schema')
  const songs = rowsOf(list.slice(0, 200)).flatMap((t) => {
    const author = obj(t.author_info)
    return metadata(
      remoteTrack('QS', t.item_id, t.title, author.name, t.collection_name, t.duration),
      sodaCover(t),
      {
        playCount: providerPlays(t),
        credits: credits([author], 'user_id')
      }
    )
  })
  if (matching) return songs
  if (page === 1 && songs.length && version === revision) {
    snapshot = { term, songs, until: Date.now() + 90000 }
    expiry = setTimeout(clearCatalogue, 90000)
    expiry.unref()
  }
  return structuredClone(songs.slice(start, start + 30))
}
export async function trackDetail(id: string, signal: AbortSignal) {
  const data = await get(
    'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + id + '&device_platform=web',
    signal
  )
  const track = obj(field(data, 'seo_track', 'track'))
  if (!signal.aborted && String(track.id) === id) return track
}

// Vehicle search returns an empty collection for many recordings. A collection
// is not necessarily an album. Only bind a release from the exact track.
export async function enrich(songs: Local[], signal: AbortSignal) {
  const missing = new Map<string, Local[]>()
  for (const t of songs) {
    const id = String(t.remote?.id)
    if (t.album || !/^\d{1,24}$/.test(id)) continue
    missing.set(id, [...(missing.get(id) || []), t])
  }
  await supplement([...missing], signal, async ([id, tracks], budget) => {
    const track = await trackDetail(id, budget)
    if (!track) return
    for (const t of tracks) {
      const parts = sectionFields('QS', track, t.duration)
      if (t.remote && parts.length) t.remote.songSections = parts
      if (t.remote && !t.remote.albumThumbUrl)
        t.remote.albumThumbUrl = sodaCover(track) || sodaCover(track.album)
    }
    const artists = credits(track.artists)
    if (artists.some((artist) => /^[1-9]\d{0,23}$/.test(artist.id)))
      for (const t of tracks) {
        if (t.remote && !rowsOf(t.remote.credits).some((a) => a.id && a.id !== '0'))
          t.remote.credits = artists
      }
    const album = obj(track.album)
    const name = typeof album.name === 'string' ? clean(album.name) : ''
    const albumId = String(album.id)
    if (!name || !/^[1-9]\d{0,23}$/.test(albumId)) return
    for (const t of tracks) {
      if (t.album || !t.remote) continue
      t.album = t.remote.albumName = name
      t.remote.releaseId = albumId
      t.remote.playCount ??= providerPlays(track)
    }
  })
}
export function decode(data: unknown): Local[] {
  const items = rowsOf(field(data, 'result_groups'))[0]?.data

  return parseItems(data, items, (t) => {
    const track = obj(field(t, 'entity', 'track'))
    const songs = remoteTrack(
      'QS',
      track.id,
      track.name,
      track.artists,
      obj(track.album).name,
      Number(track.duration) / 1000
    )
    return metadata(songs, sodaCover(track) || sodaCover(track.album), {
      playCount: providerPlays(track),
      qualityType: catalogueQuality('QS', track),
      credits: credits(track.artists),
      releaseId: obj(track.album).id
    })
  })
}
export function search(q: string, page: number, signal: AbortSignal) {
  return lookup(q, page, signal, false)
}
export function searchCandidates(q: string, signal: AbortSignal) {
  return lookup(q, 1, signal, true)
}
async function lookup(q: string, page: number, signal: AbortSignal, matching: boolean): Promise<Local[]> {
  signal.throwIfAborted()
  if (!matching && page === 1) clearCatalogue()
  const version = revision
  const term = encodeURIComponent(q)
  const url = sodaSearchUrl('track', q, page)
  let text: string
  try {
    text = await body(url, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (transportError(error)) return sodaSearchFallback(term, page, signal, matching, version)
    throw error
  }
  signal.throwIfAborted()
  if (!text.trim()) return sodaSearchFallback(term, page, signal, matching, version)
  return decode(json(text))
}
