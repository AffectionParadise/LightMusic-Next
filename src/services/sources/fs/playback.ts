import {
  allowed,
  checkAudioAccess,
  checkVideoAccess,
  videoRendition,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl
} from '../../media/mediaPolicy'
import { type Link, type PlaybackRequest } from '../contract'
import { body, obj, mediaRows } from '../../media/remote'
import { get } from '../../catalogue/catalogue'
import { explicitDownload } from '../../../shared/access'
import { fiveSingUrls, musicdlMedia } from '../../integrations/musicdl'
import { offerFiveSing } from '../../media/fiveSingUpgrade'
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

// 网页响应含数字 songKind，作者禁用下载的上传作品也能获得播放地址。
async function checkWebDownload(kind: string, id: string, songKind: unknown, signal: AbortSignal) {
  const type = kind === 'yc' ? 1 : kind === 'fc' ? 2 : kind === 'bz' ? 3 : 0
  if (!type || String(songKind) !== String(type)) throw new NotAvailable('audio-download')
  const html = await body('https://5sing.kugou.com/' + kind + '/' + id + '.html', signal)
  const { load } = await import('cheerio')
  signal.throwIfAborted()
  const $ = load(html)
  const button = $('#func_Down')
  const setting = $('li > em').filter((_, el) => /^下载设置[：:]$/.test($(el).text().trim()))
  if (
    button.attr('data-songid') !== id ||
    button.attr('data-songtype') !== String(type) ||
    setting.length !== 1 ||
    !/^下载设置[：:]\s*(?:免费|允许)下载$/.test(setting.parent().text().trim())
  )
    throw new NotAvailable('audio-download')
  const right = await get(
    'https://5sservice.kugou.com/song/getPermission?songId=' + id + '&songType=' + type,
    signal
  )
  const detail = obj(right.data)
  checkAudioAccess('download', right, detail)
  if (
    right.success !== true ||
    (detail.songId != null && String(detail.songId) !== id) ||
    (detail.songType != null && Number(detail.songType) !== type) ||
    (![1007, 1008].includes(Number(right.code)) && !explicitDownload(right, detail))
  )
    throw new NotAvailable('audio-download')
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
  const data = obj(reply.data)
  allowed(
    [data.songId, data.songid].every((value) => value == null || String(value) === key) &&
      [data.songType, data.songtype].every((value) => value == null || String(value).toLowerCase() === kind)
  )
  checkAudioAccess(purpose, reply, data)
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
  if (purpose === 'download' && data.songKind != null) {
    await checkWebDownload(kind, key, data.songKind, signal)
  }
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
  const link: Link = { url, backups, format: '' }
  if (quality >= 320000 && (data.squrl || data.squrl_backup)) {
    const hq = [data.hqurl, data.hqurl_backup].map(raw => URL.parse(String(raw).replace(/^http:/, 'https:'))?.href)
    const alternatives = backups.filter(candidate => hq.includes(candidate))
    if (alternatives.length) link.alternateEncoding = alternatives
  }
  if (
    purpose === 'download' &&
    String(data.songId ?? data.songid) === key &&
    String(data.songType ?? data.songtype).toLowerCase() === kind &&
    quality < 320000
  ) {
    // 升级时禁止回退到原先的低档位。
    const tiers = quality < 192000 ? ['sq', 'hq'] : ['sq']
    const links = new Set<string>()
    for (const tier of tiers) {
      for (const raw of [data[tier + 'url'], data[tier + 'url_backup']]) {
        if (typeof raw !== 'string' || !raw) continue
        const file = URL.parse(raw.replace(/^http:/, 'https:'))
        if (file && musicdlMedia('FS', file) && file.href !== url && !backups.includes(file.href))
          links.add(file.href)
      }
    }
    offerFiveSing(link, id, [...links])
  }
  return link
}
