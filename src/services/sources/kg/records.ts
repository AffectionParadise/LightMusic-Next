import type { Local } from '../../../shared/model'
import { picture } from '../../../shared/picture'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { metadata, type Row } from '../../catalogue/catalogue'
import { kgCatalogue, kgClient } from '../../catalogue/kgCatalogue'
import { supplement } from '../../catalogue/songFields'
import { clean, kugouAuthors, obj, remoteTrack, rowsOf } from '../../media/remote'
import { mvBinding } from '../../media/mvBinding'

// MV 搜索与账号动态也会返回裸文件名或带日期的 CDN 路径，只展开已知图片格式，拒绝任意相对地址。
export function videoCover(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== 'string' || value.length > 1700) continue
    const url = value.trim().replace(/%7Bsize%7D/ig, '{size}')
    const short = url.match(/^\/?(?:mvhdpic\/(?:(?:\{size\}|\d{1,4})\/)?)?((?:\d{8}\/)?\d{10,40}\.jpe?g)$/i)
    const image = picture(short ? 'https://imge.kugou.com/mvhdpic/400/' + short[1] : url)
    if (image && !image.endsWith('/')) return image
  }
}

export async function videoDetails(ids: string[], signal: AbortSignal) {
  const { appid, clientver, clienttime, mid, uuid, key } = kgClient()
  const d = await kgCatalogue(
    '/v1/video',
    AbortSignal.any([signal, AbortSignal.timeout(2400)]),
    {},
    {
      appid,
      clientver,
      clienttime,
      mid,
      uuid,
      dfid: '-',
      token: '',
      key,
      show_resolution: 1,
      data: ids.map((video_id) => ({ video_id }))
    },
    'kmr.service.kugou.com'
  )
  return rowsOf(d.list)
}

export function numeric(value: unknown) {
  const id = String(value ?? '')
  return /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id)) ? id : ''
}
export function fileHash(value: unknown) {
  return typeof value === 'string' && /^[a-f\d]{32}$/i.test(value) && !/^0+$/.test(value) ? value : ''
}
export function tiers(audio: Row) {
  return {
    hqHash: fileHash(audio.hash_320) || fileHash(audio['320hash']) || fileHash(obj(audio.HQ).Hash),
    sqHash: fileHash(audio.hash_flac) || fileHash(audio.sqhash) || fileHash(obj(audio.SQ).Hash),
    hrHash:
      fileHash(audio.hash_high) ||
      fileHash(audio.res_hash) ||
      fileHash(audio.resHash) ||
      fileHash(obj(audio.Res).Hash)
  }
}
export function temporary(error: unknown) {
  return (
    error instanceof Error &&
    /^(?:HTTP (?:404|408|500|502|503|504)|fetch failed|schema(?: |$)|Unexpected end of JSON)/.test(
      error.message
    )
  )
}
function authorsOf(row: Row) {
  return kugouAuthors(rowsOf(row.authors).map((a) => a.base || a))
}

// 专辑、歌手和相关页对同一录音使用不同封装。
export function recording(row: Row, albumId?: string) {
  const b = obj(row.base || row),
    a = obj(row.audio_info),
    album = obj(row.album_info)
  const id = numeric(b.album_audio_id),
    releaseId = numeric(b.album_id)
  const hash = fileHash(a.hash) || fileHash(a.hash_128)
  if (!id || !hash || Number(b.is_publish) === 0 || (albumId && releaseId !== albumId)) return []
  const authors = authorsOf(row)
  const tracks = metadata(
    remoteTrack(
      'KG',
      id,
      b.audio_name || b.songname,
      authors.length ? authors : b.author_name,
      b.album_name || album.album_name,
      Number(a.timelength || a.duration || a.duration_128) / 1000
    ),
    album.cover || album.sizable_cover || obj(row.trans_param).union_cover,
    {
      hash,
      releaseId,
      kgMixId: id,
      credits: authors,
      mvId: mvBinding('KG', row),
      qualityType: catalogueQuality('KG', a),
      ...tiers(a)
    }
  )
  const extra = obj(row.extend)
  for (const track of tracks) {
    Object.assign(track, {
      ...(numeric(extra.disc) ? { discNo: Number(extra.disc) } : {}),
      ...(numeric(extra.sort) ? { trackNo: Number(extra.sort) } : {})
    })
  }
  return tracks
}

export async function kgRows(path: 'album' | 'audio/audio', data: Row[], signal: AbortSignal) {
  const { appid, clientver, mid, clienttime, key } = kgClient()
  const result = await kgCatalogue(
    '/v1/' + path,
    signal,
    {},
    {
      appid,
      clientver,
      mid,
      clienttime,
      key,
      dfid: '-',
      data,
      ...(path === 'album' ? { fields: '' } : {})
    },
    'kmr.service.kugou.com'
  )
  return rowsOf(result.list)
}

