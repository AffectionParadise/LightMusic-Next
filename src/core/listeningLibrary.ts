import type { State } from '../shared/model'
import { channels } from '../shared/sources'
import { topGroups, type PlayGroup } from './listeningDetails'

export type LibraryDimension = 'album' | 'genre' | 'decade' | 'tempo' | 'liked'
type LibraryGroup = PlayGroup & { source?: string; releaseId?: string }
export type ListeningLibrary = Record<LibraryDimension, { knownMs: number; groups: LibraryGroup[] }>

function tag(raw: unknown) {
  if (typeof raw !== 'string') return ''
  const name = raw.trim().slice(0, 160).replace(/\s+/g, ' ')
  return /^(unknown( album| genre)?|n\/a|未知(专辑|曲风)?|未标注|无)$/i.test(name) ? '' : name
}

function dimension() {
  const groups = new Map<string, number>()
  let knownMs = 0
  function add(key: string, ms: number) {
    knownMs += ms
    groups.set(key, (groups.get(key) ?? 0) + ms)
  }
  function result(label?: (key: string) => Omit<LibraryGroup, 'ms'>) {
    const rows = topGroups(groups, knownMs)
    return {
      knownMs,
      groups: label ? rows.map((row) => (row.other ? row : { ...label(row.name), ms: row.ms })) : rows
    }
  }
  return { add, result }
}

// Consume each credited track once, including tracks whose individual plays expired.
// Only join the current library by id. Missing data remains outside the known subtotal.
export function libraryStatistics(state: Pick<State, 'tracks' | 'lists'>, year: number) {
  const favorites = state.lists.find((list) => list.id === 'liked')
  const liked = favorites && new Set(favorites.ids)
  const albums = dimension()
  const releases = new Map<string, { name: string; source: string; releaseId: string }>()
  const genres = dimension()
  const names = new Map<string, string>()
  const primaryTags = new Map<string, string>()
  const decades = dimension()
  const tempos = dimension()
  const saved = dimension()

  function add(id: string, ms: number) {
    const track = Object.hasOwn(state.tracks, id) ? state.tracks[id] : undefined
    if (!track || track.id !== id || track.video) return
    if (liked) saved.add(liked.has(id) ? 'yes' : 'no', ms)
    const { source, releaseId, year: released, bpm } = track
    if (
      typeof source === 'string' &&
      Object.hasOwn(channels, source) &&
      typeof releaseId === 'string' &&
      /^[a-zA-Z0-9_][\w-]{0,119}$/.test(releaseId) &&
      !/^(0+|null|undefined|unknown)$/i.test(releaseId)
    ) {
      const key = source + ':' + releaseId
      if (!releases.get(key)?.name) releases.set(key, { name: tag(track.album), source, releaseId })
      albums.add(key, ms)
    }
    if (typeof released === 'number' && Number.isInteger(released) && released >= 1000 && released <= year)
      decades.add(String(Math.floor(released / 10) * 10), ms)
    if (typeof bpm === 'number' && Number.isFinite(bpm) && bpm > 0 && bpm <= 400)
      tempos.add(bpm < 80 ? 'low' : bpm < 100 ? '80' : bpm < 120 ? '100' : bpm < 140 ? '120' : 'high', ms)
    // A multi-value field contributes once. Keep literal names like R&B intact.
    const raw = track.genre
    if (typeof raw === 'string' && raw) {
      let key = primaryTags.get(raw)
      if (key === undefined) {
        const genre = tag(tag(raw).split(/[,，;；、/|]/, 1)[0])
        key = genre.toLowerCase()
        primaryTags.set(raw, key)
        if (key && !names.has(key)) names.set(key, genre)
      }
      if (key) genres.add(key, ms)
    }
  }
  function result(): ListeningLibrary {
    return {
      album: albums.result((key) => releases.get(key)!),
      genre: genres.result((key) => ({ name: names.get(key)! })),
      decade: decades.result(),
      tempo: tempos.result(),
      liked: saved.result()
    }
  }
  return { add, result }
}
