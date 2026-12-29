import { sameLocalFile } from './mergeTrack'
import type { ImportedSong } from '../../shared/connections'
import { appendUnique } from '../../core/lists'
import { scan } from '../playback/localConversion'
import type { Library } from './library'

export function createHomeImport(library: () => Library, cache: string, closed: () => boolean) {
  return async function addHomeRecording(
    path: string,
    entry: { title: string; artist: string; album: string },
    serverSong?: ImportedSong
  ) {
    if (closed()) throw Error('cancelled')
    const lib = library()
    const s = lib.s
    const [item] = await scan([path], { ...s.prefs, minimum: 0, recursive: false }, cache)
    if (closed() || library() !== lib || lib.s !== s) throw Error('cancelled')
    const list = s.lists.find((l) => l.id === 'local')
    if (!item || !list || !(item.duration > 0)) throw Error('badData')
    item.title = entry.title || item.title
    item.artist = entry.artist || item.artist
    item.album = entry.album || item.album
    if (serverSong) {
      const previous = sameLocalFile(item, lib.data[item.id]) ? lib.data[item.id] : undefined
      item.lyric ||= previous?.lyric || serverSong.lyric
      item.translation ||=
        (item.lyric === previous?.lyric ? previous?.translation : undefined) ||
        (item.lyric === serverSong.lyric ? serverSong.translation : undefined)
      item.remote = { ...item.remote, navidrome: true }
    }
    lib.add([item])
    list.ids = appendUnique(list.ids, [item.id])
  }
}
