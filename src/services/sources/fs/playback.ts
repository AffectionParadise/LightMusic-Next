import {
  allowed,
  checkAccess,
  checkVideoAccess,
  videoRendition,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl
} from '../../media/mediaPolicy'
import { type Link, type PlaybackRequest } from '../contract'
import { obj, mediaRows } from '../../media/remote'
import { fiveSingUrls, musicdlMedia } from '../../integrations/musicdl'
import { fiveSingSound, fiveSingVideo } from '../../integrations/fiveSingApi'

export async function media({ song, id, purpose, quality, signal }: PlaybackRequest) {
  allowed(song.video && /^\d+$/.test(id))
  const data = await fiveSingVideo(id, signal)
  checkVideoAccess(data, purpose)
  const levels: Record<string, number> = { 超清: 720, 高清: 480, 标清: 0 }
  const urls = mediaRows(data.data)
    .filter((t) => t.url && levels[String(t.title)] <= quality)
    .sort((a, b) => levels[String(b.title)] - levels[String(a.title)])
  return videoRendition(urls, purpose, (row) => validatedUrl(row.url))
}

export async function link({
  song: t,
  id,
  purpose,
  quality,
  signal,
  confirmRecording,
  backups
}: PlaybackRequest): Promise<Link | undefined> {
  if (t.video || !/^[a-z]+_\d+$/i.test(id)) return
  const [kind, key] = id.split('_')
  const reply = await fiveSingSound(kind, key, signal)
  if (reply.success === false || (reply.code != null && ![0, 200, 1000].includes(Number(reply.code))))
    throw new NotAvailable()
  checkAccess(reply, purpose)
  const data = obj(reply.data)
  checkAccess(data, purpose)
  allowed(
    [data.songId, data.songid].every((value) => value == null || String(value) === key) &&
      [data.songType, data.songtype].every((value) => value == null || String(value).toLowerCase() === kind)
  )
  if (
    Number(data.isvip) ||
    Number(data.ispay) ||
    Number(data.isTrial) ||
    Number(data.isPreview) ||
    Number(data.needPay) ||
    Number(data.isEncrypted) ||
    (purpose === 'download' &&
      (Number(data.canDownload) === 0 || Number(data.allowDownload) === 0 || Number(data.payDown)))
  )
    throw new NotAvailable()
  const choices = fiveSingUrls(data, quality)
  const primary = choices.find(Boolean)
  if (!primary) throw new EmptyMediaLink()
  const url = validatedUrl(primary)
  for (const raw of choices) {
    if (!raw || raw === primary) continue
    const mirror = URL.parse(String(raw).replace(/^http:/, 'https:'))
    if (mirror && musicdlMedia('FS', mirror) && !backups.includes(mirror.href)) backups.push(mirror.href)
  }
  if (purpose === 'play' && String(data.songId ?? data.id) === key)
    confirmRecording?.(t.duration, reply, data)
  return { url, backups, format: '' }
}
