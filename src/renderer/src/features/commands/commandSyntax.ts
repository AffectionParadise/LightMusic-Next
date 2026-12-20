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

// One compact string per block of occurrences. A term cannot contain
// whitespace, so newlines can delimit rows after replacing embedded ones.
// Normalize a block at once and skip blocks that lack the longest term.
// No string or weak-map entry per track, or extra index per view.
const blockSize = 256
export function queueTextSearch(all: string[], trackAt: (i: number) => Track | undefined) {
  const blocks: string[] = []
  function build(start: number) {
    const fields: string[] = []
    const end = Math.min(all.length, start + blockSize)
    for (let i = start; i < end; i++) {
      const t = trackAt(i)
      fields.push(t?.title ?? '', ' ', t?.artist ?? '', ' ', t?.album ?? '', '\n')
    }
    // Track fields are the even slots. The separators remain intact.
    for (let i = 0; i < fields.length; i += 2) {
      if (fields[i].includes('\n')) fields[i] = fields[i].replaceAll('\n', ' ')
    }
    return fields.join('').normalize('NFKC').toLowerCase()
  }
  return (keys: string[], query: string) => {
    if (!keys.length) return []
    const words = normalize(query)
      .split(/\s+/)
      .sort((a, b) => b.length - a.length)
    if (!words[0]) return keys.slice()
    const offset = all.length - keys.length
    const ordered = keys === all || (offset >= 0 && keys.every((key, i) => all[i + offset] === key))
    const hits: string[] = []
    for (let start = ordered ? offset - (offset % blockSize) : 0; start < all.length; start += blockSize) {
      const text = (blocks[start / blockSize] ??= build(start))
      let pos = text.indexOf(words[0])
      if (pos < 0) continue
      let row = start,
        from = 0
      while (pos >= 0 && pos < text.length) {
        let end = text.indexOf('\n', from)
        while (end < pos) {
          from = end + 1
          row++
          end = text.indexOf('\n', from)
        }
        if (!ordered || row >= offset) {
          if (words.length === 1) hits.push(all[row])
          else {
            const value = text.slice(from, end)
            if (words.every((word) => value.includes(word))) hits.push(all[row])
          }
        }
        from = end + 1
        row++
        pos = text.indexOf(words[0], from)
      }
    }
    if (ordered || !hits.length) return hits
    const selected = new Set(hits)
    return keys.filter((key) => selected.has(key))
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
