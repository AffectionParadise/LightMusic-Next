import { sodaArtist } from './sodaArtist'
import JSON5 from 'json5'
import {
  tiles,
  tracks,
  asRows,
  kwSong,
  metadata,
  get,
  qqRequest,
  type Results,
  type Row
} from './catalogue'
import { body, obj, field, remoteTrack } from './remote'
import { profileTabs } from '../shared/profiles'

export async function profile(
  source: string,
  kind: string,
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (!profileTabs(source, kind).length || !/^[\w-]{1,120}$/.test(id)) throw Error('source')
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
    const route = radio
      ? 'djradio/get/byuser?userId=' + id
      : albums
        ? 'artist/albums/' + id + '?total=true' + slice
        : 'artist/mvs?artistId=' + id + slice
    const data = await pull('https://music.163.com/api/' + route)
    if (data.code !== 200) throw Error('restricted')
    if (radio)
      return tiles(source, 'radio', data.djRadios, (t) => [t.id, t.name, obj(t.dj).nickname, t.picUrl])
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
    const created = kind === 'userId',
      album = kind === 'userAlbumsId'
    const path = created
      ? 'rsc/fcgi-bin/fcg_user_created_diss?hostUin=0&hostuin=' +
        id +
        '&sin=' +
        offset +
        '&size=30&loginUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0'
      : 'fav/fcgi-bin/fcg_get_profile_order_asset.fcg?ct=20&cid=205360956&userid=' +
        id +
        '&reqtype=' +
        (album ? 2 : 3) +
        '&sin=' +
        offset +
        '&ein=' +
        (offset + size - (album ? 1 : 0))
    const r = await pull('https://c.y.qq.com/' + path + '&format=json')
    if (r.code !== 0) throw Error('restricted')
    const data = obj(r.data)
    if (album)
      return tiles(source, 'album', data.albumlist, (t) => [
        t.albummid,
        t.albumname,
        t.singername,
        'https://y.gtimg.cn/music/photo_new/T002R300x300M000' + t.albummid + '.jpg'
      ])
    return tiles(source, 'playlist', created ? data.disslist : data.cdlist, (t) => [
      t.tid || t.dissid,
      t.diss_name || t.dissname,
      t.nickname,
      t.diss_cover || t.logo
    ])
  }
  if (source === 'KG') {
    const url = albums
      ? 'https://mobiles.kugou.com/api/v3/singer/album?singerid='
      : 'https://openapicdn.kugou.com/kmr/v1/author/videos?is_fanmade=&tag_idx=&author_id='
    const result = await pull(url + id + '&page=' + page + '&pagesize=30')
    if (result.status === 0) throw Error(result.error_code === 20006 ? 'restricted' : 'schema')
    const data = result.data
    if (albums)
      return tiles(source, 'album', obj(data).info, (t) => [
        t.albumid,
        t.albumname,
        t.publishtime,
        t.imgurl
      ])
    return video(data, (t) => [
      t.mkv_qhd_hash,
      t.video_name,
      t.author_name,
      Number(t.timelength) / 1000,
      t.hdpic
    ])
  }
  if (source === 'KW') {
    if (!/^\d+$/.test(id)) throw Error('id')
    const url =
      'https://search.kuwo.cn/r.s?encoding=utf8&rformat=json&pn=' +
      (page - 1) +
      '&rn=30&ft=' +
      (albums ? 'album' : 'music&hasmv=1') +
      '&artistid=' +
      id
    const response = obj(JSON5.parse(await body(url, signal)))
    const matches = (row: Row) =>
      [row.artistid, row.ARTISTID, row.allartistid].some((value) =>
        String(value ?? '')
          .split(/\D+/)
          .includes(id)
      )
    if (albums)
      return tiles(source, 'album', asRows(response.albumlist).filter(matches), (t) => [
        t.albumid,
        t.name || t.album,
        t.artist,
        t.pic
      ])
    return tracks(asRows(response.abslist).filter(matches), (t) => kwSong(t, true))
  }
  if (source === 'QS' && albums) {
    const { rows, more } = await sodaArtist(id, page, true, signal)
    return { ...tiles('QS', 'album', rows, (t) => [t.id, t.name || t.title, t.artists, '']), more }
  }
  if (source === 'MG') {
    const r = await pull(
      'https://app.c.nf.migu.cn/pc/bmw/singer/album/v1.0?singerId=' + id + '&pageNo=' + page
    )
    return tiles(source, 'album', field(r, 'data', 'contents'), (t) => [
      t.resId || t.albumId,
      t.txt || t.title,
      t.txt2 || t.singer,
      t.img
    ])
  }
  if (source === 'ME') {
    const drama = radio || kind === 'userSubscriptionsId'
    const route = drama
      ? 'dramaapi/' + (radio ? 'getuserdramas' : 'getusersubscriptions') + '?s=&order=0&page=' + page
      : 'person/getuseralbum?type=' + (kind === 'userCreatedId' ? 0 : 1) + '&p=' + page
    const r = await pull('https://www.missevan.com/' + route + '&user_id=' + id + '&page_size=30')
    if (r.success === false) throw Error('restricted')
    return tiles(source, drama ? 'radio' : 'playlist', field(r, 'info', 'Datas'), (t) => [
      t.id,
      t.title || t.name,
      t.username,
      t.front_cover || t.cover
    ])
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
  if (source === 'DT') {
    const data = await pull(
      'https://www.duitang.com/napi/album/list/by_user/?user_id=' + id + '&start=' + offset + '&limit=30'
    )
    return tiles(source, 'album', field(data, 'data', 'object_list'), (t) => [
      t.id,
      t.name,
      obj(t.user).username,
      Array.isArray(t.covers) ? obj(t.covers[0]).path || t.covers[0] : undefined
    ])
  }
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
