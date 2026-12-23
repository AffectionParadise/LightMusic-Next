import { parseItems } from '../../search/sourceSearch'
import { miguSearch } from '../../search/searchApi'
import { miguTrack, publicMiguResults } from './browse'
import { type Local } from '../../../shared/model'
import { supplement } from '../../catalogue/songFields'
import { miguInfo } from '../../catalogue/miguInfo'
import { completeMiguTrack } from './songs'
import { resultCount } from '../../catalogue/catalogue'
import { field, obj } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'songResultData', 'resultList')

  return parseItems(data, items, (t) => {
    return miguTrack(t)
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return (await searchPage(q, page, signal)).songs
}
export async function enrich(songs: Local[], signal: AbortSignal, full = false) {
  const missing = songs.filter((t) =>
    !t.remote?.albumThumbUrl || (full && (!t.album || !t.duration || !t.artist || !t.remote.releaseId))
  ).slice(0, 4)
  await supplement(missing, signal, async (track, budget) => {
    const id = String(track.remote?.id ?? '')
    if (!/^[a-z0-9_-]{1,120}$/i.test(id)) return
    const detail = await miguInfo(id, budget)
    if (!budget.aborted) completeMiguTrack(track, detail)
  })
}
export async function searchPage(q: string, page: number, signal: AbortSignal) {
  try {
    const data = await miguSearch(q, 'song', page, signal)
    const group = obj(data.songResultData)
    const songs = decode(data)
    // Sparse search editions can lack all three image sizes. Do not turn
    // a search into a second request for every track on the page.
    await enrich(songs, signal)
    // One search group may contain multiple editions. The total counts groups.
    const total = resultCount(group.totalCount)
    return { songs, items: [], more: songs.length > 0 && (total == null || page * 30 < total) }
  } catch (error) {
    signal.throwIfAborted()
    return publicMiguResults('song', q, page, signal, error)
  }
}
