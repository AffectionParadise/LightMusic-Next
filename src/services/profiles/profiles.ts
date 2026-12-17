import { dtProfile } from './dtProfile'
import { qqUser } from './qqUser'
import { ncWeapi } from '../integrations/neteaseApi'
import { kgCatalogue } from '../catalogue/kgCatalogue'
import { sodaArtist } from '../catalogue/sodaArtist'
import {
  tiles,
  tracks,
  asRows,
  playlistPage,
  metadata,
  get,
  qqRequest,
  type Results,
  type Row
} from '../catalogue/catalogue'
import { body, obj, field, remoteTrack } from '../media/remote'
import { validUserId } from '../../shared/user'
import { profileTabs } from '../../shared/profiles'

export async function profile(
  source: string,
  kind: string,
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (
    !profileTabs(source, kind).length ||
    (kind.startsWith('user') ? !validUserId(source, id) : !/^[\w-]{1,120}$/.test(id))
  )
    throw Error('source')
  const size = 30,
    offset = (page - 1) * size,
    slice = '&limit=30&offset=' + offset
  const pull = (url: string) => get(url, signal)
  const albums = kind === 'artistAlbumsId',
    radio = kind === 'userRadiosId'
  const video = (data: unknown, map: (r: Row) => [unknown, unknown, unknown, unknown, unknown]) =>
    tracks(data, (t) => {
      const [key, title, by, duration, pic] = map(t)
      return metadata(remoteTrack(source, key, title, by, 'MV', duration, true), pic)
    })
  if (source === 'NC') {
    if (radio) {
      const data = await ncWeapi('djradio/get/byuser', { userId: id }, signal)
      return {
        ...tiles(source, 'radio', data.djRadios, (t) => [t.id, t.name, obj(t.dj).nickname, t.picUrl]),
        more: false
      }
    }
    const route = albums
      ? 'artist/albums/' + id + '?total=true' + slice
      : 'artist/mvs?artistId=' + id + slice
    const data = await pull('https://music.163.com/api/' + route)
    if (data.code !== 200) throw Error('restricted')
    if (albums) return tiles(source, 'album', data.hotAlbums, (t) => [t.id, t.name, t.artists, t.picUrl])
    return video(data.mvs, (t) => [
      t.id,
      t.name,
      t.artistName || t.artists,
      Number(t.duration) / 1000,
      t.imgurl || t.cover
    ])
  }
  if (source === 'QQ') {
    if (albums || kind === 'artistVideosId') {
      const data = albums
        ? await qqRequest(
            'music.web_singer_info_svr',
            'get_singer_album',
            { singermid: id, order: 'time', begin: offset, num: size, exstatus: 1 },
            signal
          )
        : await qqRequest(
            'MvService.MvInfoProServer',
            'GetSingerMvList',
            { singermid: id, order: 1, start: offset, count: size },
            signal
          )
      if (albums)
        return tiles(source, 'album', data.list, (t) => [
          t.album_mid,
          t.album_name,
          t.pub_time,
          'https://y.gtimg.cn/music/photo_new/T002R300x300M000' + t.album_mid + '.jpg'
        ])
      return video(data.list, (t) => [
        t.vid,
        t.title,
        t.singers || t.singer_name,
        t.duration || t.interval,
        t.picurl
      ])
    }
    return qqUser(id, kind, page, signal)
  }
  if (source === 'KG') {
    if (!/^\d+$/.test(id)) throw Error('id')
    if (albums) {
      const r = await pull(
        'https://mobiles.kugou.com/api/v3/singer/album?singerid=' + id + '&page=' + page + '&pagesize=30'
      )
      if (r.status === 0) throw Error(r.error_code === 20006 ? 'restricted' : 'schema')
      const data = obj(r.data)
      const entries = asRows(data.info)
      const result = tiles(source, 'album', entries, (t) => [
        t.albumid,
        t.albumname,
        t.publishtime,
        t.imgurl
      ])
      return playlistPage(result, page, data.total, entries.length)
    }
    const result = await kgCatalogue('/kmr/v1/author/videos', signal, {
      author_id: id,
      is_fanmade: '',
      tag_idx: '',
      page: String(page),
      pagesize: String(size)
    })
    const entries = asRows(result.list)
    const clips = video(entries, (t) => [
      t.mkv_qhd_hash || t.mkv_sd_hash,
      t.video_name,
      t.author_name,
      Number(t.timelength) / 1000,
      t.hdpic || t.cover
    ])
    return playlistPage(clips, page, result.total, entries.length)
  }
  if (source === 'KW') {
    if (!/^\d+$/.test(id)) throw Error('id')
    // The artist directory includes collaborations where only the lead
    // artist's ID appears in the row. A keyword search loses these releases.
    const route = albums ? 'artistAlbum' : 'artistMv'
    const r = await pull(
      'https://wapi.kuwo.cn/api/www/artist/' +
        route +
        '?' +
        new URLSearchParams({ artistid: id, pn: String(page), rn: String(size), httpsStatus: '1' })
    )
    if (r.success === false || [401, 403].includes(Number(r.code))) throw Error('restricted')
    if (Number(r.code) !== 200) throw Error('schema')
    const data = obj(r.data)
    if (data.artistid != null && String(data.artistid) !== id) throw Error('schema id')
    if (data.pn != null && Number(data.pn) !== page) throw Error('schema page')
    const entries = asRows(albums ? data.albumList : data.mvlist)
    const result = albums
      ? tiles(source, 'album', entries, (t) => [t.albumid, t.album, t.artist, t.pic])
      : video(
          entries.filter((t) => t.online == null || String(t.online) === '1'),
          (t) => [t.id, t.name, t.artist, t.duration, t.pic]
        )
    return playlistPage(result, page, data.total, entries.length)
  }
  if (source === 'QS' && albums) {
    const { rows, more } = await sodaArtist(id, page, true, signal)
    return { ...tiles('QS', 'album', rows, (t) => [t.id, t.name || t.title, t.artists, '']), more }
  }
  if (source === 'MG') {
    const r = await pull(
      'https://app.c.nf.migu.cn/pc/bmw/singer/album/v1.0?singerId=' + id + '&pageNo=' + page
    )
    if (r.code != null && r.code !== '000000') throw Error('schema ' + r.code)
    const result = tiles(source, 'album', field(r, 'data', 'contents'), (t) => [
      t.resId || t.albumId,
      t.txt || t.title,
      t.txt2 || t.singer,
      t.img
    ])
    // Migu pages may be just ten items. Only use the next URL as a flag.
    const next = obj(obj(r.data).header).nextPageUrl
    return { ...result, more: typeof next === 'string' && next.trim().length > 0 }
  }
  if (source === 'ME') {
    const drama = radio || kind === 'userSubscriptionsId'
    const route = drama
      ? 'dramaapi/' + (radio ? 'getuserdramas' : 'getusersubscriptions') + '?s=&order=0&page=' + page
      : 'person/getuseralbum?type=' + (kind === 'userCreatedId' ? 0 : 1) + '&p=' + page
    const r = await pull('https://www.missevan.com/' + route + '&user_id=' + id + '&page_size=30')
    if (r.success === false) throw Error('restricted')
    const list = asRows(field(r, 'info', 'Datas'))
    const result = tiles(source, drama ? 'radio' : 'playlist', list, (t) => [
      t.id,
      t.title || t.name,
      t.username,
      t.front_cover || t.cover
    ])
    return playlistPage(result, page, field(r, 'info', 'pagination', 'count'), list.length)
  }
  if (source === 'XM') {
    const data = obj(
      (
        await pull(
          'https://www.ximalaya.com/revision/user/' +
            (radio ? 'pub' : 'sub') +
            '?uid=' +
            id +
            '&page=' +
            page +
            '&pageSize=30&keyWord='
        )
      ).data
    )
    if (data.riskLevel) throw Error('restricted')
    return tiles(source, 'radio', radio ? data.albumList : data.albumsInfo, (t) => [
      t.id,
      t.title,
      t.anchorNickName || obj(t.anchor).anchorNickName,
      t.coverPath
    ])
  }
  if (source === 'DT') return dtProfile('albums', id, page, signal)
  if (source === 'DB') {
    const { load } = await import('cheerio')
    const $ = load(
      await body(
        'https://' +
          (radio ? 'movie' : 'music') +
          '.douban.com/people/' +
          id +
          '/collect?start=' +
          (page - 1) * 15,
        signal
      )
    )
    if (!$('.grid-view').length) throw Error('restricted')
    const rows = $('.grid-view .item')
      .toArray()
      .map((el) => ({
        link: $(el).find('a[href*="subject/"]').first().attr('href'),
        title: $(el).find('.title').text(),
        image: $(el).find('img').attr('src')
      }))
    return tiles(source, radio ? 'radio' : 'album', rows, (t) => [
      String(t.link).match(/subject\/(\d+)\//)?.[1],
      t.title,
      '',
      t.image
    ])
  }
  throw Error('source')
}
