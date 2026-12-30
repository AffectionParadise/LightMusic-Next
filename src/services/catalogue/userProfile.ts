import { collectionInfo, type CollectionFields } from './collectionInfo'
import { resultCount } from './catalogue'

export type UserFields = CollectionFields & {
  level?: unknown
  fans?: unknown
  following?: unknown
  works?: unknown
  playlists?: unknown
  radios?: unknown
}

export function userProfile(source: string, id: string, d: UserFields) {
  const r = collectionInfo(source, id, d, 'user')
  r.item.userStats = {
    following: resultCount(d.following),
    works: resultCount(d.works),
    fans: resultCount(d.fans)
  }
  r.level = resultCount(d.level)
  r.playlists = resultCount(d.playlists)
  r.radios = resultCount(d.radios)
  return r
}
