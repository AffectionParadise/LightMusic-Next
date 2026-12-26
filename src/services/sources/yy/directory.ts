import type { Results } from '../../catalogue/catalogue'
import type { Local } from '../../../shared/model'
import { rowsOf } from '../../media/remote'
import { artistPage, recommendation, yyId } from './videos'
import { picks, recommended, selectedVideos } from './playlists'

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
function matcher(term: string) {
  const parts = term.normalize('NFKC').trim().toLowerCase().split(/\s+/u).filter(Boolean)
  return (text: string) => {
    const normalized = normalize(text)
    return !!parts.length && parts.every((word) => normalized.includes(word))
  }
}

// This cache holds only anonymous catalogue metadata. Queries, responses with
// incomplete channel coverage and the website partition never enter it.
type Directory = {
  songs: Local[]
  more: string[]
  extra?: Local[]
  playlists?: Map<string, Awaited<ReturnType<typeof selectedVideos>>>
}
let directory: (Directory & { until: number }) | undefined
const artistPages = new Map<string, Awaited<ReturnType<typeof artistPage>>>()
type Batch = {
  request: ReturnType<typeof readChannels>
  controller: AbortController
  readers: number
}
const pending = new Map<string, Batch>()
let generation = 0
export function clearDirectory() {
  generation++
  pending.clear()
  artistPages.clear()
  directory = undefined
}

// Different keywords and the chart can overlap. Share only anonymous channel
// reads. Cancelling the last reader also cancels the underlying HTTP requests.
async function channels(codes: string[], page: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const key = [page, ...codes].join('/')
  let batch = pending.get(key)
  if (!batch) {
    const controller = new AbortController()
    batch = { controller, readers: 0, request: readChannels(codes, page, controller.signal) }
    pending.set(key, batch)
  }
  const shared = batch
  shared.readers++
  let cancel!: () => void
  const aborted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()
  })
  try {
    const result = await Promise.race([shared.request, aborted])
    signal.throwIfAborted()
    return result
  } finally {
    signal.removeEventListener('abort', cancel)
    shared.readers--
    if (!shared.readers) {
      if (pending.get(key) === shared) pending.delete(key)
      if (signal.aborted) shared.controller.abort()
    }
  }
}

async function readChannels(codes: string[], page: number, signal: AbortSignal) {
  signal.throwIfAborted()
  // The second 100-row page can take longer than the remaining search budget.
  // Keep the same offsets and order, with at most four concurrent reads.
  const split = page === 2 && codes.length <= 2
  const requests = codes.flatMap((code) =>
    split
      ? [recommendation(code, 3, signal, 50), recommendation(code, 4, signal, 50)]
      : [recommendation(code, page, signal, 100)]
  )
  const results = await Promise.allSettled(requests)
  signal.throwIfAborted()
  const unique = new Map<string, Local>()
  const more: string[] = []
  for (const [i, result] of results.entries()) {
    if (result.status !== 'fulfilled') continue
    if (page === 1 && result.value.more) more.push(codes[i])
    for (const song of result.value.songs) if (!unique.has(song.id)) unique.set(song.id, song)
  }
  return { songs: [...unique.values()], more, complete: results.every((r) => r.status === 'fulfilled') }
}

async function load(signal: AbortSignal): Promise<Directory> {
  signal.throwIfAborted()
  if (directory && directory.until > Date.now()) return directory
  const revision = generation
  const result = await channels(['hot', 'yyKorean', 'yyCreators', 'yyLive'], 1, signal)
  if (result.songs.length && result.complete && generation === revision) {
    if (directory && directory.until > Date.now()) return directory
    artistPages.clear()
    directory = { ...result, until: Date.now() + 180000 }
    return directory
  }
  return result
}

// A full credit can occur on its own or as a whole phrase alongside a title.
// Identically named artists with distinct IDs are never merged.
function matchingArtist(pool: Local[], term: string, allowPhrase: boolean) {
  const words = ' ' + term.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ') + ' '
  const name = normalize(term)
  const artists = new Set<string>()
  for (const song of pool) {
    for (const row of rowsOf(song.remote?.credits)) {
      if (typeof row.name !== 'string' || !yyId(row.id)) continue
      const credit = row.name.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')
      if (credit && (normalize(credit) === name || (allowPhrase && words.includes(' ' + credit + ' '))))
        artists.add(yyId(row.id))
    }
  }
  return artists.size === 1 ? [...artists][0] : ''
}

