import { dirname, basename } from 'node:path'
import { localTrackId } from '../../core/fileInfo'
import type { Track, Local } from '../../shared/model'
import { playbackRestricted, deniesTrackDownload, restrictionHint } from '../../shared/access'
import { sourceFields } from '../../core/searchHit'
import { videoPart } from '../../shared/related'
import { boundMv } from '../../services/media/mvBinding'
import { providerPlays } from '../../shared/playCount'
import { catalogueQuality } from '../../services/catalogue/catalogueQuality'
import { catalogueLabels } from '../../shared/trackCredits'

// 相邻本地文件常在同一目录，仅保留最近目录，避免每次映射重复计算绝对路径哈希。
let cachedDirectory: { path: string; name: string; id: string } | undefined
function directoryOf(file: string) {
  const path = dirname(file)
  if (cachedDirectory?.path !== path)
    cachedDirectory = { path, name: basename(path), id: localTrackId(path) }
  return cachedDirectory
}

// 仅复制公开标签，即使走本地快速路径，路径、来源记录和原始播放备注也不得跨越渲染边界。
const localTags = [
  'filename', 'albumArtist', 'artists', 'trackNo', 'trackTotal', 'discNo', 'discTotal', 'libraryGroup',
  'composer', 'rating', 'addedAt', 'folderRoot', 'year', 'version', 'lyricKind', 'localLyricChoice', 'tagTitle',
  'bytes', 'created', 'modified', 'accessed', 'cover', 'missing', 'video', 'albumGain',
  'trackPeak', 'albumPeak', 'bpm', 'genre', 'replayGain', 'sampleRate', 'bitrate',
  'lossless', 'lastQuality', 'bitDepth', 'channels'
] as const satisfies readonly (keyof Track & keyof Local)[]

