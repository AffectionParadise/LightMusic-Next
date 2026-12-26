import {
  checkCatalogue,
  checkVideoAccess,
  allowed,
  checkLength,
  mirrors,
  checkAccess,
  checkAudioAccess,
  checkAudioAddress,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { onFlag } from '../../../shared/access'
import { videoPart } from '../../../shared/related'
import { type BiliDelivery, biliQn } from '../../../shared/bili'
import type { Local } from '../../../shared/model'
import { selectDash } from '../../media/biliDash'
import type { Link } from '../contract'
import { obj, rowsOf, mediaRows } from '../../media/remote'
import { biliSigned } from '../../search/searchApi'
import { listener } from '../../integrations/sourceAccount'
import { biliRequests } from '../../integrations/biliRead'

export async function media(request: PlaybackRequest) {
  const { song, id, signal, purpose, backups, confirmRecording } = request
  if (!song.video) {
    allowed(/^\d+$/.test(id))
    const { get } = biliRequests(listener('BI')?.client)
    const response = await get('https://www.bilibili.com/audio/music-service-c/web/url?sid=' + id, signal)
    allowed(response.code == null || Number(response.code) === 0)
    const r = obj(response.data)
    allowed(Number(r.type) !== -1 && (r.size == null || Number(r.size) > 0))
    allowed(
      !Number(r.vipType) && !Number(r.limit) && !Number(r.is_pay) && (r.sid == null || String(r.sid) === id)
    )
    if (purpose === 'download') allowed(String(r.sid) === id && Number(r.size) > 0)
    checkAudioAccess(purpose, response, r)
    checkAudioAddress(purpose, r.cdns)
    if (purpose === 'play' && String(r.sid) === id && Number(r.size) > 0)
      confirmRecording?.(song.duration, r)
    return mirrors('BI', [r.cdns].flat(), backups)
  }
  const result = await videoLink(request)
  allowed(result)
  return result.url
}

async function context(song: Local, signal: AbortSignal, purpose: Purpose) {
  checkCatalogue(song, purpose)
  allowed(song.source === 'BI' && song.video && !song.path && (purpose !== 'download' || !song.noDownload))
  let id = String(song.remote?.id)
  const part = videoPart(id)
  if (part) id = part.bvid
  allowed(/^BV[a-zA-Z0-9]+$/.test(id))
  const api = 'https://api.bilibili.com/x/'
  const { get, signed } = biliRequests(listener('BI')?.client)
  const view = await get(api + 'web-interface/view?bvid=' + id, signal)
  const info = obj(view.data)
  allowed(
    !Number(view.code) &&
      (info.bvid == null || info.bvid === id) &&
      (info.cid || (info.rights && info.bvid === id))
  )
  allowed(!Number(info.is_upower_exclusive) && !Number(info.is_ugc_pay_preview))
  checkVideoAccess(info, purpose)
  const rights = obj(info.rights)
  allowed(!Number(rights.pay) && !Number(rights.is_stein_gate) && !Number(rights.is_upower_exclusive))
  if (purpose === 'download') {
    checkVideoAccess(rights, purpose)
    allowed(onFlag(rights.download))
    if (song.remote?.biliCatalogueCid != null) {
      allowed(
        !part &&
          info.bvid === id &&
          Number(view.code) === 0 &&
          /^[1-9]\d{0,22}$/.test(String(info.cid)) &&
          String(song.remote.biliCatalogueCid) === String(info.cid)
      )
    }
  }
  let pages = rowsOf(info.pages)
  if ((part || !info.cid || Number(info.videos) > 1) && !pages.length) {
    const list = await get(api + 'player/pagelist?bvid=' + id, signal)
    allowed(!Number(list.code))
    pages = rowsOf(list.data)
  }
  const cid = String(part?.cid || info.cid || pages[0]?.cid)
  allowed(/^[1-9]\d{0,22}$/.test(cid))
  const selected = pages.find((p) => String(p.cid) === cid)
  if (part || pages.length) allowed(selected && (!part || Number(selected.page) === part.page))
  const dimension = obj(selected?.dimension || (String(info.cid) === cid ? info.dimension : undefined))
  const [width, height] = [Number(dimension.width), Number(dimension.height)]
  const sourceSize: [number, number] | undefined =
    valid(width) && valid(height) ? [width, height] : undefined
  const duration = Number(selected?.duration)
  const multi = pages.length > 1 || Number(info.videos) > 1
  const expected = multi && Number.isFinite(duration) && duration > 0 ? { ...song, duration } : song
  return { id, cid, expected, sourceSize, signed }
}
const valid = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 32768

export async function dash(song: Local, quality: number, purpose: Purpose, signal: AbortSignal) {
  const { id, cid, expected, sourceSize, signed } = await context(song, signal, purpose)
  const qn = biliQn(quality)
  const result = await biliSigned(
    'player/wbi/playurl',
    {
      bvid: id,
      cid,
      qn: String(qn),
      fnval: quality >= 2160 ? '144' : '16',
      ...(quality >= 2160 ? { fourk: '1' } : {})
    },
    signal,
    signed
  )
  allowed(result.code == null || Number(result.code) === 0)
  const data = obj(result.data)
  allowed((data.cid == null || String(data.cid) === cid) && (!data.bvid || data.bvid === id))
  checkVideoAccess(data, purpose)
  allowed(!Number(data.is_ugc_pay_preview) && !Number(data.is_preview) && !Number(data.is_drm))
  const seconds = Number(data.timelength) / 1000 || Number(obj(data.dash).duration)
  if (!data.dash) return
  allowed(Number(result.code) === 0)
  checkLength(expected, seconds)
  return selectDash(data, seconds, quality, purpose, sourceSize)
}

export async function videoLink(request: PlaybackRequest): Promise<Link | undefined> {
  const { song, signal, purpose, backups, quality } = request
  if (!song.video) return
  const { id, cid, expected, sourceSize, signed } = await context(song, signal, purpose)
  const qn = quality >= 1080 ? 80 : quality >= 720 ? 64 : quality >= 480 ? 32 : 16
  const result = await biliSigned(
    'player/wbi/playurl',
    { bvid: id, cid, qn: String(qn), fnval: '1' },
    signal,
    signed
  )
  if (result.code != null && Number(result.code) !== 0) throw Error('schema ' + result.code)
  const data = obj(result.data)
  allowed(
    (data.cid == null || String(data.cid) === cid) &&
      (!data.bvid || data.bvid === id) &&
      !Number(data.is_ugc_pay_preview) &&
      !Number(data.is_drm)
  )
  const parts = mediaRows(data.durl)
  allowed(parts.length === 1 && !Number(data.is_preview) && !Number(data.is_pay))
  checkAccess(parts[0], purpose)
  // Validate one CID, not a legacy multi-part aggregate.
  checkLength(expected, Number(data.timelength ?? parts[0].length) / 1000)
  const alternatives = parts[0].backup_url || parts[0].backupUrl
  const options = [parts[0].url, alternatives].flat()
  checkAccess(data, purpose)

  const delivery: BiliDelivery = {
    requested: qn,
    returned: valid(Number(data.quality)) ? Number(data.quality) : undefined,
    sourceSize,
    available: Array.isArray(data.accept_quality)
      ? [...new Set(data.accept_quality.map(Number).filter(valid))].slice(0, 16)
      : []
  }
  return { url: mirrors('BI', options, backups), format: '', backups, biliDelivery: delivery }
}
