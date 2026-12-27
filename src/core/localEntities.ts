import type { State } from '../shared/model'
import { cleanMusicText, matchesWords, musicTerms, type MusicRow } from './localMusic'
import { musicGroups } from './musicGroups'

export type LocalMatch = {
  kind: 'album' | 'playlist'
  key: string
  name: string
  detail: string
  cover?: string
  count: number
  search: string
}

// Group on the unfiltered rows once per search session. A filename match alone
// must not turn every album and list containing that song into a name match.
export function localAlbums(rows: MusicRow[], en: boolean): LocalMatch[] {
  return musicGroups(rows, 'albums', en).map(({key,name,detail,year,cover,rows}) => {
    const text = [name, year, detail]
    if (rows[0]?.t.libraryGroup?.album) {
      for (const { t } of rows) text.push(t.albumArtist || t.artist)
    }
    return {key, kind:'album', name, detail:[detail,year].filter(Boolean).join(' · '),
      cover, count:rows.length, search:cleanMusicText(text.join('\n'))}
  })
}

export function localMatches(albums: LocalMatch[], {lists,tracks}: Pick<State,'lists'|'tracks'>, query: string) {
  const terms = musicTerms(query)
  const playlists: LocalMatch[] = []
  if (!terms.length) return {albums:[], playlists}
  for (const list of lists) {
    if (list.id === 'local' || list.id === 'liked') continue
    const search = cleanMusicText(list.title)
    if (!matchesWords(search, terms)) continue
    const first = list.ids.find(id => tracks[id]?.cover)
    playlists.push({kind:'playlist', key:list.id, name:list.title, detail:'',
      cover:first ? tracks[first].cover : undefined, count:list.ids.length, search})
  }
  return { albums:albums.filter(album => matchesWords(album.search,terms)), playlists }
}
