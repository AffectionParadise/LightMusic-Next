import type { Track } from '../../../../shared/model'
import { entityKey } from '../../../../shared/model'
import type { AccountSource, PersonalItem } from '../../../../shared/sourceAccounts'

/** 把账号行的媒体字段映射成播放操作需要的曲目契约。 */
export function accountItemTrack(item: PersonalItem, source: AccountSource): Track | undefined {
  if (!item.media) return
  return {
    ...item.media,
    source,
    title: item.title,
    artist: item.subtitle ?? '',
    album: item.album ?? '',
    duration: item.duration ?? 0,
    video: item.video,
    cover: item.cover
  }
}

/** 混合集合保留歌曲出现顺序，并把目录项接到歌曲之后。 */
export function accountItemRows(
  items: PersonalItem[],
  songs: PersonalItem[],
  layout: string
): PersonalItem[] {
  return songs.length && songs.length !== items.length && layout === 'library'
    ? [...songs, ...items.filter((item) => item.kind !== 'song')]
    : items
}

/** 统计栏只在存在收听时间或开启播放次数时显示。 */
export function accountItemMetrics(songs: PersonalItem[], showPlays: boolean) {
  const listeningTime = songs.some((song) => song.playedAt !== undefined)
  return {
    listeningTime,
    metrics: listeningTime || (showPlays && songs.some((song) => song.plays !== undefined))
  }
}

/** 目录卡片和视频卡片使用网格键盘导航，歌曲列表继续使用行导航。 */
export function isAccountDirectory(
  layout: string,
  videoGrid: boolean,
  items: PersonalItem[]
) {
  return !videoGrid && ['people', 'library'].includes(layout) && items.some((item) => item.kind !== 'song')
}

/** 收藏键优先使用稳定的媒体键，账号目录再回退到资源实体键。 */
export function accountItemFavoriteKey(
  item: PersonalItem,
  source: AccountSource,
  song: boolean
) {
  return song
    ? item.videoKey ?? item.media?.id
    : item.resourceKey ?? (item.resource && entityKey({ source, ...item.resource }))
}

export type AccountItemCapabilityInput = {
  item: PersonalItem
  source: AccountSource
  song: boolean
  track: boolean
  tile: boolean
  list: boolean
  adding: boolean
  recheck: boolean
  restricted: boolean
  accountLikes: boolean
  accountSync: boolean
  routeIsLikes: boolean
  cloudLiked: boolean
  countFeed: boolean
}

/** 集中判断账号行的可用动作，避免菜单、卡片和快捷键各自维护条件。 */
export function accountItemCapabilities(input: AccountItemCapabilityInput) {
  const { item } = input
  const unlike = input.routeIsLikes || input.cloudLiked
  const canLike = !!(
    input.track && input.accountLikes && input.accountSync &&
    !input.restricted && !input.recheck
  )
  const canSubscribe = item.subscription !== undefined && !input.recheck
  const profile = !input.song && item.entity === 'userId'
  const favoriteKey = accountItemFavoriteKey(item, input.source, input.song)
  const canFavoriteResource = (!!favoriteKey || profile) && !input.adding
  const actionable = !input.adding && (
    input.tile || input.list || input.song || canSubscribe || canFavoriteResource ||
    !!item.entity || !!item.resource || input.countFeed
  )
  return { unlike, canLike, canSubscribe, profile, favoriteKey, canFavoriteResource, actionable }
}
