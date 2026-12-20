import { canRetry, budget } from '../integrations/neteaseRead'
import { mvBinding } from './mvBinding'
import { ncMvInfo, qqMvInfo } from './mvDetails'
import { validSongVideoId } from '../../shared/related'
import { asRows, get, metadata, qqRequest, tracks, type Results, type Row } from '../catalogue/catalogue'
import { ncEapi, ncWeapi } from '../integrations/neteaseApi'
import { clean, credits, obj, remoteTrack, rowsOf } from './remote'

export async function qqSongDetail(id: string, signal: AbortSignal) {
  if (!validSongVideoId('QQ', id)) throw Error('id')
  const detail = await qqRequest(
    'music.pf_song_detail_svr',
    'get_song_detail_yqq',
    { song_mid: id },
    signal
  )
  const track = obj(detail.track_info)
  const songid = Number(track.id)
  if (!Number.isSafeInteger(songid) || songid <= 0 || (track.mid != null && track.mid !== id))
    throw Error('schema')
  return { songid, track }
}

function qqMv(t: Row) {
  const singers = t.singers || t.singer
  if (!/^[a-zA-Z0-9]{5,32}$/.test(String(t.vid || ''))) return []
  return metadata(
    remoteTrack('QQ', t.vid, t.title || t.name, singers || t.uploader_nick, 'MV', t.duration, true),
    t.picurl || t.cover_pic,
    { credits: credits(singers, 'mid'), playCount: t.playcnt, pubTime: t.pubdate }
  )
}

// QQ's per-song feed can be empty even when the track explicitly lists an official MV.
async function qqVideos(id: string, signal: AbortSignal) {
  const { songid, track } = await qqSongDetail(id, signal)
  const data = await qqRequest(
    'MvService.MvInfoProServer',
    'GetSongRelatedMv',
    { songid, songtype: 1, lastmvid: 0, num: 10 },
    signal
  )
  const list = asRows(data.list).slice(0, 10)
  const related = tracks(list, qqMv)
  if (related.songs.length) return related
  const mv = obj(track.mv)
  const vid = mvBinding('QQ', track)
  if (!vid) return { items: [], songs: [] }
  const video = await qqMvInfo(vid, signal)
  return tracks(
    [
      {
        ...video,
        vid,
        title: video.name || mv.title || mv.name || track.title || track.name,
        singer: track.singer
      }
    ],
    qqMv
  )
}

function mlog(feed: Row) {
  const resource = obj(feed.resource)
  const b = obj(resource.mlogBaseData)
  const uploader = obj(resource.userProfile)
  const id = String(b.id || '')
  if (!/^[\w-]{1,110}$/.test(id)) return []
  return metadata(
    remoteTrack(
      'NC',
      id,
      clean(b.originalTitle) || b.text,
      uploader.nickname,
      'MV',
      Number(b.duration) / 1000,
      true
    ),
    b.coverUrl,
    {
      mlogId: id,
      videoType: 2,
      credits: credits([{ id: uploader.userId, name: uploader.nickname }]),
      playCount: obj(resource.mlogExtVO).playCount,
      pubTime: b.pubTime
    }
  )
}

async function officialNcMv(id: string, signal: AbortSignal) {
  const query = encodeURIComponent(JSON.stringify([{ id }]))
  const info = await get('https://music.163.com/api/v3/song/detail?c=' + query, signal)
  if (info.code !== 200) throw Error('schema')
  const song = asRows(info.songs).find((t) => String(t.id) === id)
  const mv = song && mvBinding('NC', song)
  if (!song || !mv) return []
  const video = await ncMvInfo(mv, signal)
  const artists = video.artists || song.ar
  return metadata(
    remoteTrack(
      'NC',
      mv,
      video.name || song.name,
      video.artistName || artists,
      'MV',
      Number(video.duration) / 1000,
      true
    ),
    video.cover,
    {
      videoType: 0,
      credits: credits(artists),
      pubTime: video.publishTime,
      playCount: video.playCount
    }
  )
}

export async function songVideos(
  source: string,
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (!validSongVideoId(source, id)) throw Error('id')
  if (source === 'QQ') {
    if (page !== 1) return { songs: [], items: [], more: false }
    const result = await qqVideos(id, signal)
    return { ...result, total: result.songs.length, more: false }
  }
  const data = await ncEapi(
    '/api/mlog/rcmd/feed/list',
    { id: '0', type: 2, rcmdType: 20, limit: 500, extInfo: "{'songId':'" + id + "'}" },
    budget(signal, 3300)
  ).then(reply => {
    if (reply.code !== 200) throw Error('schema ' + reply.code)
    return reply
  }).catch(error => {
    if (!canRetry(error, signal)) throw error
    return undefined
  })
  const feeds = data ? asRows(obj(data.data).feeds).slice(0, 500) : []
  const clips = feeds.flatMap(mlog)
  const list = clips.length ? clips : await officialNcMv(id, signal)
  const unique = [...new Map(list.map((t) => [t.id, t])).values()]
  return {
    items: [],
    songs: unique.slice((page - 1) * 30, page * 30),
    total: unique.length,
    more: page * 30 < unique.length
  }
}

export async function ncRelatedClips(key: string, signal: AbortSignal) {
  const mlog = key.startsWith('mlog_')
  const id = key.replace(/^(mlog|clip)_/, '')
  if (!id) throw Error('id')
  const vid = mlog
    ? String((await ncWeapi('mlog/video/convert/id', { mlogId: id }, signal)).data || '')
    : id
  if (!/^[\w-]{1,120}$/.test(vid)) throw Error('schema')
  const response = await ncWeapi(
    'cloudvideo/v1/allvideo/rcmd',
    { id: vid, type: /^\d+$/.test(vid) ? 0 : 1 },
    signal
  )
  return tracks(response.data, (t) => {
    const other = String(t.vid || '')
    if (!/^[\w-]{1,110}$/.test(other) || other === vid) return []
    const authors = rowsOf(t.creator || t.creators).map((c) => ({
      id: c.userId || c.id,
      name: c.userName || c.nickname || c.name
    }))
    return metadata(
      remoteTrack('NC', other, t.title, authors, 'MV', Number(t.durationms) / 1000, true),
      t.coverUrl,
      { videoType: 1, credits: credits(authors), playCount: t.playTime }
    )
  })
}
