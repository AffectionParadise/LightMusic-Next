import { offFlag } from '../../../shared/access'
import { recommendationParam } from '../../../shared/recommendations'
import { get, tiles, tracks, metadata, type Context, type Results } from '../../catalogue/catalogue'
import { videoPage } from './search'
import { userInput } from '../../../shared/user'
import { userInfo } from '../../catalogue/userInfo'
import { field, obj, remoteTrack } from '../../media/remote'

export async function browse({ source, kind, term, page, signal }: Context): Promise<Results> {
  const q = encodeURIComponent(term)
  const param = recommendationParam(source, kind, term)
  if (kind === 'mvTop') {
    if (param) {
      const r = await get(
        'https://haokan.baidu.com/web/video/feed?tab=' +
          encodeURIComponent(param) +
          '&act=pcFeed&pd=pc&num=30',
        signal
      )
      const list = field(r, 'data', 'response', 'videos')
      return {
        ...tracks(list, (t) =>
          metadata(
            remoteTrack('HK', t.id || t.vid, t.title, t.source_name || t.author, 'MV', t.duration, true),
            t.poster_big || t.poster_pc || t.poster || t.poster_small,
            { isPay: t.is_pay_column }
          )
        ),
        more: false
      }
    }
    const r = await get(
      'https://haokan.baidu.com/videoui/page/pc/toplist?type=hotvideo&sfrom=haokan_web_banner&page=' +
        page +
        '&pageSize=30&_format=json',
      signal
    )
    return tracks(field(r, 'apiData', 'response', 'video'), (t) =>
      metadata(remoteTrack('HK', t.vid, t.title, t.author, 'MV', t.duration, true), t.poster_big || t.poster || t.poster_pc || t.poster_small)
    )
  }
  if (kind === 'user') {
    const direct = /^(?:id:|https?:\/\/)/i.test(term)
      ? userInput(term.replace(/^id:\s*/i, ''), source)
      : undefined
    if (direct?.source === 'HK') {
      if (page !== 1) return { items: [], songs: [], more: false }
      const { item } = await userInfo('HK', direct.id, signal)
      return { items: [item], songs: [], more: false }
    }
    const data = obj(
      (
        await get(
          'https://haokan.baidu.com/haokan/ui-search/pc/search/author?type=author&version=1&timestamp=1683718494563&query=' +
            q +
            '&rn=30&pn=' +
            page,
          signal
        )
      ).data
    )
    if (data.anti) throw Error('restricted')
    const rows = tiles('HK', 'user', data.list, (t) => [
      t.appid || t.id,
      t.author || t.name,
      t.intro,
      t.avatar
    ])
    return { ...rows, more: !offFlag(data.has_more) && !!rows.items.length }
  }
  return videoPage(term, page, signal)
}
