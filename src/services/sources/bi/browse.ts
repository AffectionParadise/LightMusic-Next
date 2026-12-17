import {
  resultCount,
  userStats,
  asRows,
  get,
  tiles,
  tracks,
  metadata,
  seconds,
  type Context,
  type Results
} from '../../catalogue/catalogue'
import { biliAudio } from '../../media/biliAudio'
import { biliSearch } from '../../search/searchApi'
import { recommendationParam } from '../../../shared/recommendations'
import { remoteTrack, obj, clean } from '../../media/remote'

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'partsId') {
    if (!/^BV[a-zA-Z0-9]{1,40}$/.test(term)) throw Error('id')
    const r = await get('https://api.bilibili.com/x/player/pagelist?bvid=' + term, signal)
    if (r.code !== 0) throw Error('schema ' + r.code)
    const rows = asRows(r.data).filter(
      (t) => /^[1-9]\d{0,22}$/.test(String(t.cid)) && /^[1-9]\d{0,4}$/.test(String(t.page))
    )
    const start = (page - 1) * 30
    return {
      ...tracks(rows.slice(start, start + 30), (t) =>
        remoteTrack(
          'BI',
          term + '_p' + t.page + '_' + t.cid,
          'P' + t.page + ' · ' + (clean(t.part) || term),
          '',
          term,
          seconds(t.duration),
          true
        )
      ),
      total: rows.length,
      more: start + 30 < rows.length
    }
  }
  if (['recommended', 'hot', 'allPlaylists', 'playlistId'].includes(kind))
    return biliAudio({ kind, term, page, signal, source: 'BI' })
  const region = recommendationParam('BI', kind, term)
  const r =
    kind === 'mvTop'
      ? await get(
          'https://api.bilibili.com/x/web-interface/' +
            (region ? 'ranking/v2?type=all&rid=' + region : 'popular?ps=20&pn=' + page),
          signal
        )
      : await biliSearch(term, kind === 'user' ? 'user' : 'mv', page, signal)
  if (r.code !== 0) throw Error('schema ' + r.code)
  const data = obj(r.data)
  if (kind === 'user') {
    const users = tiles('BI', 'user', data.result, (t) => [
      t.mid,
      t.uname,
      t.usign,
      t.upic,
      { userStats: userStats('BI', t) }
    ])
    const pages = resultCount(data.numPages)
    const total = resultCount(data.numResults)
    return {
      ...users,
      total,
      more:
        pages != null
          ? page < pages
          : total != null
            ? page * (resultCount(data.pagesize) || 20) < total
            : undefined
    }
  }
  const videos = asRows(data.list || data.result)
  const result = tracks(region ? videos.slice((page - 1) * 30, page * 30) : videos, (t) =>
    metadata(
      remoteTrack('BI', t.bvid, t.title, t.author || obj(t.owner).name, 'MV', seconds(t.duration), true),
      t.pic,
      { credits: [{ id: t.mid || obj(t.owner).mid, name: t.author || obj(t.owner).name }] }
    )
  )
  return region ? { ...result, total: videos.length, more: page * 30 < videos.length } : result
}
