import {
  allowed,
  checkLength,
  fullAccess,
  videoRendition,
  checkVideoAccess,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { videoCatalogueHint, offFlag } from '../../../shared/access'
import { type Local } from '../../../shared/model'
import { obj, mediaRows } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

async function yinyuetai(song: Local, id: string, signal: AbortSignal, quality: number, purpose: Purpose) {
  allowed(song.video && /^\d{1,24}$/.test(id))
  const data = obj((await get('https://video-api.yinyuetai.com/video/get?id=' + id, signal)).data)
  const clip = obj(data.fullClip)
  checkVideoAccess(data, purpose)
  fullAccess(data, purpose)
  if (videoCatalogueHint(song)) allowed([data.isVip, clip.isVip].some(offFlag))
  checkVideoAccess(clip, purpose)
  fullAccess(clip, 'play')
  checkLength(song, clip.duration)
  const choices = mediaRows(clip.urls)
    .filter((t) => {
      const type = Number(t.streamType)
      return t.url && Number.isInteger(type) && type >= 0 && (quality >= 1080 || type > 1)
    })
    .sort((a, b) => Number(a.streamType) - Number(b.streamType))
  return videoRendition(choices, purpose, (row) => validatedUrl(row.url))
}

export async function media({ song, id, purpose, quality, signal }: PlaybackRequest) {
  return yinyuetai(song, id, signal, quality, purpose)
}
