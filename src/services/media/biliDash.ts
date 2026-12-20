import { biliQn, dashHeight, type BiliDelivery } from '../../shared/bili'
import {
  allowed,
  checkVideoAccess,
  fullAccess,
  hasTrialMarker,
  mirrors,
  NotAvailable,
  type Purpose
} from './mediaPolicy'
import { obj, responseBytes, rowsOf } from './remote'
import { segmentIndex } from './segmentIndex'
import { strongTag } from './mediaResponse'

type Row = Record<string, unknown>
export type DashTrack = {
  qn: number
  codec: string
  video: boolean
  width: number
  height: number
  bandwidth: number
  start: number
  end: number
  urls: string[]
}
export type DashPlan = {
  video: DashTrack[]
  audio: DashTrack
  seconds: number
  delivery: BiliDelivery
}
function clearTrack(row: Row, purpose: Purpose) {
  checkVideoAccess(row, purpose)
  // The download grant is on view.rights. Per-track denials still take precedence.
  fullAccess(row, 'play')
  allowed(
    ![
      row.is_preview,
      row.is_drm,
      row.drm,
      row.drm_info,
      row.pssh,
      row.content_protection,
      row.is_encrypted,
      row.is_ugc_pay_preview
    ].some(hasTrialMarker)
  )
}
function rendition(row: Row, video: boolean, purpose: Purpose): DashTrack | undefined {
  try {
    clearTrack(row, purpose)
    const qn = Number(row.id),
      codec = String(row.codecs),
      bandwidth = Number(row.bandwidth)
    const width = Number(row.width) || 0,
      height = Number(row.height) || 0
    const mime = row.mimeType ?? row.mime_type
    if (!Number.isSafeInteger(bandwidth) || bandwidth <= 0 || bandwidth > 250000000) return
    if (video) {
      if (
        ![16, 32, 64, 74, 80, 112, 116, 120].includes(qn) ||
        mime !== 'video/mp4' ||
        !/^avc1\.[0-9a-f]{6}$/i.test(codec) ||
        ![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 8192)
      )
        return
    } else if (mime !== 'audio/mp4' || !/^mp4a\.40\.(2|5)$/.test(codec) || !Number.isSafeInteger(qn)) return
    const base = obj(row.SegmentBase ?? row.segment_base)
    const init = /^0-(\d{1,7})$/.exec(String(base.Initialization ?? base.initialization))
    const index = /^(\d{1,7})-(\d{1,7})$/.exec(String(base.indexRange ?? base.index_range))
    if (!init || !index) return
    const start = Number(index[1]),
      end = Number(index[2])
    if (+init[1] + 1 !== start || start < 16 || end < start + 31 || end >= 1048576) return
    const backups: string[] = []
    const urls = [row.baseUrl ?? row.base_url, row.backupUrl ?? row.backup_url]
      .flat()
      .filter((x) => typeof x === 'string' && x.length <= 8192)
    const first = mirrors('BI', urls, backups)
    return { qn, codec, video, width, height, bandwidth, start, end, urls: [first, ...backups] }
  } catch (e) {
    if (!(e instanceof NotAvailable)) throw e
  }
}
export function selectDash(
  data: Row,
  seconds: number,
  limit: number,
  purpose: Purpose,
  sourceSize?: [number, number]
): DashPlan | undefined {
  const dash = obj(data.dash)
  clearTrack(data, purpose)
  clearTrack(dash, purpose)
  allowed(Number.isFinite(seconds) && seconds > 0)
  const tracks = (value: unknown, video: boolean) =>
    rowsOf(value)
      .slice(0, 64)
      .map((r) => rendition(r, video, purpose))
      .filter((x): x is DashTrack => !!x)
      .sort((a, b) => b.bandwidth - a.bandwidth)
  const audio = tracks(dash.audio, false)[0]
  const variants = tracks(dash.video, true)
  const requested = biliQn(limit)
  const video = variants
    .filter((v, i) => variants.findIndex((x) => x.qn === v.qn) === i)
    .sort((a, b) => b.qn - a.qn)
  const selected = video.find((v) => dashHeight(v.qn) <= dashHeight(requested))
  if (!audio || !selected) return
  // A separate progressive stream can offer 720p even when DASH stops at 480p.
  if (
    dashHeight(selected.qn) < Math.min(1080, dashHeight(requested)) &&
    (data.quality == null || dashHeight(Number(data.quality)) > dashHeight(selected.qn))
  )
    return
  return {
    video: [selected, ...video.filter((x) => x !== selected)],
    audio,
    seconds,
    delivery: {
      transport: 'DASH',
      requested,
      returned: selected.qn,
      available: video.map((v) => v.qn),
      sourceSize
    }
  }
}

export async function dashRange(
  track: DashTrack,
  start: number,
  end: number,
  signal: AbortSignal,
  total?: number,
  version?: string
) {
  const length = end - start + 1
  allowed(
    Number.isSafeInteger(start) &&
      start >= 0 &&
      Number.isSafeInteger(end) &&
      length > 0 &&
      length <= 48 * 1048576
  )
  for (const url of track.urls) {
    signal.throwIfAborted()
    try {
      const r = await fetch(url, {
        signal,
        credentials: 'omit',
        redirect: 'error',
        headers: {
          Range: 'bytes=' + start + '-' + end,
          ...(version && strongTag(version) ? { 'If-Range': version } : {}),
          Referer: 'https://www.bilibili.com/',
          'Accept-Encoding': 'identity'
        }
      })
      const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range') || '')
      const size = Number(range?.[3])
      const tag = r.headers.get('etag')
      if ([401, 402, 403, 429, 451].includes(r.status)) {
        await r.body?.cancel()
        throw new NotAvailable()
      }
      if (
        r.status !== 206 ||
        (version !== undefined && (!strongTag(version) || version !== tag)) ||
        r.headers.has('content-encoding') ||
        !range ||
        +range[1] !== start ||
        +range[2] !== end ||
        !Number.isSafeInteger(size) ||
        size <= end ||
        size > 64 * 1024 ** 3 ||
        (total != null && total !== size)
      ) {
        await r.body?.cancel()
        continue
      }
      const bytes = await responseBytes(r, length)
      if (bytes.length === length) return { bytes, size, tag: tag && strongTag(tag) ? tag : undefined }
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof NotAvailable) throw error
    }
  }
  throw Error('DASH range unavailable')
}
export async function openDash(track: DashTrack, seconds: number, signal: AbortSignal) {
  const { bytes, size, tag } = await dashRange(track, 0, track.end, signal)
  allowed(
    bytes.toString('ascii', 4, 8) === 'ftyp' &&
      !['pssh', 'enca', 'encv', 'sinf'].some((x) => bytes.subarray(0, track.start).includes(x))
  )
  const list = segmentIndex(
    { ...track, url: track.urls[0], size },
    bytes,
    seconds,
    track.video ? 'avc1' : 'mp4a'
  )
  return { track, bytes, size, list, tag }
}
export type DashIndex = Awaited<ReturnType<typeof openDash>>
export async function dashPart(index: DashIndex, n: number, signal: AbortSignal) {
  const { track, bytes, size, list } = index
  if (n === 0) return bytes.subarray(0, track.start)
  const range = list.parts[n]?.range
  allowed(range)
  const { bytes: part } = await dashRange(track, range.start, range.end, signal, size)
  allowed(part.includes('moof') && part.includes('mdat'))
  return part
}