export async function audioDetails(ids: string[], signal: AbortSignal) {
  const result = await kgCatalogue(
    '/kmr/v2/audio',
    signal,
    {},
    {
      data: ids.map((entity_id) => ({ entity_id: Number(entity_id) })),
      fields: 'base,album_info,authors.base,audio_info'
    },
    'openapi.kugou.com'
  )
  return rowsOf(result.list).filter(
    (row) => Number(row.__status) === 1 && Number(obj(row.base).is_publish) !== 0
  )
}

function update(t: Local, audio: Row, row?: Row) {
  const r = t.remote!
  const hash = fileHash(audio.hash),
    seconds = Number(audio.timelength) / 1000
  if (
    !hash ||
    (r.hash && hash.toLowerCase() !== fileHash(r.hash).toLowerCase()) ||
    !(seconds > 0 && Number.isFinite(seconds)) ||
    (t.duration && Math.abs(seconds - t.duration) > 2)
  )
    return
  if (row) {
    const b = obj(row.base),
      album = obj(row.album_info)
    const release = numeric(b.album_id) || numeric(album.album_id)
    if (
      (r.releaseId && String(r.releaseId) !== '0' && numeric(r.releaseId) !== release) ||
      (numeric(album.album_id) && numeric(album.album_id) !== release)
    )
      return
    const name = clean(album.album_name || b.album_name)
    if (name && t.album && t.album !== name) return
    if (!t.album && release && name) r.albumName = t.album = name
    if (release) r.releaseId = release
    if (!r.albumThumbUrl) r.albumThumbUrl = picture(album.cover)
    if (!r.mvId) r.mvId = mvBinding('KG', row)
    const authors = authorsOf(row)
    if (authors.length && !rowsOf(r.credits).some((c) => numeric(c.id))) {
      r.credits = authors
      if (!t.artist) r.artist = t.artist = authors.map((a) => a.name).join(' / ')
    }
  }
  if (!t.duration) r.duration = t.duration = seconds
  r.hash ||= hash
  for (const [key, value] of Object.entries(tiers(audio))) if (value && !fileHash(r[key])) r[key] = value
  const quality = catalogueQuality('KG', audio)
  if (quality != null && (r.qualityType == null || quality < Number(r.qualityType))) r.qualityType = quality
}

// 仅明确的混音标识能提供发行信息，旧 audio_id 或单独哈希仍可补全时长和版本数据。
export async function enrich(songs: Local[], signal: AbortSignal) {
  const mixes = new Set<string>(),
    hashes = new Set<string>()
  for (const t of songs) {
    const r = t.remote
    if (!r || t.video || t.source !== 'KG' || t.path) continue
    const mix = numeric(r.kgMixId),
      hash = fileHash(r.hash)
    if (mix && mix === String(r.id) && (hash || (numeric(r.releaseId) && t.duration))) {
      if (
        !t.album ||
        !r.albumThumbUrl ||
        !t.duration ||
        !hash ||
        !rowsOf(r.credits).some((c) => numeric(c.id))
      )
        mixes.add(mix)
    } else if (hash && (!t.duration || r.qualityType == null)) hashes.add(hash.toLowerCase())
  }
  const groups: ('mix' | 'hash')[] = []
  if (mixes.size) groups.push('mix')
  if (hashes.size) groups.push('hash')
  await supplement(groups, signal, async (kind, budget) => {
    const byMix = kind === 'mix'
    const rows = byMix
      ? await audioDetails([...mixes].slice(0, 30), budget)
      : await kgRows(
          'audio/audio',
          [...hashes].slice(0, 30).map((hash) => ({ hash, audio_id: 0 })),
          budget
        )
    budget.throwIfAborted()
    const found = new Map<string, Row | null>()
    for (const row of rows) {
      const key = byMix ? numeric(obj(row.base).album_audio_id) : fileHash(row.hash).toLowerCase()
      if (key) found.set(key, found.has(key) ? null : row)
    }
    for (const t of songs) {
      if (!t.remote || t.video || t.path || t.source !== 'KG') continue
      const key = byMix ? numeric(t.remote.kgMixId) : fileHash(t.remote.hash).toLowerCase()
      if (byMix ? key !== String(t.remote.id) || !mixes.has(key) : !hashes.has(key) || t.remote.kgMixId)
        continue
      const row = found.get(key)
      if (row && Number(row.is_publish) !== 0)
        update(t, byMix ? obj(row.audio_info) : row, byMix ? row : undefined)
    }
  })
}
