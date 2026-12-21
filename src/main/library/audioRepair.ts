import { basename, extname } from 'node:path'
import type { Local } from '../../shared/model'

// The old MPEG parser could report only a few accidental frames, then mark
// the library entry as checked. Only revisit this subset on startup.
export function needsContainerCheck(t: Local) {
  return !t.containerChecked && t.duration < 1 && !!t.path && /\.mp3$/i.test(t.path)
}

export function restoreContainer(t: Local, found: Local) {
  if (!t.path || !needsContainerCheck(t) || !found.qualityChecked) return
  if (found.duration < 1) t.containerChecked = true
  if (!found.duration || found.format === 'MP3') return
  t.duration = found.duration
  t.format = found.format
  // Keep manual library edits. Replace only an absent or filename-derived title.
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
