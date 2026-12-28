import { basename, extname } from 'node:path'
import type { Local } from '../../shared/model'

// 旧 MPEG 解析器可能仅误检几帧就标为已检查，启动时只复查这些条目。
export function needsContainerCheck(t: Local) {
  return !t.containerChecked && t.duration < 1 && !!t.path && /\.mp3$/i.test(t.path)
}

export function restoreContainer(t: Local, found: Local) {
  if (!t.path || !needsContainerCheck(t) || !found.qualityChecked) return
  if (found.duration < 1) t.containerChecked = true
  if (!found.duration || found.format === 'MP3') return
  t.duration = found.duration
  t.format = found.format
  // 保留曲库手动编辑，仅替换缺失或源自文件名的标题。
  if (found.tagTitle && !t.tagTitle && (!t.title || t.title === basename(t.path, extname(t.path)))) {
    t.title = found.title
    t.tagTitle = found.tagTitle
  }
  if (!t.artist) {
    t.artist = found.artist
    t.artists = found.artists
  }
  t.album ||= found.album
  t.albumArtist ||= found.albumArtist
  t.year ??= found.year
  t.genre ||= found.genre
  t.composer ||= found.composer
  t.trackNo ??= found.trackNo
  t.trackTotal ??= found.trackTotal
  t.discNo ??= found.discNo
  t.discTotal ??= found.discTotal
  t.rating ??= found.rating
  t.bpm ??= found.bpm
  t.musicalKey ||= found.musicalKey
  t.version ||= found.version
  t.replayGain ??= found.replayGain
  t.albumGain ??= found.albumGain
  t.trackPeak ??= found.trackPeak
  t.albumPeak ??= found.albumPeak
  t.chapters ??= found.chapters
  if (!t.lyric) {
    t.lyric = found.lyric
    t.lyricKind = found.lyricKind
  }
  if (!t.cover && found.cover) t.coverSource = found.coverSource
}
