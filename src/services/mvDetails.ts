import type { Local } from '../shared/model'
import { get, picture, qqRequest, type Row } from './catalogue'
import { checkAccess, NotAvailable, type Purpose } from './mediaSources'
import { clean, credits, kugouAuthors, names, obj } from './remote'
import { videoFromSong } from './mvBinding'

export async function ncMvInfo(id: string, signal: AbortSignal) {
  if (!/^[1-9]\d{0,19}$/.test(id)) throw Error('id')
  const reply = await get('https://music.163.com/api/mv/detail?id=' + id + '&type=mp4', signal)
  if ([301, 401, 403, 405].includes(Number(reply.code))) throw Error('restricted')
  if (reply.code !== 200) throw Error('schema')
  const video = obj(reply.data)
  if (String(video.id) !== id) throw Error('schema id')
  return video
}
export async function qqMvInfo(id: string, signal: AbortSignal) {
  if (!/^[a-zA-Z0-9]{5,32}$/.test(id)) throw Error('id')
  const videos = await qqRequest(
    'video.VideoDataServer',
    'get_video_info_batch',
    {
      vidlist: [id],
      required: ['vid', 'type', 'cover_pic', 'duration', 'singers', 'name', 'playcnt', 'pubdate']
    },
    signal
  )
  const video = obj(videos[id])
  if (video.vid != null && video.vid !== id) throw Error('schema id')
  return video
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
      plays = data.history_heat
      break
    }
    case 'KW': {
      const response = await get(
        'https://wapi.kuwo.cn/api/www/music/musicInfo?mid=' + id + '&httpsStatus=1',
        signal
      )
      data = obj(response.data)
      if (Number(response.code) !== 200 || clean(data.rid) !== id || Number(data.hasmv) !== 1)
        throw new NotAvailable()
      const rights = obj(data.mvpayinfo)
      if (Number(rights.play) || (purpose === 'download' && Number(rights.down))) throw new NotAvailable()
      if (Number(rights.down)) video.remote.payDown = 1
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
  checkAccess(data, purpose)
  if (data.freeTrialInfo || data.trialInfo || Number(data.fee) || Number(data.isPayPlay))
    throw new NotAvailable()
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
    playCount:
      plays != null && Number.isSafeInteger(Number(plays)) && Number(plays) >= 0 ? Number(plays) : undefined
  })
  return video
}
