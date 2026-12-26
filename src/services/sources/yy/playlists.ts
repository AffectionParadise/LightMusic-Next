import type { Results, Row } from '../../catalogue/catalogue'
import { collectionInfo } from '../../catalogue/collectionInfo'
import { obj, rowsOf } from '../../media/remote'
import { videoData, videos, yyId } from './videos'

// Public picks from the two official channel pages (韩语 / 音悦人).
// Only IDs are curated. Revalidate the visible title, cover and privacy
// on every read rather than claiming this is a live account ranking.
const picks = [
  '7098204220213551104',
  '7063457841679544320',
  '7020944692741201920',
  '7062318808739995648',
  '7030792963571658752',
  '7060103141487919104',
  '7000024317337657344',
  '7060186944822697984',
  '7072103686754910208',
  '7059736579547455488',
  '7063406499237847040',
  '7056932402962214912',
  '7063103744648527872',
  '7057234375963959296',
  '6990297667217743872',
  '7056518223495278592',
  '7051876586466942976',
  '7049944963609616384',
  '7051878800581300224',
  '7055825555094093824'
]
const maximum = 500
async function read(id: string, size: number, signal: AbortSignal) {
  if (!yyId(id)) throw Error('id')
  const row = obj(await videoData('playlist/get?playlistId=' + id + '&size=' + size, signal))
  if (yyId(row.id) !== id) throw Error('schema id')
  if (row.privacy !== 1 && row.privacy !== '1') throw Error('restricted')
  if (!Array.isArray(row.videos) || row.videos.length > size || typeof row.title !== 'string')
    throw Error('schema')
  return { row, list: rowsOf(row.videos) }
}
function info(id: string, row: Row, list: Row[], size: number) {
  const count =
    typeof row.videoNum === 'number' && Number.isSafeInteger(row.videoNum) && row.videoNum >= list.length
      ? row.videoNum
      : list.length < size
        ? list.length
        : undefined
  const value = collectionInfo('YY', id, {
    id: row.id,
    name: row.title,
    by: obj(row.user).niceName,
    image: row.headImg || list[0]?.headImg,
    text: row.content,
    tracks: count,
    plays: row.playNum
  })
  value.item.trackCount = count
  value.partial = count === undefined || count > maximum
  return value
}
export async function playlistInfo(id: string, signal: AbortSignal) {
  const { row, list } = await read(id, 100, signal)
  return info(id, row, list, 100)
}
export async function playlist(id: string, page: number, signal: AbortSignal): Promise<Results> {
  const start = (page - 1) * 30
  if (start < 0 || start >= maximum) throw Error('limit')
  // listByPlaylist requires website context. The public share page can
  // return an ordered prefix. Read one extra entry to detect the next page.
  const size = Math.min(maximum, start + 31)
  const { row, list } = await read(id, size, signal)
  const songs = videos(list.slice(start, start + 30))
  if (!songs.length && (list.length > start || Number(row.videoNum) > start)) throw Error('schema')
  return { items: [], songs, more: list.length > start + 30 }
}
export async function recommended(page: number, signal: AbortSignal): Promise<Results> {
  const start = (page - 1) * 4
  const ids = picks.slice(start, start + 4)
  const cards = await Promise.allSettled(
    ids.map(async (id) => {
      const { row, list } = await read(id, 1, signal)
      return info(id, row, list, 1).item
    })
  )
  signal.throwIfAborted()
  const items = cards.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const failure = cards.find((r) => r.status === 'rejected')
  if (!items.length && failure) throw failure.reason
  return { items, songs: [], more: start + 4 < picks.length, ...(failure && { failed: ['YY'] }) }
}
