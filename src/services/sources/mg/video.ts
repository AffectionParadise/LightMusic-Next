import { miguCover, miguResource } from '../../catalogue/miguInfo'
import { asRows, metadata, playlistPage, seconds, type Row } from '../../catalogue/catalogue'
import {
  allowed,
  checkMediaPath,
  checkVideoAccess,
  NotAvailable,
  type Purpose
} from '../../media/mediaPolicy'
import { clean, json, obj, remoteTrack, responseBytes, rowsOf } from '../../media/remote'
import { miguCredits } from './songs'
import { playCount } from '../../../shared/playCount'
import { deniesDownload } from '../../../shared/access'
import type { Local } from '../../../shared/model'

const valid = (id: unknown): id is string => typeof id === 'string' && /^[1-9]\d{17}$/.test(id)
const copyright = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,120}$/.test(id)

export function miguVideos(group: Row, page: number) {
  const rows = asRows(group.result)
  const seen = new Set<string>()
  const songs = rows.flatMap((t) => {
    const album = rowsOf(t.albums)[0]
    const artists = miguCredits(t.singers)
    return rowsOf(t.mvList).flatMap((v) => {
      if (v.resourceType !== 'D' || !valid(v.id) || !copyright(v.copyrightId) || seen.has(v.id)) return []
      seen.add(v.id)
      return metadata(
        remoteTrack('MG', v.id, t.name, artists.length ? artists : t.singers, album?.name || 'MV', seconds(t.mvDuration), true),
        miguCover(v.mvPicUrl),
        {
          copyrightId: v.copyrightId,
          releaseId: clean(album?.id) || undefined,
          credits: artists,
          playCount: playCount(v.playNum),
          noDownload: deniesDownload(v) || deniesDownload(t)
        }
      )
    })
  })
  return playlistPage({ items: [], songs }, page, group.totalCount, rows.length)
}

export function miguArtistVideo(t: Row, singerId: string) {
  if (t.resType !== 'D' || !valid(t.resId)) return []
  const by = clean(t.txt2)
  return metadata(remoteTrack('MG', t.resId, t.txt, by, 'MV', seconds(t.txt4), true), miguCover(t.img), {
    playCount: playCount(t.txt3),
    credits: by && !/[、|/&]/.test(by) ? [{ name: by, id: singerId }] : []
  })
}

function videoAccess(row: Row, purpose: Purpose) {
  checkVideoAccess(row, purpose)
  for (const key of [
    'isMvPaid',
    'vipFlag',
    'vipType',
    'needEncrypt',
    'auditionsType',
    'needLogin',
    'isPreview',
    'previewOnly'
  ])
    allowed(row[key] == null || /^(?:0*|false)$/.test(String(row[key])))
}

async function detail(video: Local, purpose: Purpose, signal: AbortSignal) {
  const id = video.remote?.id
  allowed(valid(id))
  const t = await miguResource('D', id, signal)
  allowed(
    copyright(t.copyrightId) &&
      (video.remote?.copyrightId == null || t.copyrightId === video.remote.copyrightId)
  )
  allowed(String(t.copyright) === '1')
  videoAccess(t, purpose)
  const duration = seconds(t.migumvDuration)
  allowed(
    duration > 0 &&
      Number.isFinite(duration) &&
      (!video.duration || Math.abs(video.duration - duration) <= Math.max(3, duration * 0.02))
  )
  const ids = clean(t.singerId).split('|')
  const artists = miguCredits(clean(t.singer)
    .split('|')
    .map((name, i) => ({ id: ids[i], name })))
  const [item] = metadata(
    remoteTrack('MG', id, t.songName, artists, 'MV', duration, true),
    miguCover(t.imgs),
    {
      credits: artists,
      copyrightId: t.copyrightId,
      playCount: playCount(obj(t.opNumItem).playNum),
      aspectRatio: clean(t.aspectRatio),
      noDownload: deniesDownload(t)
    }
  )
  allowed(item)
  return { t, item }
}