export function publicInfo(t: Local): Track {
  const { id, duration, format, missing, video, source } = t
  const matched = t.path && !video ? t.localMatch : undefined
  const manual=t.path&&!video&&!source&&!t.remote?t.displayFields:undefined
  const baseTitle=(!t.tagTitle && matched?.title) || t.title
  const baseArtist=t.artist || matched?.artist || ''
  const baseAlbum=t.album || matched?.album || ''
  const baseCover=t.cover || (matched?.cover ? 'light://art/local-' + id : undefined)
  const title = manual?.title || baseTitle
  const artist = manual?.artist || baseArtist
  const album = manual?.album || baseAlbum
  const cover = manual?.cover || baseCover
  const restricted = playbackRestricted(t)
  const dir = t.path && (!t.folder || !t.folderId) ? directoryOf(t.path) : undefined
  if (t.path && !source && !t.remote && !matched && !t.playbackNotes && !restricted && !missing && !manual) {
    const local: Track = {
      id, title, artist, album, duration, format,
      folder: t.folder || dir?.name, folderId: t.folderId || dir?.id,
      suggestion: false, catalogueMatch: false, restricted, noDownload: deniesTrackDownload(t)
    }
    for (const key of localTags) {
      const value = t[key]
      if (value !== undefined) (local as Record<string, unknown>)[key] = value
    }
    if (cover && t.coverSource !== undefined) local.coverSource = t.coverSource
    if (t.chapters) local.chapterCount = t.chapters.length
    if (t.musicalKey) local.musicalKey = t.musicalKey
    if (t.displayRevision) local.displayRevision=t.displayRevision
    return local
  }
  const info: Track = {
    id,
    title,
    filename: t.filename,
    ...(t.path ? {
      albumArtist:t.albumArtist,artists:manual?.artist?[artist]:t.artists,trackNo:t.trackNo,trackTotal:t.trackTotal,libraryGroup:t.libraryGroup,
      displayFields:manual,displayRevision:t.displayRevision,
      displayBase:manual?{title:baseTitle,artist:baseArtist,album:baseAlbum,cover:baseCover}:undefined,
      discNo:t.discNo,discTotal:t.discTotal,composer:t.composer,rating:t.rating,addedAt:t.addedAt,
      folder:t.folder||dir?.name,folderId:t.folderId||dir?.id,folderRoot:t.folderRoot,
      coverSource:manual?.cover?'manual' as const:t.cover?t.coverSource:matched?.cover?'online' as const:undefined
    }:{}),
    year: t.year,
    version: t.version,
    lyricKind: t.lyricKind,
    localLyricChoice: t.path ? t.localLyricChoice : undefined,
    chapterCount:t.chapters?.length,
    matchedFields: matched ? Object.keys(matched) as Track['matchedFields'] : undefined,
    unavailable: t.missing ? t.unavailable : undefined,
    tagTitle: t.tagTitle,
    bytes: t.bytes,
    created: t.created,
    modified: t.modified,
    accessed: t.accessed,
    artist,
    album,
    duration,
    format: (source === 'QI' || source === 'MG') && video && !t.path ? 'M3U8' : format,
    cover,
    missing,
    video,
    source,
    ...sourceFields(t),
    restricted,
    restrictionHint: restricted ? restrictionHint(t) : undefined,
    noDownload: deniesTrackDownload(t),
    listenerCount: source === 'NC' && t.remote?.programId && Number.isSafeInteger(t.remote.listenerCount)
      ? Number(t.remote.listenerCount) : undefined,
    programId:
      source === 'NC' && /^\d+$/.test(String(t.remote?.programId))
        ? String(t.remote?.programId)
        : undefined,
    commentId:
      source === 'NC' && video && (t.remote?.mlogId || Number(t.remote?.videoType ?? t.remote?.type) === 2)
        ? 'mlog_' + (t.remote?.mlogId || t.remote?.id)
        : source === 'NC' && video && Number(t.remote?.videoType ?? t.remote?.type) === 1
          ? 'clip_' + t.remote?.id
          : source === 'BI' && video
            ? videoPart(String(t.remote?.id))?.bvid
            : source === 'KG' && /^[a-f0-9]{32}$/i.test(String(t.remote?.hash))
              ? (t.remote?.kgMixId && t.remote.kgMixId === String(t.remote.id)
                  ? t.remote.kgMixId + '~'
                  : '') + t.remote?.hash
              : source === 'QQ' && /^\d+$/.test(String(t.remote?.songId))
                ? String(t.remote?.songId)
                : undefined,
    mvId: boundMv(t),
    videoPublished:
      video && typeof t.remote?.pubTime === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.remote.pubTime)
        ? t.remote.pubTime
        : undefined,
    plays: t.remote ? providerPlays(t.remote, video) : undefined,
    videoPlays: video && t.remote ? providerPlays(t.remote, true) : undefined,
    resourceId:
      source === 'KG' && !video && (!t.remote?.kgMixId || t.remote.kgMixId !== String(t.remote.id))
        ? String(t.remote?.hash || '').slice(0, 32) || undefined
        : t.remote
          ? String(t.remote.id ?? '').slice(0, 120)
          : undefined,
    albumGain: t.albumGain,
    trackPeak: t.trackPeak,
    albumPeak: t.albumPeak,
    bpm: t.bpm??t.playbackNotes?.measurement?.bpm,
    musicalKey: t.musicalKey||t.playbackNotes?.measurement?.musicalKey,
    genre: t.genre,
    energy: t.playbackNotes?.measurement?.lufs,
    replayGain: t.replayGain,
    sampleRate: t.sampleRate,
    bitrate: t.bitrate,
    lossless: t.lossless,
    qualityType: t.source && t.remote && !video ? catalogueQuality(t.source, t.remote) : undefined,
    lastQuality: t.lastQuality,
    bitDepth: t.bitDepth,
    channels: t.channels
  }
  // 曲库变化时完整状态经 Electron IPC 传输。多数本地文件缺少可选来源字段，仍需保留 false、零和空字符串。
  if (!t.path) return catalogueLabels(info)
  const compact = {} as Record<string, unknown>
  for (const key in info) {
    const value = info[key as keyof Track]
    if (value !== undefined) compact[key] = value
  }
  return compact as Track
}
