import { type LibraryPage } from '../shared/libraryCommands'
import { favoritePages } from '../shared/libraryCommands'
import { sourceSectionOwner } from '../shared/sourceSections'
import type { List } from '../shared/model'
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
type StartupTabs = { key: string; items: [string, string, string][] }
const startupTabs = new Map<string, StartupTabs>([
  ['local', { key: 'local.view', items: [
    ['songs', '单曲', 'Songs'], ['albums', '专辑', 'Albums'], ['artists', '歌手', 'Artists'],
    ['folders', '文件夹', 'Folders'], ['genres', '流派', 'Genres'], ['recent', '最近添加', 'Recently added']
  ] }],
  ['history', { key: 'history.view', items: [
    ['recent', '最近播放', 'Recent'], ['timeline', '时间轴', 'Timeline'], ['resume', '继续收听', 'Continue']
  ] }],
  ['downloads', { key: 'downloads.group', items: [
    ['all', '全部', 'All'], ['active', '下载队列', 'Queue'], ['retry', '待处理', 'Attention'],
    ['done', '已完成', 'Complete'], ['skipped', '其他记录', 'Other']
  ] }],
  ['queue', { key: 'queue.full', items: [
    ['all', '全部', 'All'], ['plan', '接下来', 'Up next'], ['played', '已播', 'Played']
  ] }],
  ['search', { key: 'search.kind', items: [
    ['music', '歌曲', 'Songs'], ['album', '专辑', 'Albums'], ['artist', '歌手', 'Artists'],
    ['playlist', '歌单', 'Playlists'], ['mv', 'MV', 'MV'], ['radio', '电台', 'Radio']
  ] }]
])
export const startupChoices = (page: string) => startupTabs.get(page)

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

export { favoritePages } from '../shared/libraryCommands'

export { type LibraryPage } from '../shared/libraryCommands'
