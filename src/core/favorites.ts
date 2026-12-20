import { entityKey, type Entity, type State, type Track } from '../shared/model'
import { sourceName } from '../shared/catalogue'
import { canAttemptPlayback } from '../shared/sources'

export const categories = ['song', 'mv', 'playlist', 'album', 'artist', 'rank', 'radio', 'user'] as const
export type Category = (typeof categories)[number]
export const favoriteSorts = ['manual', 'recent', 'title', 'artist'] as const
export type FavoriteSort = (typeof favoriteSorts)[number]
export type FavoriteInfo = { at?: number; pinned?: boolean }
export type FavoriteMeta = Record<string, FavoriteInfo>
export type FavoriteView = Partial<Record<Category, FavoriteSort>>
export type FavoriteNotice = { id: number; message: string; key?: string; undo?: number; error?: boolean }
export type FavoriteCommand =
  | { type: 'favoriteUndo'; id: number; hold?: boolean }
  | { type: 'favoritePin'; key: string; value: boolean }
  | { type: 'favoriteSort'; kind: Category; sort: FavoriteSort }
  | { type: 'favoriteCopy'; items: string[]; target?: string; name?: string }
  | { type: 'favoriteOrder'; items: string[]; snapshot: string[] }
  | { type: 'favoriteRemove'; keys: string[] }
  | { type: 'favoriteReplay' }
type Collection = Pick<State, 'lists' | 'tracks' | 'favorites'>
export const trackKey = (id: string) => 't:' + id
export const resourceKey = (e: Entity) => 'e:' + entityKey(e)
export function favoriteIds(s: Collection) {
  return s.lists.find((l) => l.id === 'liked')?.ids ?? []
}
export function songIds(ids: string[], tracks: Record<string, Track>) {
  return ids.filter((id) => Object.hasOwn(tracks, id) && !tracks[id].video)
}
export function favoriteKeys(s: Collection) {
  return new Set([...favoriteIds(s).map(trackKey), ...s.favorites.map(resourceKey)])
}
export function readMeta(raw: unknown, keys: Set<string>, now = Date.now()) {
  const out: FavoriteMeta = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, value] of Object.entries(raw)) {
    if (!keys.has(key) || !value || typeof value !== 'object') continue
    const item: FavoriteInfo = {}
    if (Number.isSafeInteger(value.at) && value.at > 0 && value.at <= now) item.at = value.at
    if (value.pinned === true) item.pinned = true
    if (item.at || item.pinned) out[key] = item
  }
  return out
}
export function readViews(raw: unknown) {
  const out: FavoriteView = {}
  if (raw && typeof raw === 'object')
    for (const k of categories) {
      const sort = Reflect.get(raw, k)
      if (favoriteSorts.includes(sort)) out[k] = sort
    }
  return out
}
export type FavoriteRow = {
  key: string
  kind: Category
  title: string
  by: string
  source: string
  track?: Track
  entity?: Entity
  text: string
  name: string
  position: number
  at?: number
  pinned?: boolean
}
export const normalizeFavorite = (value: string) =>
  value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')
export function buildFavorites(s: Collection & { favoriteMeta?: FavoriteMeta }) {
  const rows: FavoriteRow[] = []
  const seen = new Set<string>()
  const positions = new Map<Category, number>()
  function add(
    kind: Category,
    key: string,
    title: string,
    by: string,
    source: string,
    track?: Track,
    entity?: Entity
  ) {
    if (seen.has(key)) return
    seen.add(key)
    const position = positions.get(kind) ?? 0
    positions.set(kind, position + 1)
    const name = normalizeFavorite(title)
    const text = normalizeFavorite(
      [
        title,
        by,
        source,
        source ? sourceName(source) : '',
        track?.album,
        track?.tagTitle,
        track?.albumArtist,
        track?.version,
        track?.filename,
        track?.credits?.map((c) => c.name).join(' '),
        !source ? '本地 local' : ''
      ].join(' ')
    )
    rows.push({
      kind,
      key,
      title,
      by,
      source,
      track,
      entity,
      text,
      name,
      position,
      ...s.favoriteMeta?.[key]
    })
  }
  for (const id of favoriteIds(s)) {
    const t = s.tracks[id]
    if (t && Object.hasOwn(s.tracks, id))
      add(t.video ? 'mv' : 'song', trackKey(id), t.title, t.artist, t.source || '', t)
  }
  for (const e of s.favorites) add(e.kind, resourceKey(e), e.name, e.by, e.source || 'NC', undefined, e)
  return rows
}
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
export function searchFavorites(rows: FavoriteRow[], term: string) {
  const q = normalizeFavorite(term)
  if (!q) return rows
  const words = q.split(' ')
  const groups: FavoriteRow[][] = [[], [], []]
  for (const row of rows) {
    if (words.every((w) => row.text.includes(w)))
      groups[row.name === q ? 0 : row.name.startsWith(q) ? 1 : 2].push(row)
  }
  return groups.flat()
}
export function orderFavorites(rows: FavoriteRow[], sort: FavoriteSort, searching = false) {
  if (searching || (sort === 'manual' && !rows.some((r) => r.pinned))) return rows
  return rows.slice().sort((a, b) => {
    const pinned = Number(!!b.pinned) - Number(!!a.pinned)
    if (pinned) return pinned
    if (sort === 'recent') return (b.at ?? 0) - (a.at ?? 0)
    if (sort === 'title') return collator.compare(a.title, b.title)
    if (sort === 'artist') return collator.compare(a.by, b.by) || collator.compare(a.title, b.title)
    return 0
  })
}
export const favoritePlayable = (t?: Track) => !!t && !t.missing && !t.restricted && canAttemptPlayback(t)
export function suspectDuplicates(rows: FavoriteRow[]) {
  const seen = new Map<string, string>(),
    matches = new Set<string>()
  for (const r of rows) {
    if (!r.track || !r.name || !r.by) continue
    const key = JSON.stringify([r.kind, r.name, normalizeFavorite(r.by)])
    const earlier = seen.get(key)
    if (earlier) {
      matches.add(earlier)
      matches.add(r.key)
    } else seen.set(key, r.key)
  }
  return matches
}
export function restorePositions<T>(
  current: T[],
  removed: { item: T; index: number }[],
  key: (item: T) => string
) {
  const existing = new Set(current.map(key))
  const out: T[] = []
  let i = 0
  for (const { item, index } of removed) {
    if (existing.has(key(item))) continue
    while (i < current.length && out.length < index) out.push(current[i++])
    out.push(item)
    existing.add(key(item))
  }
  return out.concat(current.slice(i))
}
