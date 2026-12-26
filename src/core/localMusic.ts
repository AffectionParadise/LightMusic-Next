import type { Track } from '../shared/model'

export type MusicRow = { t: Track; i: number }
export type MusicFilter = Partial<
  Record<
    | 'tags'
    | 'format'
    | 'quality'
    | 'cover'
    | 'lyrics'
    | 'state'
    | 'played'
    | 'min'
    | 'max'
    | 'yearFrom'
    | 'yearTo'
    | 'genre'
    | 'minBpm'
    | 'maxBpm'
    | 'media',
    string
  >
>
export const cleanMusicText = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, '')
export const musicTerms = (q: string) => q.trim().split(/\s+/).map(cleanMusicText).filter(Boolean)
export const searchFields = (t: Track) =>
  [t.title, t.artist, t.album, t.filename, t.genre, t.format, t.folder, t.albumArtist, t.version]
    .filter(Boolean)
    .join('\n')
export type MusicIndex = { raw: string[]; text: string[] }
export function musicIndex(rows: MusicRow[], prior?: MusicIndex): MusicIndex {
  const raw: string[] = [],
    text: string[] = []
  let same = prior?.raw.length === rows.length
  for (let i = 0; i < rows.length; i++) {
    const fields = searchFields(rows[i].t)
    raw.push(fields)
    if (prior?.raw[i] === fields) text.push(prior.text[i])
    else {
      same = false
      // Normalize once. Join compact runs here so the first keystroke doesn't
      // need to flatten a chain of strings for every song in the library.
      // Plain Latin and unified Han metadata is already in compatibility
      // normal form. Keep newline boundaries in both paths.
      text.push(/[^a-zA-Z0-9\u4e00-\u9fff ._\n-]/.test(fields)
        ? fields.normalize('NFKC').toLowerCase().split(/[^\S\n]+|\p{P}+/gu).join('')
        : fields.toLowerCase().split(/[ ._-]+/).join(''))
    }
  }
  return same && prior ? prior : { raw, text }
}
export const matchesWords = (text: string, terms: string[]) => terms.every((term) => text.includes(term))
export const highResolution = (t: Track) =>
  t.lossless && (t.bitDepth ?? 0) >= 24 && (t.sampleRate ?? 0) > 48000
export function matchesMusic(t: Track, f: MusicFilter, played: Set<string>, liked: Set<string>) {
  if (
    (f.tags === 'incomplete' && (t.video || (t.tagTitle && t.artist && t.album))) ||
    (f.tags === 'matched' && !t.matchedFields?.length) ||
    (f.tags === 'unchecked' && (t.video || t.lyricKind))
  )
    return false
  if (f.format && t.format.toUpperCase() !== f.format) return false
  if (f.genre && t.genre !== f.genre) return false
  if (
    (f.quality === 'lossless' && !t.lossless) ||
    (f.quality === 'hires' && !highResolution(t)) ||
    (f.quality === 'lossy' && t.lossless !== false)
  )
    return false
  if (f.cover && !!t.cover !== (f.cover === 'yes')) return false
  if (f.state && !!t.missing !== (f.state === 'missing')) return false
  if (f.media && !!t.video !== (f.media === 'video')) return false
  if (f.lyrics && (f.lyrics === 'any' ? !t.lyricKind || t.lyricKind === 'none' : t.lyricKind !== f.lyrics))
    return false
  if (f.played && (f.played === 'liked' ? !liked.has(t.id) : played.has(t.id) !== (f.played === 'yes')))
    return false
  if (
    (f.min && !(t.duration >= Number(f.min))) ||
    (f.max && !(t.duration > 0 && t.duration <= Number(f.max)))
  )
    return false
  if (
    (f.yearFrom && (!t.year || t.year < Number(f.yearFrom))) ||
    (f.yearTo && (!t.year || t.year > Number(f.yearTo)))
  )
    return false
  if (
    (f.minBpm && (!t.bpm || t.bpm < Number(f.minBpm))) ||
    (f.maxBpm && (!t.bpm || t.bpm > Number(f.maxBpm)))
  )
    return false
  return true
}

// Repeated songs in playlists are distinct entries. Never reuse an index
// when listening for new files, changing a filter, or updating tags.
export function rowKeys(rows: MusicRow[], queue?: { key: string }[]) {
  const counts = new Map<string, number>()
  return rows.map(({ t, i }) => {
    if (queue) return queue[i].key
    const n = counts.get(t.id) ?? 0
    counts.set(t.id, n + 1)
    return n + '|' + t.id
  })
}
export function visibleRows(keys: string[], selection: string[]) {
  if (!selection.length) return []
  const wanted = new Set(selection)
  const found = new Map<string, number>()
  keys.forEach((key, i) => {
    if (wanted.has(key)) found.set(key, i)
  })
  return selection.flatMap((k) => (found.has(k) ? [found.get(k)!] : []))
}
export function shuffledIds(ids: string[]) {
  const copy = ids.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
export function musicBytes(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB'
  const unit = bytes >= 1073741824 ? 1073741824 : 1048576
  return (bytes / unit).toFixed(1) + (unit === 1048576 ? ' MB' : ' GB')
}
