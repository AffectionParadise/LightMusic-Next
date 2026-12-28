import { type Results, tiles, resultCount, asRows } from '../../catalogue/catalogue'
import { numeric } from './records'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { rowsOf, clean } from '../../media/remote'

export const pagination = (page: number) => ({ page: String(page), pagesize: '30' })

export async function bookShelf(term: string, page: number, signal: AbortSignal): Promise<Results> {
  const rank = /^rank_([1-9]\d{0,8})$/.exec(term)?.[1]
  if (!rank && term !== 'week' && term !== 'daily' && !numeric(term)) throw Error('id')
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
  const [data, tags, cards] = await Promise.all([
    rank
      ? undefined
      : term === 'daily'
        ? kgCatalogue(
            '/longaudio/v1/home_new/daily_recommend',
            signal,
            { module_id: '1', size: '30', page: String(page) },
            {}
          )
        : term === 'week'
          ? kgCatalogue(
              '/longaudio/v1/home_new/week_new_albums_recommend',
              signal,
              {},
              { album_playlist: [] }
            )
          : kgCatalogue('/longaudio/v1/album/list', signal, {
              api_ver: '2',
              gender: '0',
              sort: '0',
              tag_id: term,
              free: '1',
              status: '0',
              page: String(page),
              page_size: '30'
            }),
    page === 1
      ? kgCatalogue(
          '/v3/list_audiobook_tags',
          budget,
          { platform: 'android' },
          undefined,
          'longaudio.kugou.com'
        ).catch(() => undefined)
      : undefined,
    page === 1
      ? kgCatalogue('/longaudio/v1/home_new/rank_card_recommend', rank ? signal : budget, {
          platform: 'ios'
        }).catch((error) => {
          if (rank) throw error
          return undefined
        })
      : undefined
  ])
  signal.throwIfAborted()
  const ranks = rowsOf(cards?.list).slice(0, 20)
  const card = ranks.find((t) => numeric(t.rank_id) === rank)
  if (rank && !card) throw Error('schema id')
  const rows = rank
    ? card?.albums
    : term === 'week'
      ? data?.list
      : term === 'daily'
        ? data?.albums
        : data?.data_list
  const groups = rowsOf(tags?.list).slice(0, 40)
  const topics = new Map<string, string>()
  for (const group of groups) {
    const parent = clean(group.tag_name).slice(0, 40)
    if (parent && numeric(group.tag_id)) topics.set(numeric(group.tag_id), parent)
    for (const child of rowsOf(group.son).slice(0, 50)) {
      const id = numeric(child.tag_id),
        name = clean(child.tag_name).slice(0, 40)
      if (id && name && topics.size < 500) topics.set(id, parent + ' / ' + name)
    }
  }
  return {
    ...tiles('KG', 'album', rows, (t) => [
      numeric(t.album_id),
      t.album_name,
      clean(t.intro || t.recommend_name || t.author_name).slice(0, 120),
      t.sizable_cover,
      { trackCount: resultCount(t.audio_total) }
    ]),
    more: !rank && term !== 'week' && Number(data?.is_end) === 0,
    kg: {
      tags: [...topics].map(([id, name]) => ({ id, name })),
      bookRanks: ranks.flatMap((t) => {
        const id = numeric(t.rank_id),
          name = clean(t.rank_name).slice(0, 50)
        return id && name ? [{ id: 'rank_' + id, name }] : []
      })
    }
  }
}

export async function bookSearch(page: number, signal: AbortSignal, term: string) {
  if (term) {
    const d = await kgCatalogue('/complexsearch/v4/search/song', signal, {
      area_code: '1',
      albumhide: '1',
      com_user_type: '0',
      privilegefilter: '0',
      dopicfull: '1',
      filter: '12',
      platform: 'AndroidFilter',
      recver: '2',
      iscorrection: '1',
      search_ability: '223',
      sec_aggre: '1',
      sec_aggre_bitmap: '0',
      mode_ability: '1',
      nocollect: '1',
      user_type: '0',
      keyword: term,
      ...pagination(page)
    })
    const list = asRows(d.lists)
    return {
      ...tiles('KG', 'album', list, (t) => [numeric(t.AlbumID), t.AlbumName, t.SingerName, t.Image]),
      more: d.total != null ? page * 30 < Number(d.total) : list.length === 30
    }
  }
  throw Error('id')
}
