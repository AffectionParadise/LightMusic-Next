import { yinyuetaiVideoId } from '../../../shared/yinyuetai'
import { checkCode, detail, videos as mapVideos } from './videos'
import { type Local } from '../../../shared/model'
import { body, clean, json, obj, rowsOf } from '../../media/remote'

// The website uses the last sort key. Older results only include a video ID.
const yyCursors = new Map<string, { at: number; id: string }>()
async function yyVideos(url: string, q: string, page: number, signal: AbortSignal) {
  const key = (n: number) => JSON.stringify([q, n])
  let start = page
  while (start > 1) {
    const prev = yyCursors.get(key(start))
    if (prev && Date.now() - prev.at < 600000) break
    if (page - start >= 5) throw Error('cursor')
    start--
  }
  let cursor = start === 1 ? '0' : yyCursors.get(key(start))!.id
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
    if (yyCursors.size >= 256) yyCursors.delete(yyCursors.keys().next().value!)
    yyCursors.set(key(p + 1), { id: cursor, at: Date.now() })
  }
  return videos
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const id = yinyuetaiVideoId(q)
  if (id) return page === 1 ? [await detail(id, signal)] : []
  if (/^https?:\/\//i.test(q.trim())) throw Error('id')
  return yyVideos('https://search-api.yinyuetai.com/search/get_search_result.json', q, page, signal)
}
