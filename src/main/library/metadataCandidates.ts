import { rankSources, knownArtist, splitArtists } from '../../core/match'
import { picture } from '../../shared/picture'
import type { LocalMatch, matchFields } from '../../shared/localLibrary'
import type { Local, Prefs } from '../../shared/model'
import type { SourceId } from '../../shared/sources'

type Fields = Pick<Prefs, (typeof matchFields)[number]>
export type Candidate = {
  signature: string
  track: Local
  reference: NonNullable<ReturnType<typeof matchReference>>
  source: SourceId
  artist: string
  album: string
  duration: number
  fields: LocalMatch
}
const normalized = (input: string) => input.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()

// 部分音源在单人艺名后附加本名。只提示复核，不能据此合并多人署名或自动认定同一歌手。
function annotatedArtist(a: string, b: string) {
  if (splitArtists(a).length !== 1 || splitArtists(b).length !== 1) return false
  const primary = (name: string) => /^([^()]+?)\s*\([\p{L}\p{M} .·-]{1,60}\)$/u.exec(normalized(name))?.[1].trim()
  return primary(a) === normalized(b) || primary(b) === normalized(a)
}

// 仅供人工确认。已有专辑必须一致，缺少专辑时只接受主署名一致的括号别名作为线索。
function reviewCandidate(t: Local, ref: Candidate['reference'], hit: Local, source: SourceId, prefs: Fields): Candidate | undefined {
  if (hit.video || hit.source !== source || !knownArtist(hit.artist) ||
      !cleanText(hit.artist) || normalized(hit.artist) === normalized(ref.artist) ||
      normalized(hit.title) !== normalized(ref.title) ||
      !(hit.duration > 0) || Math.abs(hit.duration - ref.duration) > 1) return
  const album = cleanText(hit.album)
  if (!album || (ref.album.trim() ? normalized(album) !== normalized(ref.album) : !annotatedArtist(ref.artist, hit.artist))) return
  const fields = additions(t, hit, prefs)
  if (!Object.keys(fields).length) return
  return { track: t, signature: matchSignature(t), reference: ref, source, artist: hit.artist, album, duration: hit.duration, fields }
}

export function matchReference(t: Local) {
  if (!t.path || t.video || t.missing || !Number.isFinite(t.duration) || t.duration <= 0 || t.source || t.remote) return
  let artist = t.artist.trim() || t.localMatch?.artist || ''
  let title = (t.tagTitle || t.localMatch?.title || t.title).trim()
  // 文件已提供明确的「艺人 - 标题」组合时才补全缺失艺人，单独标题歧义过大，不能发送或匹配。
  const parts = t.title.match(/^(.{1,80}?)\s+[-–—]\s+(.{1,150})$/)
  if (!t.tagTitle && parts && (!artist || artist === parts[1])) {
    artist = parts[1]
    title = parts[2]
  }
  if (
    !title ||
    !knownArtist(artist) ||
    /[\\:\r\n]|(?:^|\s)\.\.?\//.test(title + artist) ||
    title.length + artist.length > 180
  )
    return
  return { title, artist, album: t.album || t.localMatch?.album || '', id: t.id, duration: t.duration, format: t.format }
}
export function wantsMatch(t: Local, p: Fields) {
  const m = t.localMatch
  return !!(
    (p.fillTitle && !t.tagTitle && !m?.title) ||
    (p.fillArtist && !t.artist && !m?.artist) ||
    (p.fillAlbum && !t.album && !m?.album) ||
    (p.fillCover && !t.cover && !m?.cover)
  )
}
function cleanText(value: string) {
  return typeof value === 'string' && value.length <= 255 && !/[\r\n\0]/.test(value) ? value.trim() : ''
}
export function additions(track: Local, hit: Local, p: Fields) {
  const m: LocalMatch = {}
  if (p.fillTitle && !track.tagTitle && !track.localMatch?.title && cleanText(hit.title))
    m.title = hit.title.trim()
  if (p.fillArtist && !track.artist && !track.localMatch?.artist && cleanText(hit.artist))
    m.artist = hit.artist.trim()
  if (p.fillAlbum && !track.album && !track.localMatch?.album && cleanText(hit.album))
    m.album = hit.album.trim()
  const cover = picture(hit.remote?.albumThumbUrl)
  // 同一录音可能被收录到多张专辑。保留的专辑已知时，不能借用其他发行版或未注明专辑的封面。
  const album = track.album || track.localMatch?.album
  if (p.fillCover && !track.cover && !track.localMatch?.cover && cover && !/[?#]/.test(cover) &&
      (!album || normalized(cleanText(hit.album)) === normalized(album)))
    m.cover = cover
  return m
}

// 确认框、搜索回包和复核均须对应同一份本地资料。同一个曲库对象也可能在后台被原地更新。
export function matchSignature(t: Local) {
  return JSON.stringify([t.path, t.modified, t.bytes, t.fingerprint?.sample, t.tagTitle, t.cover, t.localMatch, matchReference(t)])
}

export function selectFields(
  track: Local, ref: Candidate['reference'], hits: Local[], source: SourceId, prefs: Fields, selected: LocalMatch
) {
  const songs = hits.filter(hit => hit?.source === source && !hit.video && !hit.programId && !hit.remote?.programId &&
    typeof hit.title === 'string' && typeof hit.artist === 'string' &&
    (hit.album == null || typeof hit.album === 'string') && Number.isFinite(hit.duration) && hit.duration > 0)
  // 沿用录音匹配的阈值。同源靠前的记录可能缺少专辑或封面，后续结果只能补空位。
  const available = { ...track, localMatch: { ...track.localMatch, ...selected } }
  const retainedCover = track.localMatch?.cover
  let best: Local | undefined
  for (const match of rankSources(ref, songs)) {
    if (match.score < 6) break
    // 单曲匹配只用首选录音关联歌词。补图命中其他条目时，不能切换歌词或改变访问资格。
    best ??= match.t
    // 本次先查到的无专辑图片仅作候选。后来找到专辑时按发行版重新选图，保留操作前已有的封面。
    if (prefs.fillAlbum && !available.album && !available.localMatch.album &&
        !retainedCover && selected.cover && cleanText(match.t.album)) {
      delete selected.cover
      delete available.localMatch.cover
    }
    const added = additions(available, match.t, prefs)
    Object.assign(available.localMatch, added)
    Object.assign(selected, added)
    if (!wantsMatch(available, prefs)) return { complete: true, best }
  }
  let near: Candidate | undefined
  if (!Object.keys(selected).length) {
    for (const hit of songs) {
      const candidate = reviewCandidate(track, ref, hit, source, prefs)
      if (candidate && (!near || Math.abs(candidate.duration - ref.duration) < Math.abs(near.duration - ref.duration)))
        near = candidate
    }
  }
  return { complete: false, near, best }
}
