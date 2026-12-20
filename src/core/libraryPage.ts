import { sourceSectionOwner } from '../shared/sourceSections'
import type { List } from '../shared/model'
export const favoritePages = ['song', 'playlist', 'rank', 'album', 'artist', 'radio', 'mv', 'user'] as const
export const recommendations = [
  'recommended',
  'hot',
  'hotSongs',
  'new',
  'newAlbum',
  'singers',
  'newRadio',
  'hotRadio',
  'program',
  'mvTop',
  'rank',
  'rising',
  'allPlaylists',
  'latestPlaylists',
  'tags'
] as const
export type LibraryPage = { page: string; favorite: (typeof favoritePages)[number]; section?: string }
const tabs = [
  'local',
  'discover',
  'discover:rank',
  'search',
  'discover:hot',
  'discover:newAlbum',
  'discover:singers',
  'discover:hotRadio',
  'discover:mvTop',
  'find-user',
  'downloads',
  'queue'
]
export function libraryPage(value: unknown, lists: List[]): LibraryPage | undefined {
  if (!value || typeof value !== 'object') return
  const { page, favorite, section } = value as LibraryPage
  if (![...tabs, 'history', 'liked', 'annual'].includes(page) && !lists.some((l) => l.id === page)) return
  return {
    page,
    favorite: favoritePages.includes(favorite) ? favorite : 'song',
    section: section && sourceSectionOwner(section) ? section : recommendations.find((x) => x === section)
  }
}
export function javaPage(raw: Record<string, unknown>, lists: List[]) {
  const index = (value: unknown) =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
  if (!Number.isInteger(raw.tabIndex)) return
  const tab = index(raw.tabIndex)
  let page = tabs[tab]
  const favorite = favoritePages[index(raw.collectionTabIndex)] || 'song'
  if (tab === 0) {
    const personal = index(raw.personalTabIndex)
    const collection = personal === 2
    const list = lists.filter((t) => t.kind === (collection ? 'collection' : 'local'))[
      index(collection ? raw.collectionPlaylistIndex : raw.localPlaylistIndex)
    ]
    page =
      personal === 1
        ? 'history'
        : collection && favorite !== 'song'
          ? 'liked'
          : list?.id || (collection ? 'liked' : 'local')
  }
  const section = tab === 1 ? recommendations[index(raw.recommendTabIndex)] : undefined
  return libraryPage({ page, favorite, section }, lists)
}