async function readArtist(pool: Directory, artist: string, cursor: string, signal: AbortSignal) {
  const id = artist + ':' + cursor
  const cached = directory === pool ? artistPages.get(id) : undefined
  if (cached) return cached
  const result = await artistPage(artist, signal, cursor)
  if (directory === pool) {
    if (artistPages.size >= 16) artistPages.delete(artistPages.keys().next().value!)
    artistPages.set(id, result)
  }
  return result
}

// A playlist name can identify the series while a second word describes a
// particular episode. Only the series is needed to choose public candidates.
// Every word must still match the video's own title or artist.
function playlistMatcher(term: string) {
  const matches = matcher(term)
  const parts = term.normalize('NFKC').toLowerCase().trim().split(/\s+/u)
  const hints = parts.filter((part) => part.length >= 2 && !/^\d+$/u.test(part))
  return (title: string) => {
    const text = normalize(title)
    if (matches(title)) return parts.length + 1
    if (parts.length < 2) return 0
    return hints.filter((part) => text.includes(part)).length
  }
}

export async function directoryVideos(term: string, page: number, signal: AbortSignal): Promise<Results> {
  const matches = matcher(term)
  const score = playlistMatcher(term)
  const optional = AbortSignal.any([signal, AbortSignal.timeout(10000)])
  // Bound the optional reads to two known public playlists. No query terms
  // are sent to the channel or public playlist services.
  const selected =
    normalize(term).length < 2
      ? []
      : Object.entries(picks)
          .filter(([, title]) => score(title) > 0)
          .sort((a, b) => score(b[1]) - score(a[1]))
          .slice(0, 2)
  // Continue a paginated search against the same public metadata. A new
  // first page rechecks visibility, ID and title with the playlist service.
  const cached = page > 1 && directory && directory.until > Date.now() ? directory.playlists : undefined
  const extraVideos = Promise.allSettled(
    selected.map(([id]) => cached?.get(id) ?? selectedVideos(id, optional))
  )
  const pool = await load(signal)
  const filter = (t: Local) => matches(t.title + ' ' + t.artist)
  const found = pool.songs.filter(filter)
  let artist = matchingArtist(pool.songs, term, found.length === 0)
  const seen = new Set(found.map((t) => t.id))
  for (const result of await extraVideos) {
    if (result.status !== 'fulfilled') continue
    const playlist = result.value
    if (directory === pool && !signal.aborted) {
      pool.playlists ??= new Map()
      pool.playlists.set(playlist.id, playlist)
    }
    if (!score(playlist.title)) continue
    for (const song of playlist.songs) {
      if (!filter(song) || seen.has(song.id)) continue
      found.push(song)
      seen.add(song.id)
    }
  }
  signal.throwIfAborted()
  // Do not hold up existing hits with another channel download.
  if (!found.length && !artist && pool.more.length) {
    const next = pool.extra ? undefined : await channels(pool.more, 2, signal)
    if (next?.complete && directory === pool) pool.extra = next.songs
    const extra = pool.extra ?? next?.songs ?? []
    found.push(...extra.filter(filter))
    artist = matchingArtist(extra, term, found.length === 0)
  }
  const start = (page - 1) * 30
  let pending = !!artist
  if (artist) {
    const seen = new Set(found.map((t) => t.id))
    let cursor = '0'
    // Preserve channel order and only request more rows when needed for this page.
    const batches = 5
    for (let batch = 0; batch < batches && found.length <= start + 30; batch++) {
      const task = found.length > start ? optional : signal
      const result = await readArtist(pool, artist, cursor, task).catch(() => undefined)
      signal.throwIfAborted()
      if (!result) break
      for (const t of result.songs) {
        if (seen.has(t.id) || !filter(t)) continue
        seen.add(t.id)
        found.push(t)
      }
      cursor = result.next
      pending = !!cursor && batch + 1 < batches
      if (!pending) break
    }
  }
  signal.throwIfAborted()
  return {
    items: [],
    total: pending ? undefined : found.length,
    more: start + 30 < found.length,
    songs: found
      .slice(start, start + 30)
      .map((t) => ({ ...t, remote: { ...t.remote, catalogueMatch: true } }))
  }
}

export async function directoryPlaylists(
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  signal.throwIfAborted()
  const matches = matcher(term)
  const ids = Object.entries(picks)
    .filter(([, title]) => matches(title))
    .map(([id]) => id)
  const result = await recommended(page, signal, ids)
  return {
    ...result,
    items: result.items.filter((t) => matches(t.name)).map((t) => ({ ...t, catalogueMatch: true }))
  }
}
