import { type Local, type TagPatch } from '../../shared/model'
import { cleanSongSections, retainBiliMetadata } from './trackMetadata'
import { providerPlays } from '../../shared/playCount'
import { boundMv } from '../../services/media/mvBinding'
import { catalogueQuality } from '../../services/catalogue/catalogueQuality'

export type TagEdit = { originals: ReadonlyMap<string, Local>; patch: TagPatch }

// 同一路径可能被其他录音替换。双方都有采样指纹时优先采用指纹。
export function sameLocalFile(t: Local, old: Local | undefined) {
  return !!t.path && old?.path === t.path &&
    (old.fingerprint?.sample && t.fingerprint?.sample
      ? old.fingerprint.sample === t.fingerprint.sample
      : old.bytes === t.bytes && old.modified === t.modified)
}

export function mergeTrack(t: Local, old: Local | undefined, edit?: TagEdit) {
  cleanSongSections(t)
  // 核验后的标签编辑会替换文件，大小和采样指纹也会改变，仅沿用本条曲库记录的选择。
  const edited =
    edit &&
    t.path &&
    old?.path === t.path &&
    edit.originals.get(t.id) === old &&
    !t.missing &&
    !old.missing &&
    !old.video &&
    !t.video &&
    t.format === old.format &&
    old.duration > 0 &&
    Math.abs(old.duration - t.duration) < 0.1
  const sameFile = edited || sameLocalFile(t, old)
  if (t.path) {
    if (old?.path === t.path) {
      // 用户分组独立于文件元数据，同路径文件被无关录音替换后不可沿用。
      if (sameFile) {
        if (old.libraryGroup) t.libraryGroup ??= old.libraryGroup
        if (old.displayFields) t.displayFields = old.displayFields
        if (old.displayRevision) t.displayRevision = old.displayRevision
        if (old.localLyricChoice && !t.localLyricChoice) {
          t.localLyricChoice = old.localLyricChoice
          if (old.localLyricChoice === 'online') t.localLyricMatchId = old.localLyricMatchId
        }
      }
      t.addedAt = old.addedAt
      if (old.folderId === t.folderId && old.folder && !t.folder?.includes('/')) {
        t.folder = old.folder
        t.folderRoot = old.folderRoot
      }
    } else if (!('addedAt' in t)) t.addedAt = Date.now()
  }
  if (t.source === 'BI') retainBiliMetadata(t, old)
  if (edited && old.localMatch) {
    const retained = { ...old.localMatch }
    for (const key of ['title', 'artist', 'album', 'cover'] as const) {
      if (Object.hasOwn(edit.patch, key) || (key === 'title' ? t.tagTitle : t[key])) delete retained[key]
    }
    if (Object.keys(retained).length) t.localMatch = retained
  } else if (
    sameFile &&
    old?.localMatch &&
    t.modified === old.modified &&
    t.bytes === old.bytes &&
    t.title === old.title &&
    t.artist === old.artist &&
    t.album === old.album
  )
    t.localMatch ??= old.localMatch
  // 曲库键可以被复用。文件替换、音视频互换或远端编号变化时，旧时间轴上的记录不再适用。
  if (!old || !!t.video !== !!old.video) return
  if (t.path || old.path) {
    if (!sameFile) return
  } else if (
    t.source !== old.source ||
    String(t.remote?.id ?? '') !== String(old.remote?.id ?? '') ||
    String(t.remote?.programId ?? '') !== String(old.remote?.programId ?? '')
  )
    return
  t.playbackNotes ??= old.playbackNotes
  t.chapters ??= old.chapters
  if (
    !t.remote ||
    !old.remote ||
    !t.source ||
    t.source !== old.source ||
    t.remote.id == null ||
    t.remote.id !== old.remote.id
  )
    return
  // 歌单曲目列表可能缺少搜索结果提供的计数。
  if (providerPlays(t.remote, t.video) == null) {
    const previous = providerPlays(old.remote, old.video)
    if (previous != null) t.remote.playCount = previous
  }
  if (!t.video) {
    // 精简歌单响应不得清除同一录音、同一发行版已知的专辑信息。
    if (
      !t.remote.releaseId ||
      !old.remote.releaseId ||
      String(t.remote.releaseId) === String(old.remote.releaseId)
    ) {
      if (t.source === 'NC') {
        t.artist ||= old.artist
        t.duration ||= old.duration
        t.remote.artist ||= t.artist
        t.remote.duration ||= t.duration
        if (!Array.isArray(t.remote.credits) || !t.remote.credits.length)
          t.remote.credits = old.remote.credits
        t.remote.listenerCount ??= old.remote.listenerCount
      }
      t.album ||= old.album
      t.remote.albumName ||= t.album
      t.remote.releaseId ||= old.remote.releaseId
      if (!t.remote.albumThumbUrl && old.remote.albumThumbUrl) {
        t.remote.albumThumbUrl = old.remote.albumThumbUrl
        t.cover ||= old.cover
      }
      if (
        old.remote.songSections &&
        t.remote.hash === old.remote.hash &&
        (!t.duration || !old.duration || Math.abs(t.duration - old.duration) <= 1)
      )
        t.remote.songSections ??= old.remote.songSections
    }
    t.lastQuality ??= old.lastQuality
    if (!boundMv(t)) {
      const mvId = boundMv(old)
      if (mvId) t.remote.mvId = mvId
    }
    if (catalogueQuality(t.source, t.remote) === undefined) {
      const known = catalogueQuality(t.source, old.remote)
      if (known !== undefined) t.remote.qualityType = known
    }
  }
}
