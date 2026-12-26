import {
  allowed,
  NotAvailable,
  checkLength,
  fullAccess,
  videoRendition,
  checkVideoAccess,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { videoCatalogueHint, offFlag, setFlag } from '../../../shared/access'
import { type Local } from '../../../shared/model'
import { obj, mediaRows } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

// The public fullClip also includes an "MP3播放地址" with an .mp4 suffix
// and sometimes a separate excerpt. Neither is a lower resolution video.
export function videoChoices(urls: unknown, quality: number) {
  const videos = mediaRows(urls).filter((row) => {
    const type = String(row.streamType)
    return (
      typeof row.url === 'string' &&
      !!row.url.trim() &&
      /^[0-9]+$/.test(type) &&
      Number(type) !== 5 &&
      !/mp3|音频|纯音|audio|剪辑版/i.test(String(row.display)) &&
      !/\.mp3(?:$|[?#])/i.test(row.url)
    )
  })
  if (!videos.length) throw new NotAvailable('video-address')
  const choices = videos
    .filter((row) => quality >= 1080 || Number(row.streamType) > 1)
    .sort((a, b) => Number(a.streamType) - Number(b.streamType))
  if (!choices.length) throw new NotAvailable('yy-quality')
  return choices
}

async function yinyuetai(song: Local, id: string, signal: AbortSignal, quality: number, purpose: Purpose) {
  allowed(song.video && /^\d{1,24}$/.test(id))
  const reply = await get('https://video-api.yinyuetai.com/video/get?id=' + id, signal)
  allowed(reply.code == null || Number(reply.code) === 0)
  checkVideoAccess(reply, purpose)
  if (reply.data == null) throw new NotAvailable('yy-missing')
  const data = obj(reply.data)
  allowed([data.id, data.videoId].every((v) => v == null || String(v) === id))
  const clip = obj(data.fullClip)
  allowed(clip.videoId == null || String(clip.videoId) === id)
  allowed(!setFlag(data.requirePayment) && !setFlag(clip.requirePayment) && !offFlag(clip.fullVersion))
  checkVideoAccess(data, purpose)
  fullAccess(data, purpose)
  if (videoCatalogueHint(song)) allowed([data.isVip, clip.isVip].some(offFlag))
  checkVideoAccess(clip, purpose)
  fullAccess(clip, 'play')
  checkLength(song, clip.duration)
  const choices = videoChoices(clip.urls, quality)
  return videoRendition(choices, purpose, (row) => validatedUrl(row.url))
}

export async function media({ song, id, purpose, quality, signal }: PlaybackRequest) {
  return yinyuetai(song, id, signal, quality, purpose)
}
