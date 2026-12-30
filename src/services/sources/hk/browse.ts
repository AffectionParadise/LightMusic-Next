import { offFlag } from '../../../shared/access'
import { recommendationParam } from '../../../shared/recommendations'
import { get, tiles, type Context, type Results } from '../../catalogue/catalogue'
import { publicFeed, publicTop, videoPage } from './search'
import { userInput } from '../../../shared/user'
import { hkProfile, hkVideos } from './author'
import { obj } from '../../media/remote'

export async function browse({ source, kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'userId') return hkVideos(term, page, signal)
  const q = encodeURIComponent(term)
  const param = recommendationParam(source, kind, term)
  if (kind === 'mvTop') {
    if (param) return publicFeed(param, signal)
    return publicTop(page, signal)
  }
  if (kind === 'user') {
    const direct = /^(?:id:|https?:\/\/)/i.test(term)
      ? userInput(term.replace(/^id:\s*/i, ''), source)
      : undefined
    if (direct?.source === 'HK') {
      if (page !== 1) return { items: [], songs: [], more: false }
      const { item } = await hkProfile(direct.id, signal)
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
