import { request } from '../../search/sourceSearch'
import {
  checkAudioAccess,
  checkAudioAddress,
  hasTrialMarker,
  checkVideoAccess,
  videoRendition,
  mirrors,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl
} from '../../media/mediaPolicy'
import { type Link, type PlaybackRequest } from '../contract'
import { obj, mediaItem, rowsOf } from '../../media/remote'
import { ncEapi, ncWeapi } from '../../integrations/neteaseApi'
import { netEaseLevel } from '../../../shared/quality'
import { listener } from '../../integrations/sourceAccount'
import { explicitDownload, hasPlaybackBlock } from '../../../shared/access'

export async function link({
  song: t,
  id,
  purpose,
  quality,
  requested,
  signal
}: PlaybackRequest): Promise<Link | undefined> {
  const client = listener('NC')?.client
  let url: string,
    format = ''
  let enhancement: Link['enhancement']
  if (t.video) {
    if (!/^[\w-]{1,120}$/.test(id)) throw new NotAvailable()
    const resolution = String(quality >= 1080 ? 1080 : quality >= 720 ? 720 : quality >= 480 ? 480 : 240)
    const kind = Number(t.remote?.videoType ?? t.remote?.type)
    const mlog = t.remote?.mlogId || (kind === 2 ? id : undefined)
    if (mlog && !/^[\w-]{1,120}$/.test(String(mlog))) throw new NotAvailable()
    const videoId = mlog
      ? String((await ncWeapi('mlog/video/convert/id', { mlogId: String(mlog) }, signal, client)).data || '')
      : id
    if (!/^[\w-]{1,120}$/.test(videoId)) throw new NotAvailable()
    const clip = !!mlog || kind === 1 || !/^\d+$/.test(videoId)
    const reply = clip
      ? await ncWeapi('cloudvideo/playurl', { ids: "['" + videoId + "']", resolution }, signal, client)
      : await ncWeapi('song/enhance/play/mv/url', { id: videoId, r: resolution }, signal, client)
    const envelope = clip ? reply.urls : reply.data
    const resolved = mediaItem(envelope, videoId)
    if (!resolved && envelope != null && (!Array.isArray(envelope) || envelope.length))
      throw new NotAvailable()
    const entry = resolved || {}
    checkVideoAccess(reply, purpose)
    checkVideoAccess(entry, purpose)
    const needsGrant = purpose === 'download' && !explicitDownload(entry) && !explicitDownload(reply)
    if (needsGrant && (entry.url || clip || client)) throw new NotAvailable('video-download')
    if (entry.code != null && Number(entry.code) !== 200) throw new NotAvailable()
    if (entry.url) url = validatedUrl(entry.url)
    else {
      if (clip || client) throw new NotAvailable()
      const data = obj(await request('https://music.163.com/api/mv/detail?id=' + id + '&type=mp4', signal))
      const detail = obj(data.data)
      if (
        (data.code != null && Number(data.code) !== 200) ||
        (detail.id != null && String(detail.id) !== id)
      )
        throw new NotAvailable()
      checkVideoAccess(data, purpose)
      checkVideoAccess(detail, purpose)
      if (needsGrant && !explicitDownload(detail) && !explicitDownload(data))
        throw new NotAvailable('video-download')
      const links = obj(detail.brs)
      const choices = Object.entries(links)
        .filter(
          ([size, address]) =>
            Number(size) > 0 && Number(size) <= quality && typeof address === 'string' && address
        )
        .sort(([a], [b]) => Number(b) - Number(a))
        .map(([, address]) => ({ address }))
      url = videoRendition(choices, purpose, (row) => mirrors('NC', [row.address], [], true))
    }
  } else if (/^\d+$/.test(id)) {
    const sid = String(t.remote?.id)
    const download = client && purpose === 'download'
    const reply = await ncEapi(
      download ? '/api/song/enhance/download/url/v1' : '/api/song/enhance/player/url/v1',
      download
        ? { id: sid, level: netEaseLevel(requested), immerseType: 'c51' }
        : { ids: "['" + sid + "']", level: netEaseLevel(requested), encodeType: 'flac', immerseType: 'c51' },
      signal, client?.fetch
    )
    if (client && reply.code !== 200) throw new NotAvailable(download ? 'audio-download' : 'unavailable')
    const details = mediaItem(reply.data, sid)
    if (!details || (client && String(details.id) !== sid)) throw new NotAvailable()
    checkAudioAccess(purpose, reply, details)
    if (purpose === 'download' && Number(details.code) === -110 && !details.url)
      throw new NotAvailable('audio-download')
    const type = String(details.type ?? '').toLowerCase()
    if (
      hasTrialMarker(details.trialInfo) ||
      hasTrialMarker(details.freeTrialInfo) ||
      Number(details.is_pay) ||
      Number(details.code) !== 200
    )
      throw new NotAvailable()
    // A successful player response for a paid tier may allow listening only.
    // Check the current grant before delivering any bytes, not every public track in the queue.
    if (!client && purpose === 'download' && Number(details.fee) > 0 && !explicitDownload(details)) {
      const data = await ncWeapi('v3/song/detail', { c: JSON.stringify([{ id: sid }]) }, signal)
      const permission = rowsOf(data.privileges).find(row => String(row.id) === sid)
      if (!permission || Number(permission.st) !== 0 || !(Number(permission.dl) > 0) || hasPlaybackBlock(permission))
        throw new NotAvailable('audio-download')
    }
    if (!details.url && !Number(details.fee)) throw new EmptyMediaLink()
    if (String(details.id) === sid && [1, 4, 8].includes(Number(details.fee)))
      checkAudioAddress(purpose, details.url)
    if (typeof details.url !== 'string' || !details.url || !['mp3', 'flac', 'm4a'].includes(type))
      throw new NotAvailable()
    format = type
    // Use only the level returned by the provider. It can differ from requested.
    if (details.level === 'sky') enhancement = 'Atmosphere'
    if (details.level === 'jymaster') enhancement = 'Master'
    url = validatedUrl(details.url)
  } else throw new NotAvailable()
  return { url, format, enhancement }
}
