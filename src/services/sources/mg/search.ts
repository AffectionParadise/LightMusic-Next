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
  const missing = songs
    .filter(
      (t) =>
        !t.remote?.albumThumbUrl || (full && (!t.album || !t.duration || !t.artist || !t.remote.releaseId))
    )
    .slice(0, 4)
  await supplement(missing, signal, async (track, budget) => {
    const id = String(track.remote?.id ?? '')
    if (!/^[a-z0-9_-]{1,120}$/i.test(id)) return
    const detail = await miguInfo(id, budget)
    if (!budget.aborted) completeMiguTrack(track, detail)
  })
}
// 桌面搜索未命中时，不同查询可能收到同一缓存榜单。保留纠错、别名、拼音和部分匹配，仅当服务端高亮词与所有目录字段均不匹配时丢弃整页。
function unrelatedChart(group: Record<string, unknown>, query: string, songs: Local[]) {
  if (
    String(group.isFromCache) !== '1' ||
    !Array.isArray(group.correct) ||
    group.correct.length ||
    !Array.isArray(group.resultList) ||
    !songs.length
  )
    return false
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
  const term = normalize(query)
  if (!term) return false
  const fields = songs.flatMap((t) => [t.title, t.artist, t.album, String(t.remote?.id || '')])
  const words = new Set<string>()
  for (const value of group.resultList.flat(1).slice(0, 100)) {
    const row = obj(value)
    if (
      !Array.isArray(row.highlightStr) ||
      row.highlightStr.length > 16 ||
      !row.highlightStr.some((s) => typeof s === 'string' && normalize(s) === term)
    )
      return false
    for (const s of row.highlightStr) {
      if (typeof s !== 'string' || s.length > 200) return false
      if (s.trim()) words.add(normalize(s))
    }
    if (words.size > 32) return false
    const detail = { ...row, ...obj(row.songItem) }
    if (Array.isArray(detail.singerList)) {
      for (const singer of detail.singerList.slice(0, 30)) {
        const { singerPinyin, pinyin } = obj(singer)
        if (typeof singerPinyin === 'string') fields.push(singerPinyin)
        if (typeof pinyin === 'string') fields.push(pinyin)
      }
    }
    for (const s of [
      detail.name,
      detail.translateName,
      detail.albumPinyin,
      detail.songPinyin,
      detail.songDescription,
      detail.singer,
      detail.songId,
      detail.contentId
    ])
      if (typeof s === 'string') fields.push(s)
  }
  if (!words.size) return false
  const texts = fields.filter(Boolean).map(normalize)
  return ![...words].some((word) => texts.some((text) => text.includes(word)))
}

export async function searchPage(q: string, page: number, signal: AbortSignal) {
  try {
    const data = await miguSearch(q, 'song', page, signal)
    const group = obj(data.songResultData)
    const songs = decode(data)
    if (unrelatedChart(group, q, songs)) return { songs: [], items: [], more: false }
    // 搜索精简版可能缺少全部三种尺寸的图片，避免逐曲发起二次请求。
    await enrich(songs, signal)
    // 一个搜索分组可能含多个版本，总数统计分组。
    const total = resultCount(group.totalCount)
    return { songs, items: [], more: songs.length > 0 && (total == null || page * 30 < total) }
  } catch (error) {
    signal.throwIfAborted()
    return publicMiguResults('song', q, page, signal, error)
  }
}
