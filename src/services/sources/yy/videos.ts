import { get, metadata, type Row, type Results } from '../../catalogue/catalogue'
import { clean, credits, obj, remoteTrack, rowsOf } from '../../media/remote'
import { offFlag, setFlag } from '../../../shared/access'
import { playCount } from '../../../shared/playCount'
import type { Local } from '../../../shared/model'

const api = 'https://video-api.yinyuetai.com/video/'
const channels = {
  hot: ['7050347093579354112', 1],
  yyKorean: ['6998475633361805312', 2],
  yyCreators: ['7005423896983887872', 2],
  yyLive: ['6998499728862334976', 2]
} as const
export function yyId(value: unknown) {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) return ''
  return /^[1-9]\d{0,23}$/.test(String(value)) ? String(value) : ''
}
export function checkCode(reply: Row) {
  const code = Number(reply.code)
  if (code === 1102) throw Error('restricted YY 1102')
  if ([401, 403, 451].includes(code)) throw Error('restricted')
  if (reply.code != null && code !== 0) throw Error('schema')
}
export async function videoData(path: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const reply = await get(api + path, signal)
  signal.throwIfAborted()
  checkCode(reply)
  if (reply.code == null || reply.data == null) throw Error('schema')
  return reply.data
}
export function videos(list: Row[]) {
  return list.flatMap((r) => {
    const id = yyId(r.id)
    const clip = obj(r.fullClip)
    if (!id || (clip.videoId != null && yyId(clip.videoId) !== id)) return []
    const title = r.title || r.name
    if (typeof title !== 'string') return []
    const artist = credits(r.artists)
    const rows = remoteTrack(
      'YY',
      id,
      title,
      artist.length ? artist : r.allArtistNames || r.artist || r.author,
      'MV',
      clip.duration,
      true
    )
    for (const song of rows) {
      if (setFlag(r.requirePayment) || setFlag(clip.requirePayment) || offFlag(clip.fullVersion))
        song.restricted = true
      if (offFlag(r.canDownload) || offFlag(clip.canDownload)) song.noDownload = true
    }
    return metadata(rows, r.headImg || clip.headImg || clip.cover, {
      credits: artist,
      canDownload: r.canDownload,
      isVip: r.isVip,
      playCount: playCount(r.playNum)
    })
  })
}
function listOf(data: unknown) {
  if (!Array.isArray(data) || data.length > 100) throw Error('schema')
  const list = videos(rowsOf(data))
  if (data.length && !list.length) throw Error('schema')
  return list
}
export async function recommendation(
  code: string,
  page: number,
  signal: AbortSignal,
  size: 20 | 50 | 100 = 20
): Promise<Results> {
  if (!Object.hasOwn(channels, code)) throw Error('id')
  const [channel, detail] = channels[code as keyof typeof channels]
  const data = await videoData(
    'explore/channelVideos?channelId=' +
      channel +
      '&detailType=' +
      detail +
      '&offset=' +
      (page - 1) * size +
      '&size=' +
      size,
    signal
  )
  const songs = listOf(data)
  return { items: [], songs, more: Array.isArray(data) && data.length === size }
}

export async function detail(id: string, signal: AbortSignal) {
  if (!yyId(id)) throw Error('id')
  const data = obj(await videoData('get?id=' + id, signal))
  if (yyId(data.id) !== id) throw Error('schema id')
  const [song] = videos([data])
  if (!song) throw Error('schema')
  return song
}
function firstArtist(song: Local) {
  return rowsOf(song.remote?.credits)
    .map((row) => yyId(row.id))
    .find(Boolean)
}
export async function artistPage(id: string, signal: AbortSignal, cursor = '0', size: 20 | 40 = 40) {
  if (!yyId(id) || (cursor !== '0' && !yyId(cursor))) throw Error('id')
  const data = await videoData('listByArtist?artistId=' + id + '&sinceId=' + cursor + '&size=' + size, signal)
  const list = listOf(data)
  const tail = Array.isArray(data) && data.length === size ? yyId(obj(data.at(-1)).id) : ''
  const songs = list.filter((song) => rowsOf(song.remote?.credits).some((row) => yyId(row.id) === id))
  return { songs, next: tail !== cursor && songs.length ? tail : '' }
}
async function byArtist(id: string, signal: AbortSignal) {
  return (await artistPage(id, signal, '0', 20)).songs
}
export async function related(term: string, signal: AbortSignal): Promise<Results> {
  const id = term.match(/^video\.([1-9]\d{0,23})$/)?.[1]
  if (!id) throw Error('id')
  const artist = firstArtist(await detail(id, signal))
  const songs = artist ? (await byArtist(artist, signal)).filter((song) => song.remote?.id !== id) : []
  return { items: [], songs, more: false }
}

// Called only for the explicit local favorites category. Never send the
// collection, account identifier, playlist title or local file names.
export async function favoriteVideos(
  saved: Iterable<Local>,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  signal.throwIfAborted()
  const seen = new Set<string>()
  const artists = new Set<string>()
  for (const t of saved) {
    if (t.source !== 'YY' || !t.video || !yyId(t.remote?.id)) continue
    seen.add(yyId(t.remote?.id))
    const artist = firstArtist(t)
    if (artist) artists.add(artist)
  }
  const [artist] = [...artists].slice(page - 1, page)
  if (!artist) return { items: [], songs: [], more: false }
  const songs = (await byArtist(artist, signal)).filter((t) => {
    const id = clean(t.remote?.id)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  return { items: [], songs, more: page < artists.size }
}
