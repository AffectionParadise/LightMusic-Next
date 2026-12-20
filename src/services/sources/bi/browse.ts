import {
  resultCount,
  userStats,
  asRows,
  get,
  tiles,
  tracks,
  type Context,
  type Results
} from '../../catalogue/catalogue'
import { biliAudio } from '../../media/biliAudio'
import { biliSearch, biliSigned } from '../../search/searchApi'
import { recommendationParam } from '../../../shared/recommendations'
import { obj, clean, rowsOf } from '../../media/remote'
import { audio, bv, checked, numberId, optional, read, video } from './common'
import { collection, folder, userExtras } from './collections'
import { audioDetails, parts, videoDetails } from './details'
import { chart, charts } from './rank'
import { uploads } from './uploads'

export async function hints(kind: 'suggest' | 'trends', term: string, signal: AbortSignal) {
  if (kind === 'suggest') {
    const result = await get(
      'https://s.search.bilibili.com/main/suggest?main_ver=v1&term=' + encodeURIComponent(term),
      signal
    )
    checked(result)
    return rowsOf(obj(result.result).tag)
      .map((t) => clean(t.value || t.term))
      .filter(Boolean)
  }
  const [square, defaultWord] = await Promise.all([
    biliSigned('web-interface/wbi/search/square', { limit: '10', platform: 'web' }, signal),
    optional(signal, async (s) => obj(checked(await biliSigned('web-interface/wbi/search/default', {}, s))))
  ])
  const hot = rowsOf(obj(obj(checked(square)).trending).list).map((t) => clean(t.keyword || t.show_name))
  return [...hot, clean(defaultWord?.name || defaultWord?.show_name)].filter(Boolean)
}

async function menu(ctx: Context): Promise<Results> {
  const { term, page, signal } = ctx
  if (!numberId(term)) return collection(term, page, signal)
  try {
    return await biliAudio(ctx)
  } catch (error) {
    if (!(error instanceof Error) || !/^HTTP 404$|^schema -404$/.test(error.message)) throw error
    // An AM is not an ML. Only follow a provider-declared mapping with matching identity.
    const data = await optional(signal, async (s) =>
      obj(checked(await get(audio + 'menu/info?sid=' + term, s)))
    )
    if (!data || String(data.menuId) !== term || Number(data.off) || !clean(data.title)) throw error
    const ml = numberId(data.collectionId),
      owner = numberId(data.uid)
    if (ml && owner) return folder(ml, page, signal, { owner, name: clean(data.title) })
    if (page !== 1) throw error
    return { items: [], songs: [], more: false, bili: { partial: 'missing' } }
  }
}
export async function browse(ctx: Context): Promise<Results> {
  const { kind, term, page, signal } = ctx
  if (kind.startsWith('userVideos')) return uploads(kind, term, page, signal)
  if (kind === 'rank') return charts(page, signal)
  if (kind === 'rankId') return chart(term, signal)
  if (kind === 'biliInfoId') return numberId(term) ? audioDetails(term, signal) : videoDetails(term, signal)
  if (kind === 'partsId') return parts(term, page, signal)
  if (kind === 'playlistId') return menu(ctx)
  if (['userFeaturedId', 'userCollectionsId', 'userSavedId'].includes(kind))
    return userExtras(kind, term, page, signal)
  if (['recommended', 'hot', 'allPlaylists'].includes(kind)) return biliAudio(ctx)
  const region = recommendationParam('BI', kind, term)
  const data = obj(
    kind === 'mvTop'
      ? await read(
          'web-interface/' + (region ? 'ranking/v2?type=all&rid=' + region : 'popular?ps=20&pn=' + page),
          signal
        )
      : checked(await biliSearch(term, kind === 'user' ? 'user' : 'mv', page, signal))
  )
  if (data.page != null && Number(data.page) !== page) throw Error('schema page')
  const pages = resultCount(data.numPages)
  const total = resultCount(data.numResults)
  const more =
    pages != null
      ? page < pages
      : total != null
        ? page * (resultCount(data.pagesize) || 20) < total
        : undefined
  const rows = asRows(data.list || data.result || (total === 0 ? [] : undefined))
  if (kind === 'user')
    return {
      ...tiles('BI', 'user', rows, (t) => [
        numberId(t.mid),
        t.uname,
        t.usign,
        t.upic,
        { userStats: userStats('BI', t) }
      ]),
      total,
      more
    }
  const seen = new Set<string>()
  const result = tracks(region ? rows.slice((page - 1) * 30, page * 30) : rows, (t) => {
    const id = bv(t.bvid)
    if (!id || seen.has(id)) return []
    seen.add(id)
    return video(t, undefined, kind === 'mvTop' && !region)
  })
  if (region) return { ...result, total: rows.length, more: page * 30 < rows.length }
  return { ...result, total, more: typeof data.no_more === 'boolean' ? !data.no_more : more }
}
