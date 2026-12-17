import { parseItems } from '../../search/sourceSearch'
import { providerPlays } from '../../../shared/playCount'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { sodaCover } from '../../catalogue/sodaCover'
import { sodaSearchUrl } from '../../search/searchApi'
import { metadata } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, field, json, obj, remoteTrack, rowsOf, credits } from '../../media/remote'

// The public backup ignores real_offset. Java requests one bounded result set and slices it locally.
async function sodaSearchFallback(term: string, page: number, signal: AbortSignal) {
  if (page > 7) return []
  const response = json(
    await body(
      'https://api-vehicle.volcengine.com/v2/search/type?keyword=' +
        term +
        '&search_type=music&real_offset=0&limit=200&search_source=qishui',
      signal
    )
  )
  const list = field(response, 'data', 'list')
  if (!Array.isArray(list)) throw Error('schema')
  return rowsOf(list.slice((page - 1) * 30, Math.min(200, page * 30))).flatMap((t) => {
    const author = obj(t.author_info),
      flags = obj(t.qishui_label_info)
    return metadata(
      remoteTrack('QS', t.item_id, t.title, author.name, t.collection_name, t.duration),
      sodaCover(t),
      {
        credits: credits([author], 'user_id'),
        onlyVipPlay: flags.only_vip_playable,
        onlyVipDownload: flags.only_vip_download
      }
    )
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
      releaseId: obj(track.album).id,
      onlyVipPlay: obj(track.label_info).only_vip_playable,
      onlyVipDownload: obj(track.label_info).only_vip_download
    })
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const term = encodeURIComponent(q)
  const url = sodaSearchUrl('track', q, page)
  let text: string
  try {
    text = await body(url, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (
      error instanceof Error &&
      /^(ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT)$/.test(String(obj(error.cause).code))
    )
      return sodaSearchFallback(term, page, signal)
    throw error
  }
  if (!text.trim()) return sodaSearchFallback(term, page, signal)
  return decode(json(text))
}
