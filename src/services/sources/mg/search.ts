import { parseItems } from '../../search/sourceSearch'
import { miguSearch } from '../../search/searchApi'
import { miguTrack, publicMiguResults } from './browse'
import { type Local } from '../../../shared/model'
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
export async function searchPage(q: string, page: number, signal: AbortSignal) {
  try {
    const data = await miguSearch(q, 'song', page, signal)
    const group = obj(data.songResultData)
    const songs = decode(data)
    // One search group may contain multiple editions. The total counts groups.
    const total = resultCount(group.totalCount)
    return { songs, items: [], more: songs.length > 0 && (total == null || page * 30 < total) }
  } catch (error) {
    signal.throwIfAborted()
    return publicMiguResults('song', q, page, signal, error)
  }
}
