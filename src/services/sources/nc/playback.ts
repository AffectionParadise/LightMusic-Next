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
import { restoreLossless } from './lossless'

export async function link({
  song: t,
  id,
  purpose,
  quality,
  requested,
  confirmChecksum,
  signal
}: PlaybackRequest): Promise<Link | undefined> {
  const client = listener('NC')?.client
  let url: string,
    format = ''
  let enhancement: Link['enhancement']
  if (t.video) {
    if (!/^[\w-]{1,120}$/.test(id)) throw new NotAvailable()
    let resolution = String(quality >= 1080 ? 1080 : quality >= 720 ? 720 : quality >= 480 ? 480 : 240)
    const kind = Number(t.remote?.videoType ?? t.remote?.type)
    const mlog = t.remote?.mlogId || (kind === 2 ? id : undefined)
    if (mlog && !/^[\w-]{1,120}$/.test(String(mlog))) throw new NotAvailable()
    const videoId = mlog
      ? String(
          (await ncWeapi('mlog/video/convert/id', { mlogId: String(mlog) }, signal, client)).data || ''
        )
      : id
    if (!/^[\w-]{1,120}$/.test(videoId)) throw new NotAvailable()
    const clip = !!mlog || kind === 1 || !/^\d+$/.test(videoId)
    // MV 详情将下载分辨率绑定至该身份。mp.pl 仅描述播放，禁止据此推断下载权限。
    const permittedResolution = async () => {
      const detail = await ncWeapi('v1/mv/detail', { id: videoId }, signal, client)
      const mv = obj(detail.data)
      const mp = obj(detail.mp)
      if (
        detail.code !== 200 ||
        String(mv.id) !== videoId ||
        String(mp.id) !== videoId ||
        mp.st !== 0 ||
        mp.unauthorized !== false ||
        !Number.isSafeInteger(mp.dl)
      )
        throw new NotAvailable('video-download')
      if (mp.dl === 0 && Number(mp.pl) > 0) throw new NotAvailable('nc-mv-play-only')
      if (Number(mp.dl) <= 0 || mp.download === false) throw new NotAvailable('video-download')
      for (const row of [detail, mv, mp]) checkVideoAccess(row, 'download')
      const cap = Math.min(Number(resolution), Number(mp.dl))
      const allowed = rowsOf(mv.brs)
        .map((row) => Number(row.br))
        .filter((br) => [240, 480, 720, 1080].includes(br) && br <= cap)
      if (!allowed.length) throw new NotAvailable('video-download')
      return allowed
    }
    const downloadMv = !clip && purpose === 'download'
    let grant = downloadMv && client ? await permittedResolution() : undefined
    if (grant) resolution = String(Math.max(...grant))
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
    if (entry.code != null && Number(entry.code) !== 200) throw new NotAvailable()
    const needsGrant = purpose === 'download' && !explicitDownload(entry) && !explicitDownload(reply)
    if (downloadMv && needsGrant && entry.url && !client && String(entry.id) === videoId)
      grant = await permittedResolution()
    if (grant != null) {
      if (
        String(entry.id) !== videoId ||
        entry.code !== 200 ||
        !entry.url ||
        !grant.includes(Number(entry.r)) ||
        (entry.st != null && entry.st !== 0) ||
        entry.download === false
      )
        throw new NotAvailable('video-download')
    } else if (needsGrant && (entry.url || clip || client)) throw new NotAvailable('video-download')
    if (entry.url) {
      url = validatedUrl(entry.url)
      if (downloadMv && String(entry.id) === videoId) confirmChecksum?.(entry.md5)
    } else {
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
        : {
            ids: "['" + sid + "']",
            level: netEaseLevel(requested),
            encodeType: 'flac',
            immerseType: 'c51'
          },
      signal,
      client?.fetch
    )
    if (client && reply.code !== 200) throw new NotAvailable(download ? 'audio-download' : 'unavailable')
    const details = mediaItem(reply.data, sid)
    if (!details || (client && String(details.id) !== sid)) throw new NotAvailable()
    checkAudioAccess(purpose, reply, details)
    if (purpose === 'download' && Number(details.code) === -110 && !details.url)
      throw new NotAvailable('audio-download')
    // 增强档缺失时，外层成功而指定录音返回空的 404。只在确认为免费空档时继续比较其他版本。
    if (
      typeof requested === 'string' &&
      reply.code === 200 &&
      String(details.id) === sid &&
      details.code === 404 &&
      details.fee === 0 &&
      details.url == null &&
      details.br === 0 &&
      details.size === 0 &&
      !details.message &&
      ![reply, details].some((row) =>
        [row.is_pay, row.needLogin, row.loginRequired, row.playAuth].some(hasTrialMarker)
      )
    )
      throw new EmptyMediaLink()
    const type = String(details.type ?? '').toLowerCase()
    if (
      hasTrialMarker(details.trialInfo) ||
      hasTrialMarker(details.freeTrialInfo) ||
      Number(details.is_pay) ||
      Number(details.code) !== 200
    )
      throw new NotAvailable()
    // 付费档播放响应成功也可能仅允许收听，交付字节前核验当前授权，避免逐首检查队列中的公开曲目。
    if (!client && purpose === 'download' && Number(details.fee) > 0 && !explicitDownload(details)) {
      const data = await ncWeapi('v3/song/detail', { c: JSON.stringify([{ id: sid }]) }, signal)
      const permission = rowsOf(data.privileges).find((row) => String(row.id) === sid)
      if (
        !permission ||
        Number(permission.st) !== 0 ||
        !(Number(permission.dl) > 0) ||
        hasPlaybackBlock(permission)
      )
        throw new NotAvailable('audio-download')
    }
    if (!details.url && !Number(details.fee)) throw new EmptyMediaLink()
    if (String(details.id) === sid && [1, 4, 8].includes(Number(details.fee)))
      checkAudioAddress(purpose, details.url)
    if (typeof details.url !== 'string' || !details.url || !['mp3', 'flac', 'm4a'].includes(type))
      throw new NotAvailable()
    // 只有当前响应明确交付较低档位，才核对这首录音是否另有游客获权的无损版。
    if (
      !client &&
      quality >= 999000 &&
      type !== 'flac' &&
      reply.code === 200 &&
      String(details.id) === sid &&
      details.fee === 0 &&
      ['standard', 'higher', 'exhigh'].includes(String(details.level)) &&
      t.duration > 0
    ) {
      const upgraded = await restoreLossless(sid, t.duration, purpose, signal)
      if (upgraded) {
        confirmChecksum?.(upgraded.md5)
        return { url: upgraded.url, format: 'flac' }
      }
    }
    format = type
    // 仅采用来源返回的档位，实际值可能与请求不同。
    if (details.level === 'sky') enhancement = 'Atmosphere'
    if (details.level === 'jymaster') enhancement = 'Master'
    url = validatedUrl(details.url)
  } else throw new NotAvailable()
  return { url, format, enhancement }
}
