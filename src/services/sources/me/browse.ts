import {
  playlistPage,
  resultCount,
  asRows,
  get,
  tiles,
  tracks,
  type Row,
  type Context,
  type Results
} from '../../catalogue/catalogue'
import { obj } from '../../media/remote'

import { sound, dramaEpisodes } from '../../catalogue/stations'
export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://www.missevan.com/' + path, signal)
    if (r.success === false) throw Error('restricted')
    return r
  }
  const size = '&page_size=30',
    query = encodeURIComponent(term)
  const info = async (path: string) => obj((await req(path)).info)
  const album = (t: Row): [unknown, unknown, unknown, unknown] => [
    t.id,
    t.title,
    t.username,
    t.front_cover || t.cover_image
  ]
  if (kind === 'rank')
    return tiles('ME', 'rank', (await req('mobileWeb/albumList')).info, (t) => album(obj(t.album)))
  if (kind === 'recommended') return tiles('ME', 'playlist', (await info('site/homepage')).albums, album)
  if (kind === 'hot')
    return tiles('ME', 'playlist', (await req('explore/tagalbum?order=hot&p=' + page + size)).albums, album)
  if (kind === 'program') return tracks(obj((await info('site/homepage')).sounds).day3, sound)
  if (kind === 'playlistId' || kind === 'rankId') {
    const data = await info('sound/soundalllist?albumid=' + term)
    if (kind === 'rankId' && obj(data.album).id != null && String(obj(data.album).id) !== term) throw Error('schema id')
    if (Number(obj(data.album).is_private)) throw Error('restricted')
    const all = asRows(data.sounds)
    const rows = all.slice((page - 1) * 30, page * 30)
    return playlistPage(tracks(rows, sound, kind === 'rankId' ? { page } : undefined), page, all.length, rows.length)
  }
  if (kind === 'userId' || kind === 'userHotId') {
    const data = await info(
      'person/getusersound?order=' +
        (kind === 'userHotId' ? 1 : 0) +
        '&user_id=' +
        term +
        '&p=' +
        page +
        size
    )
    const list = asRows(data.Datas)
    return playlistPage(
      tracks(list, (t) => sound({ ...t, user_id: t.user_id || term })),
      page,
      obj(data.pagination).count,
      list.length
    )
  }
  if (kind === 'user' || kind === 'artist' || kind === 'singers') {
    const data = await info(
      kind === 'singers'
        ? 'organization/getseiys?p=' + page + size
        : 'sound/getsearch?type=' + (kind === 'user' ? 1 : 4) + '&p=' + page + size + '&s=' + query
    )
    return tiles('ME', kind === 'user' ? 'user' : 'artist', data.Datas, (t) => [
      t.id,
      t.username || t.name,
      t.userintro || t.profile,
      t.avatar2 || t.avatar || t.icon,
      kind === 'user'
        ? {
            userStats: {
              fans: resultCount(t.fansnum),
              following: resultCount(t.follownum),
              works: resultCount(t.soundnum)
            }
          }
        : undefined
    ])
  }
  if (kind === 'radioId') {
    const data = await info('dramaapi/getdrama?drama_id=' + term)
    const all = dramaEpisodes(data, term)
    const list = all.slice((page - 1) * 30, page * 30)
    const drama = obj(data.drama)
    return playlistPage(
      tracks(list, (t) =>
        sound({
          ...t,
          soundstr: t.name || t.soundstr,
          cover: t.cover || drama.cover,
          albumTitle: drama.name,
          drama_id: term
        })
      ),
      page,
      all.length,
      list.length
    )
  }
  const actor = kind === 'artistId'
  const response = actor
    ? await info('dramaapi/cvinfo?cv_id=' + term + '&page=' + page + size)
    : await info(
        (kind === 'radio'
          ? 'dramaapi/search?s=' + query
          : 'dramaapi/filter?order=' + (kind === 'newRadio' ? 2 : 1)) +
          '&page=' +
          page +
          size
      )
  if (actor && obj(response.cv).id != null && String(obj(response.cv).id) !== term) throw Error('schema id')
  const group = actor ? obj(response.dramas) : response
  const p = obj(group.pagination)
  if (p.p != null && Number(p.p) !== page) throw Error('schema page')
  const list = asRows(group.Datas)
  const result = tiles('ME', 'radio', actor ? list.map((t) => t.drama || t) : list, (t) => [
    t.id,
    t.name,
    t.author || t.type_name,
    t.cover
  ])
  const total = resultCount(p.count)
  const more =
    typeof p.has_more === 'boolean' ? p.has_more : p.maxpage != null ? page < Number(p.maxpage) : undefined
  return { ...result, more, total }
}
