import { get, metadata, seconds, resultCount, type Row } from '../../catalogue/catalogue'
import { obj, clean, remoteTrack } from '../../media/remote'
import { deniesDownload, hasPlaybackBlock } from '../../../shared/access'
import { picture } from '../../../shared/picture'

export const api = 'https://api.bilibili.com/x/'
export const audio = 'https://www.bilibili.com/audio/music-service-c/web/'
export const numberId = (value: unknown) => (/^[1-9]\d{0,23}$/.test(String(value)) ? String(value) : '')
export const bv = (value: unknown) =>
  typeof value === 'string' && /^BV[a-zA-Z0-9]{1,40}$/.test(value) ? value : ''
export function checked(r: Row) {
  if ([-403, -352, -412, -429, -101, 62012, 62002, 72010002].includes(Number(r.code)))
    throw Error('restricted', { cause: Number(r.code) })
  if (Number(r.code) !== 0) throw Error('schema ' + r.code)
  return r.data
}
export async function read(path: string, signal: AbortSignal) {
  return checked(await get(api + path, signal))
}
// Auxiliary requests have a shorter deadline than the main page. Parent cancellation always wins.
export async function optional<T>(signal: AbortSignal, task: (budget: AbortSignal) => Promise<T>) {
  try {
    const result = await task(AbortSignal.any([signal, AbortSignal.timeout(3200)]))
    signal.throwIfAborted()
    return result
  } catch {
    signal.throwIfAborted()
  }
}
export function video(t: Row, part?: Row, popular = false) {
  const bvid = bv(t.bvid || t.bv_id)
  if (!bvid) return []
  const owner = obj(t.owner || t.upper)
  const author = clean(t.author || owner.name || t.uname)
  const uploader = t.mid || owner.mid || t.upMid
  const mid = typeof uploader === 'string' || Number.isSafeInteger(uploader) ? numberId(uploader) : ''
  const cid = numberId(part?.cid)
  const page = numberId(part?.page)
  if (part && (!page || !cid || page.length > 5 || cid.length > 23)) return []
  const id = part ? bvid + '_p' + page + '_' + cid : bvid
  const name = part ? 'P' + page + ' · ' + (clean(part.part) || clean(t.title) || bvid) : t.title
  const cover = [part?.first_frame, t.pic, t.cover, t.cover_url, t.pic_url]
    .map(picture)
    .find(Boolean)
  const rows = metadata(
    remoteTrack(
      'BI',
      id,
      name,
      author,
      part ? clean(t.title) || bvid : 'MV',
      seconds(part ? part.duration : t.duration || t.length),
      true
    ),
    cover,
    { credits: author ? [{ id: mid || undefined, name: author }] : undefined }
  )
  const rights = obj(t.rights)
  for (const row of rows) {
    if (
      hasPlaybackBlock(t) ||
      Number(rights.pay) ||
      Number(t.is_upower_exclusive) ||
      Number(t.is_pay) ||
      Number(t.ugc_pay)
    )
      row.restricted = true
    // The popular feed sets download=0 even for items whose official
    // per-video decision grants a download. Carry only the CID for an
    // exact, fresh decision. This is never a grant on its own.
    const listed = popular && !part && rights.download === 0 && numberId(t.cid)
    if (deniesDownload(t) || deniesDownload(rights)) row.noDownload = true
    else if (listed) row.remote!.biliCatalogueCid = listed
    else if (rights.download != null && !Number(rights.download)) row.noDownload = true
    if (!part) row.remote!.playCount = resultCount(t.playCount ?? t.play ?? obj(t.stat).view)
    const pub = resultCount(t.pubdate || t.pubtime || t.created)
    if (pub && pub < 10000000000) row.remote!.pubTime = new Date(pub * 1000).toISOString().slice(0, 10)
  }
  return rows
}
