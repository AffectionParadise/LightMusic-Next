import type { MissingPages } from '../../../../core/appendPage'
import type { PlaylistInfo } from '../../../../shared/playlist'
import type { CatalogueTrack, Entity } from '../../../../shared/model'
import { supports } from '../../../../shared/catalogue'
import type { CommentAuthor } from '../../../../shared/comments'
import type { CatalogueRequest } from './SearchPanel'
import type { ArtworkMotion } from '../../lib/entityMotion'
import type { Shared } from '../../lib/appContract'
import type { FavoriteRow } from '../../../../core/favorites'

export type Result = {
  pendingView?: boolean
  fromCover?: boolean
  // 当前实体持有此状态，同级响应只描述其列表。
  detailCard?: {
    info?: PlaylistInfo
    preview?: Entity
    count?: { value: number; loaded: boolean; photos: boolean }
  }
  episodeId?: string
  pendingActions?: boolean
  loadingKey?: number
  settledKey?: number
  incomplete?: boolean
  focusAt?: number
  selection?: { index: number; id: string }[]
  rangeStart?: number
  focused?: { key: string; part: number; offset: number; index: number }
  issues?: Record<string, string>
  ended?:string[]
  responded?:number
  querySnapshot?: number
  sourcesExcluded?: boolean
  originalOrder?:boolean
  author?: CommentAuthor
  ncGap?: { positions: number[]; unlisted: number }
  album?: PlaylistInfo
  items: Entity[]
  songs: CatalogueTrack[]
  name: string
  kind: string
  term: string
  page: number
  categories?: string[]
  programCategory?: string
  batches?: number
  deferFill?: boolean
  emptyPages?: number
  kg?: import('../../../../shared/kugou').KugouDetails
  xm?: import('../../../../shared/ximalaya').XmDetails
  photos?: import('../../../../shared/model').GalleryPhoto[]
  bili?: import('../../../../shared/bili').BiliDetails
  notes?: string[]
  filter?: string
  source: string
  failed?: string[]
  pending?: MissingPages
  more?: boolean
  total?: number
  y: number
}

export type DiscoverProps = Pick<Shared, 's' | 'send' | 'en' | 'open'> & {
  onSection?: (id?: string) => void
  initialSection?: string
  initialSource?: string
  memoryScope?: string
  playingPage: () => void
  request?: CatalogueRequest
  keywords?: readonly string[]
  onLookupSettled?: (id: number) => void
  entryMotion?: ArtworkMotion
  saved?: {
    kind: Entity['kind'] | 'mv'
    rows: FavoriteRow[]
    more?: () => void
    empty: React.ReactNode
    videoTools?: (ids: string[], menu: React.ReactNode, clear: () => void) => React.ReactNode
  }
  back: () => void
}

export type StationProps = DiscoverProps & { source: string; changeSource: (id: string) => void }

export function externalTile(item: Entity) {
  return !supports(item.source || 'NC', item.kind + 'Id')
}

// 音源筛选属于同一歌手页，仅请求使用带后缀的编号，页头操作使用歌手编号。
export function artistSection(kind: string) {
  switch (kind) {
    case 'kgRecentId':
    case 'kgCollaboratorsId':
      return 'artistId'
    case 'kgAlbumsId':
    case 'qqAlbumsId':
      return 'artistAlbumsId'
    case 'kgVideosId':
    case 'qqVideosId':
      return 'artistVideosId'
    default:
      return kind
  }
}

// 换行时只保留本次访问的控件，不能从返回栈的父页继承同级筛选。
export function filterChoices(previous: Result | undefined, kind: string, term: string) {
  if (previous?.source === 'XM' && previous.kind === kind && previous.xm?.groups) {
    const groups = previous.xm.groups
    const index = groups.findIndex((group) =>
      group.selected !== term && group.options.some((option) => option.term === term)
    )
    // 父项变化仅使后代失效，请求新列表期间已选控件仍可操作。
    if (index >= 0) return {
      xm: { groups: [...groups.slice(0, index), { ...groups[index], selected: term }] }
    }
  }
  if (previous?.source === 'KG') {
    const prior = previous.kg
    if (previous.kind === kind && (kind === 'kgBooksId' || kind === 'kgSheetsId'))
      return { kg: { tags: prior?.tags, bookRanks: prior?.bookRanks } }
    if (prior?.chartIssues?.some((option) => option.id === term))
      return { kg: { chartIssues: prior.chartIssues, chartIssue: term } }
    if (kind === 'kgPeriodId' && prior?.periods?.some((option) => option.id === term))
      return { kg: { periods: prior.periods } }
  }
  if (previous?.source === 'QQ' && artistSection(kind) === 'artistVideosId' &&
      artistSection(previous.kind) === 'artistVideosId' &&
      previous.term.replace(/_\d+$/, '') === term.replace(/_\d+$/, ''))
    return { categories: previous.categories }
  return {}
}

export function profileIdentity(kind: string, term: string) {
  const profile = artistSection(kind)
  return { profile, id: profile === kind ? term : term.replace(/_\d+$/, '') }
}

// 按位置保留歌单重复项，行移动后仅在原曲仍可找到时恢复选择。
export function restoreCatalogueSelection(ids: string[], picked: Result['selection'], start?: number) {
  if (!picked?.length) return { selected: [], anchor: 0 }
  const reserved = new Set(picked.filter(p => ids[p.index] === p.id).map(p => p.index))
  const free = new Map<string, number[]>()
  if (reserved.size !== picked.length) {
    // 先为仍在原位的项保留位置，余下位置倒序入栈，保证每行最多命中一次。
    for (let i = ids.length - 1; i >= 0; i--) {
      if (reserved.has(i)) continue
      const positions = free.get(ids[i])
      if (positions) positions.push(i)
      else free.set(ids[i], [i])
    }
  }
  const restored = new Set<number>()
  let nextAnchor: number | undefined
  for (const { index, id } of picked) {
    if (!id) continue
    const at = ids[index] === id ? index : free.get(id)?.pop()
    if (at == null) continue
    restored.add(at)
    if (index === start) nextAnchor = at
  }
  return { selected: [...restored], anchor: nextAnchor ?? restored.values().next().value ?? 0 }
}
