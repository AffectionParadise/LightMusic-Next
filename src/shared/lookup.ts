import type { CatalogueTrack, Entity } from './model'

// 来源、发行和录音身份独立于展示顺序。
export type Hit = {
  source?: string
  id: string
  kind?: string
  name?: string
  title?: string
  by?: string
  artist?: string
  album?: string
  credits?: { name: string }[]
  duration?: number
  video?: boolean
  lyricHit?: { text: string }
  suggestion?: boolean
  catalogueMatch?: boolean
}
export function hitKey(t: Hit) {
  return JSON.stringify([t.source, t.kind || 'track', t.id])
}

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
  querySnapshot?: number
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
  querySnapshot?: number
  sourcesExcluded?: boolean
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

// 忽略偏移量的来源在末页仍可能返回满页，即使其他来源有新增结果也要逐源记录是否耗尽。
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
