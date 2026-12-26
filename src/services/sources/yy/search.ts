import { yinyuetaiVideoId } from '../../../shared/yinyuetai'
import { checkCode, detail, videos as mapVideos } from './videos'
import { type Local } from '../../../shared/model'
import type { Results } from '../../catalogue/catalogue'
import { directoryVideos, clearDirectory } from './directory'
import { body, clean, json, obj, rowsOf } from '../../media/remote'

// The website uses the last sort key. Older results only include a video ID.
// Never feed a catalogue page number into the site's cursor reconstruction.
let dnsFailure: { until: number; error: Error } | undefined
const yyCursors = new Map<string, { at: number; id: string | null }>()
const key = (q: string, page: number) => JSON.stringify([q, page])
function remember(q: string, page: number, id: string | null) {
  if (yyCursors.size >= 256) yyCursors.delete(yyCursors.keys().next().value!)
  yyCursors.set(key(q, page), { id, at: Date.now() })
}
async function yyVideos(url: string, q: string, page: number, signal: AbortSignal) {
  let start = page
  while (start > 1) {
    const prev = yyCursors.get(key(q, start))
    if (prev && prev.id !== null && Date.now() - prev.at < 600000) break
    if (page - start >= 5) throw Error('cursor')
    start--
  }
  let cursor = start === 1 ? '0' : yyCursors.get(key(q, start))!.id
  let videos: Local[] = []
  for (let p = start; p <= page; p++) {
    signal.throwIfAborted()
    if (!cursor) return []
    const data = obj(
      json(
        await body(url, signal, {
          searchType: 'MV',
          key: q,
          size: 30,
          sinceId: cursor,
          requestTagRows: ['sortType', 'source', 'duration'].map((key, i) => ({
            key,
            chosenTags: [i === 0 ? 'COMPREHENSIVE' : '-1']
          }))
        })
      )
    )
    checkCode(data)
    if (!Array.isArray(data.data)) throw Error('schema')
    const list = rowsOf(data.data).slice(0, 60)
    videos = mapVideos(list)
    signal.throwIfAborted()
    const tail = list.at(-1)
    const last = clean(tail?.sortId || tail?.id)
    if (cursor === last) return []
    cursor = /^\d{1,24}$/.test(last) ? last : ''
    remember(q, p + 1, cursor)
  }
  return videos
}
export function clearCatalogue() {
  dnsFailure = undefined
  yyCursors.clear()
  clearDirectory()
}

export async function videoPage(q: string, page: number, signal: AbortSignal): Promise<Results> {
  const id = yinyuetaiVideoId(q)
  if (id) return { items: [], songs: page === 1 ? [await detail(id, signal)] : [], more: false }
  if (/^https?:\/\//i.test(q.trim())) throw Error('id')
  const previous = yyCursors.get(key(q, page))
  if (page > 1 && previous?.id === null && Date.now() - previous.at < 180000) {
    const match = await directoryVideos(q, page, signal)
    if (match.more) remember(q, page + 1, null)
    return match
  }
  // A catalogue cursor must never become a site-wide search cursor. Let
  // existing site-wide pages and direct video IDs keep their own routes.
  const cachedMiss =
    page === 1 && dnsFailure && Date.now() < dnsFailure.until ? dnsFailure.error : undefined
  try {
    if (cachedMiss) throw cachedMiss
    const songs = await yyVideos(
      'https://search-api.yinyuetai.com/search/get_search_result.json',
      q,
      page,
      signal
    )
    return { items: [], songs, more: songs.length >= 30 }
  } catch (error) {
    signal.throwIfAborted()
    if (
      !(error instanceof Error) ||
      ((error.cause as NodeJS.ErrnoException)?.code !== 'ENOTFOUND' &&
        error.message !== 'restricted YY 1102')
    )
      throw error
    if (!cachedMiss && (error.cause as NodeJS.ErrnoException)?.code === 'ENOTFOUND')
      dnsFailure = { until: Date.now() + 60000, error }
    const match = await directoryVideos(q, page, signal)
    // A miss in a bounded catalogue says nothing about a site-wide query.
    if (!match.songs.length && !match.total) throw error
    if (match.more) remember(q, page + 1, null)
    return match
  }
}

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return (await videoPage(q, page, signal)).songs
}
