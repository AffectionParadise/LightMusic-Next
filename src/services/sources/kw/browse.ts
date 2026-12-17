import { withAlbum } from '../../catalogue/collectionInfo'
import { recommendationParam } from '../../../shared/recommendations'
import JSON5 from 'json5'
import { body, clean, obj, field, remoteTrack } from '../../media/remote'
import {
  playlistPage,
  asRows,
  get,
  tiles,
  tracks,
  metadata,
  kwSong,
  type Context,
  type Results
} from '../../catalogue/catalogue'
export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'singers') {
    // Only read scalar literals in the public SSR list. Never execute remote scripts.
    const html = await body('https://www.kuwo.cn/singers', signal)
    const block = html.match(/artistList:\[([^\]]{1,180000})\]/)?.[1]
    if (!block) throw Error('schema')
    const singers = Array.from(block.matchAll(/\{([^{}]{1,4000})\}/g), ([, r]) => ({
      id: r.match(/(?:^|,)id:(\d+)/)?.[1],
      name: r.match(/(?:^|,)name:"([^"]+)"/)?.[1],
      pic: r.match(/(?:^|,)pic120:"([^"]+)"/)?.[1]?.replace(/\\u002f|\\\//gi, '/')
    }))
    return tiles('KW', 'artist', singers, (t) => [t.id, t.name, '', t.pic])
  }
  if (kind === 'mvTop') {
    const data = await get(
      'https://wapi.kuwo.cn/api/www/music/mvList?pid=' +
        recommendationParam('KW', kind, term) +
        '&pn=' +
        page +
        '&rn=30&httpsStatus=1',
      signal
    )
    if (data.success === false) throw Error('restricted')
    return tracks(obj(data.data).mvlist, (t) =>
      metadata(remoteTrack('KW', t.id, t.name, t.artist, 'MV', t.duration, true), t.pic)
    )
  }
  const fetchKW = async (url: string) => obj(JSON5.parse(await body(url, signal)))
  const slice = '&pn=' + (page - 1) + '&rn=30'
  if (kind === 'rank')
    return tiles(
      'KW',
      'rank',
      (
        await fetchKW(
          'https://qukudata.kuwo.cn/q.k?op=query&cont=tree&node=2&pn=0&rn=1000&fmt=json&level=2'
        )
      ).child,
      (t) => [t.sourceid, t.name, t.info, t.pic]
    )
  if (kind === 'hot' || kind === 'recommended')
    return tiles(
      'KW',
      'playlist',
      field(
        await fetchKW(
          'https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmPlayList?pn=' +
            page +
            '&rn=30&order=' +
            (kind === 'hot' ? 'hot' : 'new')
        ),
        'data',
        'data'
      ),
      (t) => [t.id, t.name, t.uname, t.img]
    )
  const api = 'https://search.kuwo.cn/r.s?encoding=utf8&rformat=json' + slice
  if (['rankId', 'rising', 'new'].includes(kind))
    return tracks(
      (
        await fetchKW(
          'https://kbangserver.kuwo.cn/ksong.s?from=pc&fmt=json&type=bang&data=content&id=' +
            (kind === 'new' ? '17' : kind === 'rising' ? '93' : term) +
            slice
        )
      ).musiclist,
      (t) => kwSong(t)
    )
  if (kind === 'playlistId') {
    const r = await fetchKW(
      'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' +
        term +
        slice +
        '&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1'
    )
    const entries = asRows(r.musiclist)
    return playlistPage(
      tracks(entries, (t) => kwSong(t)),
      page,
      r.total,
      entries.length
    )
  }
  if (kind === 'albumId') {
    const t = await fetchKW(api + '&stype=albuminfo&albumid=' + term)
    const rows = asRows(t.musiclist)
    const result = playlistPage(
      tracks(rows, (t) => kwSong(t)),
      page,
      t.songnum,
      rows.length
    )
    const art = clean(t.pic || t.img)
    return withAlbum(result, 'KW', term, {
      id: t.albumid,
      name: t.name || t.album || t.title,
      by: t.artist,
      owner: t.artistid,
      text: t.info,
      company: t.company,
      language: t.lang,
      published: t.pub,
      tags: t.tag,
      image: art && !/^https?:|^\/\//.test(art) ? 'https://img4.kuwo.cn/star/albumcover/' + art : art
    })
  }
  if (kind === 'artistId') {
    if (!/^\d+$/.test(term)) throw Error('id')
    // The keyword endpoint with ft=music filters its own hits, truncating
    // artists with large catalogues. artist2music supplies an ordered list.
    const r = await fetchKW(api + '&stype=artist2music&artistid=' + term)
    if (r.pn != null && Number(r.pn) !== page - 1) throw Error('schema page')
    const entries = asRows(r.musiclist)
    const found = tracks(entries, (t) => {
      const ids = clean(t.allartistid || t.artistid)
      if (ids && !ids.split(/\D+/).includes(term)) return []
      return kwSong(t)
    })
    return playlistPage(found, page, r.total, entries.length)
  }
  if (kind === 'playlist') {
    const q = new URLSearchParams({
      all: term,
      pn: String(page - 1),
      rn: '30',
      rformat: 'json',
      encoding: 'utf8',
      ver: 'mbox',
      vipver: 'MUSIC_8.7.7.0_BCS37',
      plat: 'pc',
      devid: '28156413',
      ft: 'playlist',
      pay: '0',
      needliveshow: '0'
    })
    const data = await fetchKW('https://search.kuwo.cn/r.s?' + q)
    return tiles('KW', 'playlist', data.abslist, (t) => [
      t.playlistid || t.DC_TARGETID,
      t.name,
      t.nickname,
      t.pic
    ])
  }
  if (kind !== 'artist' && kind !== 'album' && kind !== 'mv') throw Error('source')
  const type = { artist: 'Artist', album: 'Album', mv: 'Mv' }[kind]
  const data = await get(
    'https://wapi.kuwo.cn/api/www/search/search' +
      type +
      'BykeyWord?key=' +
      encodeURIComponent(term) +
      '&pn=' +
      page +
      '&rn=30&httpsStatus=1',
    signal
  )
  if (data.success === false) throw Error('restricted')
  const d = obj(data.data)
  const result =
    kind === 'artist'
      ? tiles('KW', 'artist', d.list || d.artistList, (t) => [t.id, t.name, t.country, t.pic300 || t.pic])
      : kind === 'album'
        ? tiles('KW', 'album', d.albumList, (t) => [t.albumid, t.album || t.name, t.artist, t.pic])
        : tracks(d.mvlist, (t) =>
            metadata(remoteTrack('KW', t.id, t.name, t.artist, 'MV', t.duration, true), t.pic, {
              credits: [{ id: t.artistid, name: t.artist }]
            })
          )
  return { ...result, more: d.total == null ? undefined : page * 30 < Number(d.total) }
}
