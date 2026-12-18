import { hitKey } from '../core/searchOrder'
import type { CatalogueTrack, Entity } from './model'

export const searchKinds = [
  'music',
  'artist',
  'album',
  'playlist',
  'lyricSearch',
  'programSearch',
  'mv',
  'radio',
  'user'
] as const
export type SearchRequest = {
  kind: string
  term: string
  source: string
  page: number
  category?: string
  retry?: boolean
  ended?: string[]
  originalOrder?: boolean
}
export type SearchPage = {
  songs: CatalogueTrack[]
  items: Entity[]
  failed: string[]
  ended: string[]
  responded: number
  issues: Record<string, string>
  more: boolean
  total?: number
  categories?: string[]
  notes?: string[]
}
export function isLookup(kind: string) {
  return searchKinds.some((id) => id === kind)
}

// A provider that ignores the offset can still return a full-looking last page.
// Track exhaustion per provider, even when a different provider added results.
export function repeatedSites(previous: (CatalogueTrack | Entity)[], page: SearchPage) {
  const prior = new Set(previous.map(hitKey))
  const rows = [...page.songs, ...page.items]
  const returned = new Set(rows.map((t) => t.source).filter((k): k is string => !!k))
  for (const t of rows) if (t.source && !prior.has(hitKey(t))) returned.delete(t.source)
  return [...new Set([...page.ended, ...returned])]
}
export function anotherPage(data: SearchPage, ended: string[]) {
  return (
    data.more &&
    (data.failed.length > 0 ||
      [...data.items, ...data.songs].some((t) => t.source && !ended.includes(t.source)))
  )
}
