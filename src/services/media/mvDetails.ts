import { sourceAdapter } from '../sources/registry'
import { kugouVideoPlays, playCount } from '../../shared/playCount'
import { deniesDownload } from '../../shared/access'
import type { Local } from '../../shared/model'
import { get, picture, qqRequest, type Row } from '../catalogue/catalogue'
import { checkVideoAccess, NotAvailable, type Purpose } from './mediaSources'
import { clean, credits, kugouAuthors, names, obj } from './remote'
import { ncRead, canRetry, budget } from '../integrations/neteaseRead'
import { videoFromSong } from './mvBinding'

export async function ncMvInfo(id: string, signal: AbortSignal) {
  if (!/^[1-9]\d{0,19}$/.test(id)) throw Error('id')
  try {
    const reply = await ncRead('mv/detail?id=' + id + '&type=mp4', budget(signal))
    const video = obj(reply.data)
    if (video.id == null) throw Error('schema')
    if (String(video.id) !== id) throw Error('schema id')
    return video
  } catch (error) {
    if (!canRetry(error, signal)) throw error
    const video = obj((await ncRead('v1/mv/detail?id=' + id, signal)).data)
    if (String(video.id) !== id) throw Error('schema id')
    // V1 brs are descriptors, never a mapping of playable URLs.
    delete video.brs
    return video
  }
}
export async function qqMvInfo(id: string, signal: AbortSignal) {
  if (!/^[a-zA-Z0-9]{5,32}$/.test(id)) throw Error('id')
  const videos = await qqMvBatch([id], signal)
  const video = obj(videos[id])
  if (video.vid != null && video.vid !== id) throw Error('schema id')
  return video
}

export async function qqMvBatch(ids: string[], signal: AbortSignal) {
  if (!ids.length || ids.length > 30 || !ids.every((id) => /^[a-zA-Z0-9]{5,32}$/.test(id)))
    throw Error('id')
  return qqRequest(
    'video.VideoDataServer',
    'get_video_info_batch',
    {
      vidlist: ids,
      required: [
        'vid',
        'type',
        'cover_pic',
        'duration',
        'singers',
        'name',
        'playcnt',
        'pubdate',
        'related_songs'
      ]
    },
    signal
  )
}

export function videoDate(raw: unknown) {
  const value = clean(raw)
  if (/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(value)) return value.slice(0, 10)
  if (!/^\d{10}(?:\d{3})?$/.test(value)) return
  const time = Number(value) * (value.length === 10 ? 1000 : 1)
  return new Date(time + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

// Keep just display metadata and the stable MV identifier. Media resolution and
// its access checks still run independently for playback and each download.
export async function linkedVideo(song: Local, purpose: Purpose, signal: AbortSignal) {
  signal.throwIfAborted()
  const video = videoFromSong(song)
  if (!video?.remote) throw new NotAvailable()
  const detail = sourceAdapter(video.source)?.linkedVideo
  if (detail) return detail(video, purpose, signal)
  const id = String(video.remote.id)
  let data: Row,
    title: unknown,
    artist: unknown,
    cover: unknown,
    published: unknown,
    plays: unknown,
    duration: number
  let authors: unknown
  switch (video.source) {
    case 'NC': {
      data = await ncMvInfo(id, signal)
      title = data.name
      artist = data.artistName || data.artists
      authors = credits(data.artists)
      cover = data.cover
      duration = Number(data.duration) / 1000
      published = data.publishTime
      plays = data.playCount
      video.remote.videoType = 0
      break
    }
    case 'QQ': {
      data = await qqMvInfo(id, signal)
      if (!Object.keys(data).length) throw new NotAvailable()
      title = data.name || data.title
      artist = data.singers
      authors = credits(data.singers, 'mid')
      cover = data.cover_pic
      duration = Number(data.duration)
      published = data.pubdate
      plays = data.playcnt
      break
    }
    case 'KG': {
      const response = await get(
        'https://mobiles.kugou.com/api/v3/mv/detail?area_code=1&plat=0&mvhash=' + id,
        signal
      )
      data = obj(obj(response.data).info)
      if (Number(response.status) !== 1 || clean(data.hash).toLowerCase() !== id) throw new NotAvailable()
      const parts = clean(data.filename).split(' - ')
      const by = parts.length > 1 ? parts.shift() : ''
      title = data.videoname || parts.join(' - ')
      authors = kugouAuthors(data.authors)
      artist = data.singername || by || authors
      cover = clean(data.imgurl).replace('/{size}', '')
      duration = Number(data.mv_timelength) / 1000
      published = data.update
      plays = kugouVideoPlays(data)
      break
    }
    case 'KW': {
      const response = await get(
        'https://wapi.kuwo.cn/api/www/music/musicInfo?mid=' + id + '&httpsStatus=1',
        signal
      )
      data = obj(response.data)
      if (Number(response.code) !== 200 || response.success === false || clean(data.rid) !== id)
        throw new NotAvailable()
      // hasmv describes the catalogue. An explicit association may be newer.
      // Only a successful playUrl for this exact song can supply the video.
      const rights = obj(data.mvpayinfo)
      // musicInfo can mark play=1 even when the MV playUrl endpoint serves the full video.
      // Let that endpoint decide playback. Keep the stricter rule for both download entry points.
      const play = Number(rights.play ?? 0)
      if (play !== 0 && play !== 1) throw new NotAvailable()
      if (Number(data.hasmv) !== 1 || play || Number(rights.down)) {
        if (purpose === 'download') throw new NotAvailable('video-download')
        video.remote.payDown = 1
      }
      title = data.name
      artist = clean(data.artist).replace(/&/g, '、')
      authors = clean(data.artist)
        .split('&')
        .map((name, i) => ({ name, id: clean(data.artistid).split(/[,&]/)[i] }))
      cover = data.pic
      duration = Number(data.duration)
      published = data.releaseDate
      plays = data.mvPlayCnt
      // The top-level payInfo and isListenFee refer to the audio recording.
      data = rights
      break
    }
    default:
      throw new NotAvailable()
  }
  signal.throwIfAborted()
  checkVideoAccess(data, purpose)
  // A video opened for playback can later be downloaded from the queue.
  if (deniesDownload(data)) video.remote.noDownload = true
  video.title = clean(title).slice(0, 512) || video.title
  video.artist = names(artist).slice(0, 512) || video.artist
  if (duration > 0 && Number.isFinite(duration)) video.duration = duration
  if (Array.isArray(authors) && authors.length) video.remote.credits = authors
  Object.assign(video.remote, {
    name: video.title,
    artist: video.artist,
    duration: video.duration,
    albumThumbUrl: picture(cover),
    pubTime: videoDate(published),
    playCount: playCount(plays)
  })
  return video
}
