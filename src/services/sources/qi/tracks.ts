import { onFlag, offFlag } from '../../../shared/access'
import { asRows, metadata, type Row } from '../../catalogue/catalogue'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { releaseDate } from '../../catalogue/collectionInfo'
import { supplement } from '../../catalogue/songFields'
import type { Local } from '../../../shared/model'
import { qiDirectory } from '../../catalogue/qiDirectory'
import { clean, credits, names, obj, remoteTrack } from '../../media/remote'

const songCode = /^T\d{1,24}$/
export async function qiDetails(ids: string[], signal: AbortSignal) {
  if (ids.length > 30 || ids.some((id) => !songCode.test(id))) throw Error('id')
  if (!ids.length) return []
  const requested = new Set(ids)
  const { data } = await qiDirectory('song/info', { TSID: [...requested].join(',') }, signal)
  const byId = new Map<string, Row>()
  for (const row of asRows(data)) {
    const key = String(row.TSID)
    if (requested.has(key) && !byId.has(key)) byId.set(key, row)
  }
  return ids.map((id) => byId.get(id)).filter((row): row is Row => row !== undefined)
}

// Lists can contain partial records. One optional batch per page, joined by identity,
// never by position. Preserve album order, duplicates and any stronger catalogue flags.
export async function repairSongs(rows: Row[], signal: AbortSignal, album?: Row) {
  const missing = new Set<string>()
  for (const row of rows) {
    const id = String(row.TSID)
    if (
      songCode.test(id) &&
      (!row.title ||
        !names(row.artist) ||
        !Number(row.duration) ||
        !(row.pic || row.albumPic) ||
        !row.albumAssetCode ||
        !row.albumTitle ||
        !credits(row.artist, 'artistCode').some((t) => t.id) ||
        !row.rateFileInfo)
    )
      missing.add(id)
    if (missing.size === 30) break
  }
  if (!missing.size) return rows
  const details = await qiDetails([...missing], AbortSignal.any([signal, AbortSignal.timeout(3000)])).catch(
    () => []
  )
  signal.throwIfAborted()
  const byId = new Map(details.map((t) => [t.TSID, t]))
  return rows.map((row) => {
    const extra = byId.get(row.TSID)
    const release = album?.albumAssetCode || row.albumAssetCode
    if (!extra || (release && extra.albumAssetCode && release !== extra.albumAssetCode)) return row
    const result = { ...row }
    for (const key of [
      'title',
      'duration',
      'pic',
      'albumTitle',
      'albumAssetCode',
      'rateFileInfo',
      'allRate',
      'releaseDate',
      'isrc'
    ])
      if (!result[key] && extra[key]) result[key] = extra[key]
    if (
      !names(row.artist) ||
      (!credits(row.artist, 'artistCode').some((t) => t.id) && names(row.artist) === names(extra.artist))
    )
      result.artist = extra.artist || row.artist
    for (const key of ['isPaid', 'isVip']) if (onFlag(extra[key])) result[key] = 1
    if (offFlag(extra.canDownload)) result.canDownload = false
    return result
  })
}

export function qiTrack(row: Row, video = false, album?: Row) {
  const id = clean(video ? row.assetCode || row.assetId : row.TSID)
  if (!/^[\w-]{1,120}$/.test(id)) return []
  const artist = names(row.artist) ? row.artist : album?.artist
  const duration = video ? Number(row.duration) / 1000 : row.duration
  const name = video ? 'MV' : row.albumTitle || album?.title
  const release = clean(album?.albumAssetCode || row.albumAssetCode)
  const isrc = clean(row.isrc)
  const pubTime = releaseDate(video ? row.originalReleaseDate : row.releaseDate || album?.releaseDate)
  return metadata(
    remoteTrack('QI', id, row.title, artist, name, duration, video),
    row.pic || row.albumPic || album?.pic,
    {
      credits: credits(artist, 'artistCode'),
      ...(pubTime && { pubTime }),
      ...(!video && { qualityType: catalogueQuality('QI', row) }),
      ...(!video && /^[\w-]{1,80}$/.test(release) && { releaseId: release }),
      ...(!video && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc) && { isrc }),
      ...(onFlag(row.isVip) && { isVip: 1 }),
      ...(onFlag(row.isPaid) && { isPaid: 1 }),
      ...(offFlag(row.canDownload) && { canDownload: false })
    }
  )
}

export async function qiVideoInfo(id: string, signal: AbortSignal) {
  if (!/^V\d{1,24}$/.test(id)) throw Error('id')
  const { data } = await qiDirectory('video/info', { assetCode: id }, signal)
  const item = asRows(data).find((t) => t.assetCode === id)
  if (!item) throw Error('schema id')
  return item
}

export function qiMissing(error: unknown) {
  return error instanceof Error && error.message === 'schema 23010'
}

// The listing ignores assetCode filters. Limit an explicit lookup to one page
// and use an exact match for display and related IDs only, never media.
export async function qiVideoRecord(id: string, signal: AbortSignal) {
  try {
    return { row: await qiVideoInfo(id, signal), catalogueOnly: false }
  } catch (error) {
    signal.throwIfAborted()
    if (!qiMissing(error)) throw error
    const { data } = await qiDirectory('video/list', { pageNo: '1', pageSize: '100' }, signal)
    const row = asRows(obj(data).result).find((t) => t.assetCode === id && clean(t.title))
    if (!row) throw error
    return { row, catalogueOnly: true }
  }
}

// A zero-length list row may still have usable details. Keep the original row if
// unavailable, without assigning a related recording's duration to a different cut.
export async function repairVideos(videos: Local[], signal: AbortSignal) {
  const missing = videos.filter((t) => !t.duration || !t.remote?.pubTime || !t.remote?.albumThumbUrl)
  await supplement(missing, signal, async (video, task) => {
    if (!video.remote) return
    const detail = await qiVideoInfo(String(video.remote.id), task).catch((error) => {
      if (!task.aborted && qiMissing(error) && !video.duration) video.restricted = true
    })
    if (!detail) return
    const duration = Number(detail.duration) / 1000
    if (!video.duration && Number.isFinite(duration) && duration > 0) {
      video.duration = video.remote.duration = duration
    }
    video.remote.pubTime ??= releaseDate(detail.originalReleaseDate)
    if (!video.remote.albumThumbUrl)
      video.remote.albumThumbUrl = qiTrack(detail, true)[0]?.remote?.albumThumbUrl
  })
}

export function qiResource(text: string) {
  const raw = text.trim()
  if (/^[TV]\d{1,24}$/.test(raw)) return raw
  const url = URL.parse(raw)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
  if (url.hostname === 'music.baidu.com') return url.pathname.match(/^\/song\/([1-9]\d{0,23})\/?$/)?.[1]
  if (!['music.taihe.com', 'music.91q.com'].includes(url.hostname)) return
  return (
    url.pathname.match(/^\/song\/(T?\d{1,24})\/?$/)?.[1] ||
    url.pathname.match(/^\/(?:mv|video)\/(V\d{1,24})\/?$/)?.[1]
  )
}
