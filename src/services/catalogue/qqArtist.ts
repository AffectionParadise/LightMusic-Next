import { qqMvBatch, videoDate } from '../media/mvDetails'
import { clean, credits, names, obj, remoteTrack, rowsOf } from '../media/remote'
import { artistNames } from '../../shared/displayText'
import {
  asRows,
  metadata,
  picture,
  playlistPage,
  qqCover,
  qqRequest,
  resultCount,
  tiles,
  tracks,
  type Row
} from './catalogue'

export async function artistAlbums(id: string, page: number, signal: AbortSignal, type?: number) {
  const begin = (page - 1) * 30
  const data =
    type == null
      ? await qqRequest(
          'music.web_singer_info_svr',
          'get_singer_album',
          { singermid: id, order: 'time', begin, num: 30, exstatus: 1 },
          signal
        )
      : await qqRequest(
          'music.musichallAlbum.AlbumListServer',
          'GetAlbumList',
          { singerMid: id, order: 0, begin, num: 30, types: [type] },
          signal
        )
  if (data.singerMid != null && data.singerMid !== id) throw Error('schema id')
  const list = asRows(type == null ? data.list : data.albumList)
  const result = tiles('QQ', 'album', list, (t) => [
    t.album_mid || t.albumMid,
    t.album_name || t.albumName,
    t.pub_time || t.publishDate,
    qqCover(t.album_mid || t.albumMid),
    { trackCount: resultCount(t.totalNum) || resultCount(obj(t.latest_song).song_count) || undefined }
  ])
  return playlistPage(result, page, data.total, list.length)
}

export function qqVideoRow(t: Row, extra: Row = {}) {
  // Some search rows reuse a placeholder singerMID across unrelated videos.
  // Trust only IDs paired with a name in the structured singer list.
  const singers = [t.singers, t.singer_list, extra.singers]
    .map(list => credits(list, 'mid'))
    .find(list => list.length)
  const by = singers ?? artistNames(names(t.singers) || names(t.singer_list) || t.singer_name || t.singername)
    .map(name => ({ name, id: '' }))
  return metadata(
    remoteTrack(
      'QQ',
      t.vid || t.v_id,
      t.title || t.mvtitle || t.mv_name || extra.name,
      by,
      'MV',
      t.duration || t.interval || extra.duration,
      true
    ),
    t.picurl || t.mv_pic_url || extra.cover_pic,
    {
      credits: by,
      pubTime: videoDate(t.pubdate || t.publish_date || extra.pubdate),
      playCount: resultCount(t.playcnt ?? t.play_count ?? extra.playcnt)
    }
  )
}

export async function artistVideos(id: string, page: number, signal: AbortSignal, tagid?: number) {
  const module = 'MvService.MvInfoProServer'
  const data = await qqRequest(
    module,
    'GetSingerMvList',
    {
      singermid: id,
      order: 1,
      start: (page - 1) * 30,
      count: 30,
      ...(tagid != null ? { tagid } : {})
    },
    signal
  )
  const list = asRows(data.list)
  const missing = [
    ...new Set(
      list
        .filter((t) => !names(t.singers) && !t.singer_name)
        .map((t) => clean(t.vid))
        .filter((k) => /^[a-z0-9]{5,32}$/i.test(k))
    )
  ].slice(0, 30)
  const task = AbortSignal.any([signal, AbortSignal.timeout(3000)])
  const details = new Map<string, Row>()
  const tags =
    page === 1
      ? qqRequest(module, 'GetSingerMvTag', { singermid: id }, task).catch(() => undefined)
      : undefined
  await Promise.all(
    [0, 10, 20].map(async (start) => {
      const ids = missing.slice(start, start + 10)
      if (!ids.length) return
      const videos = await qqMvBatch(ids, task).catch(() => undefined)
      for (const vid of ids) {
        const video = obj(videos?.[vid])
        if (video.vid === vid) details.set(vid, video)
      }
    })
  )
  const categories = rowsOf((await tags)?.list)
    .slice(0, 30)
    .filter((t) => resultCount(t.id) != null && Number(t.id) <= 9999 && clean(t.name))
    .map((t) => String(t.id) + ' ' + clean(t.name).slice(0, 32))
  signal.throwIfAborted()
  const result = tracks(list, (t) => qqVideoRow(t, details.get(clean(t.vid))))
  return { ...playlistPage(result, page, data.total, list.length), categories }
}

export async function artistPhotos(id: string, signal: AbortSignal) {
  const d = await qqRequest(
    'music.musichallSinger.SingerInfoInter',
    'GetSingerDetail',
    { singer_mids: [id], pic: 1, photos: 1, ex_singer: 1 },
    signal
  )
  const artist = rowsOf(d.singer_list).find((t) => obj(t.basic_info).singer_mid === id)
  if (!artist) throw Error('schema id')
  const photos = rowsOf(artist.photos)
    .slice(0, 120)
    .flatMap((t) => {
      const src = picture(t.big) || picture(t.small)
      return src && src.startsWith('https://y.gtimg.cn/music/photo_new/')
        ? [{ src, title: clean(obj(artist.basic_info).name) }]
        : []
    })
  return { items: [], songs: [], photos, total: photos.length, more: false }
}
