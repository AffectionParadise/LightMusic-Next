import type { Local } from '../../shared/model'
import { mediaRows, obj, remoteTrack } from './remote'

type Row = Record<string, unknown>
function value(raw: unknown) {
  return typeof raw === 'string' || (typeof raw === 'number' && Number.isSafeInteger(raw))
    ? String(raw)
    : ''
}

// Use only an explicit music-video reference, never an audio hash, a title match or an image.
export function mvBinding(source: string | undefined, raw: Row, id?: string): string | undefined {
  if (source === 'MG') {
    const mv = value(raw.mvId)
    return /^[1-9]\d{17}$/.test(mv) ? mv : undefined
  }
  if (source === 'NC') {
    return [raw.mvId, raw.mv, raw.mvid].map(value).find((mv) => /^[1-9]\d{0,19}$/.test(mv))
  }
  if (source === 'KG') {
    const candidates = [
      raw.mvId,
      ...mediaRows(raw.mvdata).map((row) => row.hash),
      raw.MvHash,
      raw.mvhash,
      raw.mv_hash,
      raw.video_hash,
      obj(raw.landscape_mv).video_hash
    ]
    return candidates
      .map(value)
      .find((x) => /^[a-f0-9]{32}$/i.test(x) && !/^0+$/.test(x))
      ?.toLowerCase()
  }
  if (source === 'QQ') {
    return [raw.mvId, obj(raw.mv).vid, raw.vid]
      .map(value)
      .find((mv) => /^[a-zA-Z0-9]{5,32}$/.test(mv) && !/^0+$/.test(mv))
  }
  if (source === 'KW') {
    const song = id || value(raw.id)
    if (!/^[1-9]\d{0,19}$/.test(song)) return
    if (raw.mvId != null && !/^0*$/.test(value(raw.mvId)))
      return value(raw.mvId) === song ? song : undefined
    if (
      [raw.MVFLAG, raw.hasmv, raw.mp4sig1].some((flag) => flag === true || /^[1-9]\d*$/.test(value(flag)))
    )
      return song
  }
}

export function boundMv(song: Local) {
  if (!song.remote || song.path || song.video || song.remote.suggestion || song.remote.programId) return
  return mvBinding(song.source, song.remote)
}

export function videoFromSong(song: Local): Local | undefined {
  const id = boundMv(song)
  if (!id || !song.source) return
  const video = remoteTrack(song.source, id, song.title, song.artist, 'MV', 0, true)[0]
  if (!video?.remote) return
  // The recording's duration, format, permissions and media address are not the video's.
  if (song.source === 'KG') video.remote.hash = id
  if (Array.isArray(song.remote?.credits)) video.remote.credits = song.remote.credits
  return video
}
