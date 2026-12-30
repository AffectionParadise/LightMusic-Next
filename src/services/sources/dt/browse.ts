import { combineTagged } from '../../catalogue/tagResults'
import { recommendationParam } from '../../../shared/recommendations'
import { get, tiles, type Context, type Results } from '../../catalogue/catalogue'
import { field, obj, rowsOf } from '../../media/remote'

export async function browse({ source, kind, term, page, signal }: Context): Promise<Results> {
  const param = recommendationParam(source, kind, term)
  if (kind === 'newAlbum') {
    const path = param
      ? 'blog/list/by_filter_id/?filter_id=' + encodeURIComponent(param) + '&'
      : 'index/hot/?'
    const data = obj(
      (
        await get(
          'https://www.duitang.com/napi/' +
            path +
            'include_fields=sender,album&limit=30&start=' +
            (page - 1) * 30,
          signal
        )
      ).data
    )
    const result = tiles('DT', 'album', data.object_list, (r) => {
      const t = obj(r.album || r)
      const cover = Array.isArray(t.covers) ? t.covers[0] : undefined
      return [
        t.id,
        t.name,
        obj(r.sender || r.user).username || t.bio,
        typeof cover === 'string' ? cover : obj(cover).path || obj(r.photo).path
      ]
    })
    return {
      ...result,
      more: typeof data.more === 'boolean' ? data.more : rowsOf(data.object_list).length === 30
    }
  }
  const results = async (type: 'album' | 'people' | 'feed') => {
    const params = new URLSearchParams({
      kw: term,
      start: String((page - 1) * 30),
      limit: '30',
      type,
      _type: '',
      _: String(Date.now())
    })
    if (type !== 'people')
      params.set(
        'include_fields',
        'is_root,source_link,item,buyable,root_id,status,like_count,sender,album,cover'
      )
    const data = field(
      await get(
        'https://www.duitang.com/napi/' +
          (type === 'feed' ? 'blogv2' : type) +
          '/list/by_search/?' +
          params,
        signal
      ),
      'data',
      'object_list'
    )
    return tiles('DT', type === 'people' ? 'user' : 'album', data, (r) => {
      const t = obj(r.album || r)
      return [
        t.id,
        t.name || t.username,
        obj(r.sender || r.user).username || t.bio,
        t.avatar || obj(r.photo).path || obj(rowsOf(t.covers)[0]).path || obj(t.cover).path
      ]
    })
  }
  return kind === 'user' ? results('people') : combineTagged([results('album'), results('feed')], signal)
}
