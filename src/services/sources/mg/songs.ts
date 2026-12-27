import { miguCover } from '../../catalogue/miguInfo'
import { songFields } from '../../catalogue/songFields'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { metadata, seconds, type Row } from '../../catalogue/catalogue'
import { remoteTrack, rowsOf, obj, clean, credits } from '../../media/remote'
import { playCount } from '../../../shared/playCount'
import type { Local } from '../../../shared/model'

// Migu sometimes supplies one aggregate ID for a whole duet. It cannot
// identify either performer. Keep both names available for search.
export function miguCredits(rows: unknown) {
  return credits(rows).flatMap(credit => credit.name.includes('、')
    ? credit.name.split('、').map(name => ({ name: name.trim(), id: '' })).filter(c => c.name)
    : [credit]
  ).slice(0, 30)
}

export function miguTrack(entry: Row) {
  const t = { ...entry, ...obj(entry.songItem) }
  const artists = rowsOf(t.artists || t.singerList || t.singers)
  const names = clean(t.singer).split('|')
  const ids = clean(t.singerId).split('|')
  const singers = miguCredits(
    artists.length
      ? artists.map((a) => ({ ...a, id: a.singerId || a.id }))
      : names.map((name, i) => ({ name, id: ids[i] }))
  )
  const video = rowsOf(t.relatedSongs).find((item) => item.resourceType === 'D')
  return metadata(
    remoteTrack(
      'MG',
      t.copyrightId,
      t.songName || t.txt,
      singers.length ? singers : t.singers || clean(t.singer || t.txt2).replace(/\|/g, ' / '),
      (typeof t.album === 'string' ? t.album : obj(t.album).name) || t.albumName || t.txt3,
      seconds(t.length || t.duration)
    ),
    miguCover(t.img3, t.albumImgs, t.img, t.img2, t.img1),
    {
      qualityType: catalogueQuality('MG', t),
      contentId: t.contentId,
      releaseId: t.albumId,
      credits: singers,
      songId: t.songId,
      playCount: playCount(obj(t.opNumItem).playNum) ?? playCount(t.playNumDesc),
      disc: clean(t.disc) || undefined,
      trackNumber: clean(t.trackNumber) || undefined,
      mvId: t.mvId || video?.productId
    }
  )
}
// Never copy access flags, response URLs or another edition's identifiers.
export function completeMiguTrack(track: Local, row: Row) {
  const remote = track.remote
  if (
    track.video ||
    track.source !== 'MG' ||
    !remote ||
    !row.copyrightId ||
    ![row.copyrightId, row.songId, row.contentId].some((id) => id != null && id === remote.id)
  )
    return
  const [fresh] = songFields(miguTrack(row), row)
  if (!fresh?.remote) return
  for (const key of [
    'albumThumbUrl',
    'contentId',
    'songId',
    'releaseId',
    'playCount',
    'songSections',
    'disc',
    'trackNumber',
    'mvId',
    'qualityType'
  ]) {
    if ((remote[key] == null || remote[key] === '') && fresh.remote[key] != null)
      remote[key] = fresh.remote[key]
  }
  const by = rowsOf(fresh.remote.credits)
  const current = rowsOf(remote.credits)
  if (
    by.length &&
    (!current.length ||
      (by.length >= current.length && current.some((a) => !a.id) && by.every((a) => a.id)))
  ) {
    remote.credits = by
    if (!track.artist || by.length > current.length) track.artist = remote.artist = fresh.artist
  }
  if (!track.album && fresh.album) remote.albumName = track.album = fresh.album
  if (!track.duration && fresh.duration) track.duration = fresh.duration
  if (track.duration) remote.duration = track.duration
}
