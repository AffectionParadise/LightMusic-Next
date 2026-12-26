import type { Local } from '../../../shared/model'
import type { Results, Row } from '../../catalogue/catalogue'
import { collectionInfo } from '../../catalogue/collectionInfo'
import { obj, rowsOf } from '../../media/remote'
import { videoData, videos, yyId } from './videos'

// Search hints from the two public channels. Only matching IDs are requested.
// Always verify the current title and privacy before returning a result.
export const picks = {
  '7098204220213551104': 'KCON LA 2023',
  '7063457841679544320': '美好的事可不可以发生在我身上',
  '7020944692741201920': '迎风生长的玫瑰',
  '7062318808739995648': '苦命甜心',
  '7030792963571658752': '将所想写成自由的歌',
  '7060103141487919104': '新式闽南歌 • 茄子蛋',
  '7000024317337657344': '青春就是永远能重新翻开的一页',
  '7060186944822697984': '泰国独立音乐🇹🇭HYBS',
  '7072103686754910208': 'KCON练习室合集',
  '7059736579547455488': '暗潮即将来袭',
  '7063406499237847040': 'ZB1 KCON JAPAN SHOWCASE高光',
  '7056932402962214912': '黄金周·一起去海边度假吧！',
  '7063103744648527872': 'DAY2 | KCON JAPAN 2023',
  '7057234375963959296': '古风音乐人精选',
  '6990297667217743872': '美食甜品店',
  '7056518223495278592': '辣 妹 の 假 期',
  '7051876586466942976': '夏日海岛情歌',
  '7049944963609616384': '后朋 • 后摇',
  '7051878800581300224': '乐队现场进行时',
  '7055825555094093824': '抒情摇滚 • 温柔与呐喊'
}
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
// Never trust a historical playlist label alone. Recheck its live identity,
// privacy and title before using the first public videos as search candidates.
export async function selectedVideos(id: string, matches: (title: string) => boolean, signal: AbortSignal) {
  const { row, list } = await read(id, 30, signal)
  return matches(String(row.title)) ? videos(list) : []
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
// One bookmarked public playlist per page. Its first 30 videos are
// candidates, never an assertion that the account owns the playlist.
export async function playlistVideos(
  saved: Iterable<Local>,
  page: number,
  signal: AbortSignal,
  bookmarks: string[]
): Promise<Results> {
  signal.throwIfAborted()
  const ids = [...new Set(bookmarks.filter(yyId))]
  const id = ids[page - 1]
  if (!id) return { songs: [], items: [], more: false }
  const seen = new Set<string>()
  for (const track of saved) {
    if (track.source === 'YY' && track.video) seen.add(yyId(track.remote?.id))
  }
  const result = await playlist(id, 1, signal)
  const songs = result.songs.filter((track) => {
    const key = yyId(track.remote?.id)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
  return { songs, items: [], more: page < ids.length }
}

export async function recommended(
  page: number,
  signal: AbortSignal,
  selection: readonly string[] = Object.keys(picks)
): Promise<Results> {
  const start = (page - 1) * 4
  const ids = selection.slice(start, start + 4)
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
  return { items, songs: [], more: start + 4 < selection.length, ...(failure && { failed: ['YY'] }) }
}
