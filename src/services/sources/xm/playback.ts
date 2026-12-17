import { publicEpisode } from './podcast'
import { catalogueHint, offFlag } from '../../../shared/access'
import { request } from '../../search/sourceSearch'
import { checkAccess, checkLength, NotAvailable, validatedUrl } from '../../media/mediaPolicy'
import { type Link, type PlaybackRequest } from '../contract'
import { obj, mediaItem } from '../../media/remote'

export async function link({ song, id, purpose, signal }: PlaybackRequest): Promise<Link | undefined> {
  if (!/^\d+$/.test(id)) throw new NotAvailable()
  if (song.remote?.publicFeed) {
    if (purpose !== 'play') throw new NotAvailable('audio-download')
    return publicEpisode(song, id, signal)
  }
  let data: unknown
  try {
    data = await request('https://www.ximalaya.com/revision/play/v1/audio?ptype=1&id=' + id, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (purpose !== 'play' || !(error instanceof Error && /^HTTP (404|410)$/.test(error.message)))
      throw error
    return publicEpisode(song, id, signal)
  }
  const info = mediaItem(obj(data).data, id, 'trackId')
  if (!info) throw new NotAvailable()
  if (info.trackId != null && String(info.trackId) !== id) throw new NotAvailable()
  if (obj(data).ret != null && Number(obj(data).ret) !== 200) throw new NotAvailable()
  checkAccess(info, purpose)
  if (catalogueHint(song) && ![info.isPaid, info.payType].some(offFlag)) throw new NotAvailable()
  if (
    [info.payType, info.isPaid, info.trial, info.isFreePart].some(
      (flag) => flag === 'true' || Number(flag) > 0
    ) ||
    info.freeTrialInfo ||
    info.trialInfo
  )
    throw new NotAvailable()
  checkLength(song, info.duration)
  return { url: validatedUrl(info.src), format: '' }
}