export async function miguLinkedVideo(video: Local, purpose: Purpose, signal: AbortSignal) {
  return (await detail(video, purpose, signal)).item
}

export const miguChannel = {
  channel: '0146832',
  language: 'Chinese',
  aversionid: '',
  token: '',
  ua: 'Android_migu',
  mode: 'android',
  os: 'Android 10'
}

// A rate format is an input to the official MV service, never the media URL.
export async function miguVideoUrl(video: Local, quality: number, purpose: Purpose, signal: AbortSignal) {
  const { t, item } = await detail(video, purpose, signal)
  const formats = rowsOf(t.rateFormats)
  const levels = quality >= 1080 ? ['SQ', 'HQ', 'PQ'] : quality >= 720 ? ['HQ', 'PQ'] : ['PQ']
  for (const level of levels) {
    const row = formats.find((r) => r.formatType === level)
    if (!row) continue
    signal.throwIfAborted()
    const url = await requestRendition(t, row, purpose, signal)
    if (!url) continue
    if (!video.duration) video.duration = item.duration
    if (video.remote) {
      video.remote.duration = video.duration
      for (const key of ['copyrightId', 'aspectRatio', 'albumThumbUrl', 'playCount', 'credits'])
        if (item.remote?.[key] != null) video.remote[key] = item.remote[key]
    }
    return url
  }
  throw new NotAvailable('video-address')
}

async function requestRendition(t: Row, row: Row, purpose: Purpose, signal: AbortSignal) {
  allowed(
    row &&
      row.resourceType === 'D' &&
      row.fileType === 'mp4' &&
      /^\d{6}$/.test(String(row.format)) &&
      typeof row.url === 'string' &&
      /^\/[^/]/.test(row.url) &&
      row.url.length <= 4096 &&
      /^[1-9]\d{0,10}$/.test(String(row.size))
  )
  videoAccess(row, purpose)
  const params = new URLSearchParams({
    mvContentId: String(t.contentId),
    mvCopyrightId: String(t.copyrightId),
    format: String(row.format),
    url: row.url,
    size: String(row.size)
  })
  const response = await fetch('https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/mvplayinfo.do?' + params, {
    signal,
    headers: miguChannel,
    redirect: 'error',
    credentials: 'omit'
  })
  const reply = obj(json((await responseBytes(response)).toString('utf8')))
  videoAccess(reply, purpose)
  allowed(
    (reply.mvContentId == null || reply.mvContentId === t.contentId) &&
      (reply.mvCopyrightId == null || reply.mvCopyrightId === t.copyrightId)
  )
  // Only this rendition-specific login notice allows an independent request
  // for the same video's public HQ/PQ. Never downgrade an access denial.
  if (
    row.formatType === 'SQ' &&
    String(reply.code) === '000001' &&
    /^您正在点播超清品质视频资源[，,]先登录/.test(clean(reply.info)) &&
    !reply.playUrl &&
    reply.order == null &&
    reply.allowtimes == null &&
    rowsOf(t.rateFormats).some((r) => r.formatType === 'HQ' || r.formatType === 'PQ')
  )
    return
  if (String(reply.code) === '000001' && clean(reply.info).includes('登录'))
    throw new NotAvailable('migu-login')
  allowed(
    String(reply.code) === '000000' &&
      String(reply.order) === '0' &&
      String(reply.allowtimes) === '0' &&
      typeof reply.playUrl === 'string'
  )
  const url = URL.parse(reply.playUrl)
  allowed(
    url &&
      url.hostname === 'freevod.nf.migu.cn' &&
      !url.username &&
      !url.password &&
      !url.hash &&
      url.pathname.endsWith('.m3u8') &&
      url.href.length <= 4096
  )
  // This CDN also serves the advertised HTTP :8080 playlist over standard TLS.
  if (url.protocol === 'http:' && url.port === '8080') {
    url.protocol = 'https:'
    url.port = ''
  }
  allowed(url.protocol === 'https:' && !url.port)
  checkMediaPath(url)
  return url.href
}
