import { allowed, checkLength, mirrors, checkAccess, type Purpose } from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { onFlag } from '../../../shared/access'
import { videoPart } from '../../../shared/related'
import { type Local } from '../../../shared/model'
import { obj, rowsOf, mediaRows } from '../../media/remote'
import { biliSigned } from '../../search/searchApi'
import { get } from '../../catalogue/catalogue'

async function bilibili(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  backups: string[],
  confirmRecording?: PlaybackRequest['confirmRecording']
) {
  if (!song.video) {
    allowed(/^\d+$/.test(id))
    const r = obj(
      (await get('https://www.bilibili.com/audio/music-service-c/web/url?sid=' + id, signal)).data
    )
    allowed(
      !Number(r.vipType) && !Number(r.limit) && !Number(r.is_pay) && (r.sid == null || String(r.sid) === id)
    )
    if (purpose === 'download') allowed(String(r.sid) === id && Number(r.size) > 0)
    checkAccess(r, purpose)
    if (purpose === 'play' && String(r.sid) === id && Number(r.size) > 0)
      confirmRecording?.(song.duration, r)
    return mirrors('BI', [r.cdns].flat(), backups)
  }
  const part = videoPart(id)
  if (part) id = part.bvid
  allowed(/^BV[a-zA-Z0-9]+$/.test(id))
  const api = 'https://api.bilibili.com/x/'
  const view = await get(api + 'web-interface/view?bvid=' + id, signal)
  const info = obj(view.data)
  allowed(!Number(view.code) && (info.cid || (info.rights && info.bvid === id)))
  checkAccess(info, purpose)
  const rights = obj(info.rights)
  allowed(!Number(rights.pay) && !Number(rights.is_stein_gate) && !Number(rights.is_upower_exclusive))
  if (purpose === 'download') allowed(onFlag(rights.download))
  let pages = rowsOf(info.pages)
  if ((part || !info.cid) && !pages.length) {
    const list = await get(api + 'player/pagelist?bvid=' + id, signal)
    allowed(!Number(list.code))
    pages = rowsOf(list.data)
  }
  if (part) allowed(pages.some((p) => Number(p.page) === part.page && String(p.cid) === part.cid))
  const cid = part?.cid || info.cid || pages[0]?.cid
  allowed(/^[1-9]\d*$/.test(String(cid)))
  const qn = quality >= 1080 ? 116 : quality >= 720 ? 74 : quality >= 480 ? 32 : 16
  const result = await biliSigned('player/playurl', { bvid: id, cid: String(cid), qn: String(qn) }, signal)
  if (result.code != null && Number(result.code) !== 0) throw Error('schema ' + result.code)
  const data = obj(result.data)
  const parts = mediaRows(data.durl)
  allowed(parts.length === 1 && !Number(data.is_preview) && !Number(data.is_pay))
  checkAccess(parts[0], purpose)
  checkLength(song, Number(data.timelength) / 1000)
  const alternatives = parts[0].backup_url || parts[0].backupUrl
  const options = [parts[0].url, alternatives].flat()
  checkAccess(data, purpose)
  return mirrors('BI', options, backups)
}

export async function media({
  song,
  id,
  purpose,
  quality,
  signal,
  backups,
  confirmRecording
}: PlaybackRequest) {
  return bilibili(song, id, signal, quality, purpose, backups, confirmRecording)
}
