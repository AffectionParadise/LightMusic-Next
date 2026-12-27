import type { Track } from '../shared/model'
import type { MusicRow } from './localMusic'
export const browseViews = ['songs', 'albums', 'artists', 'folders', 'genres', 'recent'] as const
export type BrowseView = (typeof browseViews)[number]
export type MusicGroup = {
  key: string
  name: string
  detail: string
  cover?: string
  rows: MusicRow[]
  year?: number
}
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const normalized = (s: string) => s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
const groupKey = (id: string) => 'group:' + id
export function performers(t: Track) {
  const names = t.artists?.length ? t.artists : [t.artist]
  return [
    ...new Set(
      names
        .flatMap((a) => a.split(/、|;|；|\s+[/&+]\s+|\s+(?:feat\.?|ft\.?)\s+/i))
        .map((a) => a.trim())
        .filter(Boolean)
    )
  ]
}
export function releaseKey(t: Track) {
  if (t.libraryGroup?.album) return groupKey(t.libraryGroup.album.id)
  // Untagged music belongs to its own folder. Never merge unrelated "unknown" albums.
  return t.album
    ? JSON.stringify([
        normalized(t.album),
        normalized(t.albumArtist || t.artist || t.folderId || ''),
        t.year || 0
      ])
    : 'folder:' + (t.folderId || t.id)
}
export function musicGroups(rows: MusicRow[], view: BrowseView, en = false) {
  const groups = new Map<string, MusicGroup>()
  if (view === 'songs' || view === 'recent') return []
  let last: Track | undefined, lastKey = ''
  for (const row of rows) {
    const t = row.t
    function put(key: string, name: string, detail = '') {
      let group = groups.get(key)
      if (!group) {
        group = { key, name, detail, rows: [], year: view === 'albums' ? t.year : undefined }
        groups.set(key, group)
      }
      group.cover ||= t.cover
      group.rows.push(row)
    }
    if (view === 'albums') {
      if (!last || !t.album || !sameRelease(last, t)) lastKey = releaseKey(t)
      last = t
      const album = t.libraryGroup?.album
      put(
        lastKey,
        album?.name || t.album || t.folder?.split('/').at(-1) || (en ? 'Unknown album' : '未知专辑'),
        album ? (en ? 'Custom group' : '自定义分组') : t.album ? t.albumArtist || t.artist : en ? 'Untagged album' : '缺少专辑标签'
      )
    } else if (view === 'artists') {
      const people = performers(t)
      const custom = t.libraryGroup?.artist
      if (custom) put(groupKey(custom.id), custom.name, t.artist || (en ? 'Custom group' : '自定义分组'))
      else if (!people.length) put('', en ? 'Unknown artist' : '未知歌手')
      const seen = new Set<string>()
      for (const artist of custom ? people.slice(1) : people) {
        const key = normalized(artist)
        if (!seen.has(key)) put(key, artist)
        seen.add(key)
      }
    } else if (view === 'folders') {
      const parts = t.folder?.split('/') ?? []
      const name = parts.pop() || (en ? 'Other' : '其他')
      put(t.folderId || t.folder || '', name, parts.join(' › '))
    } else put(t.genre?.toLowerCase() || '', t.genre || (en ? 'Unknown genre' : '未知流派'))
  }
  return [...groups.values()].sort(
    (a, b) => collator.compare(a.name, b.name) || collator.compare(a.detail, b.detail)
  )
}
export function sequence(a: MusicRow, b: MusicRow) {
  const x = a.t,
    y = b.t
  return (
    (x.discNo || 1) - (y.discNo || 1) ||
    (x.trackNo || Infinity) - (y.trackNo || Infinity) ||
    collator.compare(x.filename || x.title, y.filename || y.title)
  )
}
export function groupOrder(rows: MusicRow[], view: BrowseView) {
  if (view === 'recent') return rows.slice().sort((a, b) => (b.t.addedAt || 0) - (a.t.addedAt || 0))
  if (view === 'albums' || view === 'folders') return rows.slice().sort(sequence)
  if (view === 'artists')
    return rows
      .slice()
      .sort(
        (a, b) =>
          (b.t.year || 0) - (a.t.year || 0) || collator.compare(a.t.album, b.t.album) || sequence(a, b)
      )
  return rows
}
function sameRelease(a: Track, b: Track) {
  if (a.libraryGroup?.album || b.libraryGroup?.album)
    return a.libraryGroup?.album?.id === b.libraryGroup?.album?.id
  return a.album === b.album && a.year === b.year &&
    (a.albumArtist || a.artist || a.folderId) === (b.albumArtist || b.artist || b.folderId)
}
export function musicCounts(rows: MusicRow[]) {
  const albums = new Set<string>(),
    artists = new Set<string>()
  let previous: Track | undefined
  const parsed = new Set<string>()
  for (const { t } of rows) {
    if ((t.album || t.libraryGroup?.album) && (!previous || !sameRelease(previous, t)))
      albums.add(releaseKey(t))
    previous = t
    const custom = t.libraryGroup?.artist
    if (custom) artists.add(groupKey(custom.id))
    else if (!t.artists?.length) {
      if (parsed.has(t.artist)) continue
      if (parsed.size < 8192) parsed.add(t.artist)
    }
    const names = performers(t)
    for (const artist of custom ? names.slice(1) : names) artists.add(normalized(artist))
  }
  return { albums: albums.size, artists: artists.size }
}
