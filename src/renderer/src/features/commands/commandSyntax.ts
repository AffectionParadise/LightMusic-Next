import type { State, Track } from '../../../../shared/model'
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().trim()
export function queueMatches(title: string, artist: string, album: string, index: number, query: string) {
  if (/^#\d+$/.test(query)) return Number(query.slice(1)) === index + 1
  const value = normalize([title, artist, album].join(' '))
  return normalize(query)
    .split(/\s+/)
    .every((word) => value.includes(word))
}

export type BatchAction = 'next' | 'end' | 'remove'
const flags: Record<string, BatchAction> = {
  next: 'next',
  end: 'end',
  remove: 'remove',
  rm: 'remove',
  delete: 'remove'
}
export function parseQueue(text: string) {
  const filters: { artist?: string; album?: string } = {}
  const words: string[] = []
  let action: BatchAction | undefined
  let invalid = false
  for (const token of text.match(/(?:[^\s"]+|"(?:\\.|[^"\\])*")+/g) ?? []) {
    if (token.startsWith('--')) {
      const flag = token.slice(2).toLowerCase()
      if (action || !Object.hasOwn(flags, flag)) invalid = true
      else action = flags[flag]
    } else if (token.startsWith('@')) {
      const m = /^@(artist|album)[:：](.+)$/i.exec(token)
      if (!m) {
        invalid = true
        continue
      }
      const field = m[1].toLowerCase() as keyof typeof filters
      const value = m[2].replace(/^"|"$/g, '').replace(/\\"/g, '"').trim().toLowerCase()
      if (!value || filters[field]) invalid = true
      filters[field] = value
    } else words.push(token.replace(/^"|"$/g, ''))
  }
  if ((text.match(/(?<!\\)"/g)?.length ?? 0) % 2) invalid = true
  return { action, invalid, ...filters, query: words.join(' ') }
}
// Public track objects are replaced on edits. A weak key lets discarded
// libraries and old track versions release their normalized search fields.
const searchable = new WeakMap<Track, string>()
function searchText(track: Track) {
  let text = searchable.get(track)
  if (text === undefined) {
    text = normalize([track.title, track.artist, track.album].join(' '))
    searchable.set(track, text)
  }
  return text
}

// Materialize the ordered strings only when someone actually searches.
// Further keystrokes scan contiguous strings without two map lookups per row.
export function queueTextSearch(byKey: Pick<Map<string, { track: Track }>, 'get'>) {
  const views = new WeakMap<string[], string[]>()
  return (keys: string[], query: string) => {
    let fields = views.get(keys)
    if (!fields) {
      fields = keys.map((key) => {
        const track = byKey.get(key)?.track
        return track ? searchText(track) : ''
      })
      views.set(keys, fields)
    }
    const words = normalize(query).split(/\s+/)
    const hits: string[] = []
    scan: for (let i = 0; i < fields.length; i++) {
      for (const word of words) if (!fields[i].includes(word)) continue scan
      hits.push(keys[i])
    }
    return hits
  }
}

export function queueMatcher(filter: ReturnType<typeof parseQueue>) {
  const number = /^#\d+$/.test(filter.query) ? Number(filter.query.slice(1)) : undefined
  const words = normalize(filter.query).split(/\s+/)
  return (track: Track, index: number) => {
    if (filter.invalid || (number != null && number !== index + 1)) return false
    if (filter.artist && !track.artist.toLowerCase().includes(filter.artist)) return false
    if (filter.album && !track.album?.toLowerCase().includes(filter.album)) return false
    if (number != null || !filter.query) return true
    const text = searchText(track)
    for (const word of words) if (!text.includes(word)) return false
    return true
  }
}

export function matchesQueue(track: Track, index: number, filter: ReturnType<typeof parseQueue>) {
  return queueMatcher(filter)(track, index)
}

// Reorder occurrences by queue key, not track ID. The current occurrence
// remains the anchor when moving matches immediately after it.
export function moveMatches(queue: State['queue'], current: string, ids: string[], where: 'next' | 'end') {
  const moving = new Set(ids)
  if (where === 'next') moving.delete(current)
  const rest: string[] = [],
    picks: string[] = []
  for (const { key } of queue) (moving.has(key) ? picks : rest).push(key)
  const at = where === 'next' ? rest.indexOf(current) + 1 : rest.length
  return [...rest.slice(0, at), ...picks, ...rest.slice(at)]
}
export function searchArgument(text: string) {
  const site = /^@(?:source:)?([a-z0-9]+)(?:\s+|$)/i.exec(text)
  return { source: site?.[1].toUpperCase(), query: site ? text.slice(site[0].length) : text }
}
export const searchModes = {
  search: ['music', '搜索歌曲', 'Search music', 'search'],
  searchLyrics: ['lyricSearch', '搜索歌词', 'Search lyrics', 'lyricsearch'],
  searchArtist: ['artist', '搜索歌手', 'Search artists', 'artist'],
  searchAlbum: ['album', '搜索专辑', 'Search albums', 'album'],
  searchPlaylist: ['playlist', '搜索歌单', 'Search playlists', 'playlist'],
  searchRadio: ['radio', '搜索电台', 'Search radio', 'radio'],
  searchProgram: ['programSearch', '搜索节目', 'Search episodes', 'episode'],
  searchMv: ['mv', '搜索视频', 'Search videos', 'mv'],
  searchUser: ['user', '搜索用户', 'Search users', 'user']
} as const
