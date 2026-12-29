import { useCallback, useRef } from 'react'
import { entityKey, type Entity } from '../../../../shared/model'
import type { PlaylistInfo } from '../../../../shared/playlist'
import { currentEntity, profileTabs } from '../../../../shared/profiles'
import { detailRank } from './DetailNavigation'
import { entityPageTitle } from './PlaylistHeader'
import { profileIdentity, type Result, type StationProps } from './catalogueResult'

// 切换同一实体的分类时沿用卡片快照，独立维护详情回传的播放量。
export function useCatalogueHeader(
  { s, en, request }: StationProps,
  section: string,
  result: Result | undefined,
  history: Result[]
) {
  // 返回和切换标签时直接恢复已序列化卡片。保留快照中的详情数量，直到新结果替换。
  const detailCounts = useRef(new Map<string, number>())
  const rememberCount = useCallback((info: PlaylistInfo) => {
    const count = info.plays ?? info.item.plays
    if (info.partial || count == null) return
    const key = entityKey(info.item)
    const counts = detailCounts.current
    counts.delete(key)
    if (counts.size >= 96) counts.delete(counts.keys().next().value!)
    counts.set(key, count)
  }, [])
  const { profile: profileKind, id: profileTerm } = profileIdentity(section, result?.term ?? '')
  const views = result && !result.author?.local ? profileTabs(result.source, profileKind, profileTerm) : []
  const rankId = result && detailRank(result.source, result.kind, result.term)
  const artistView = !!views.length && profileKind.startsWith('artist')
  const detail = !!(history.length || request)
  const entityPage = !!(
    (history.length && result?.kind !== 'byTag') ||
    request?.name ||
    request?.kind.endsWith('Id')
  )
  // 只接管按编号打开的首屏。详情内切换标签、补页或跳转其他对象仍保留原来的返回栈。
  const openingId =
    request?.byId &&
    !history.length &&
    (!result ||
      (result.pendingView &&
        !result.detailCard &&
        result.kind === request.kind &&
        result.term === request.term &&
        result.source === request.source))
      ? request
      : undefined
  const matchesDetail = (item: Entity) => currentEntity(result, item.source || 'NC', item.kind, item.id)
  const cardPreview = result?.kind.endsWith('Id')
    ? (history.at(-1)?.items.find(matchesDetail) ?? s.favorites.find(matchesDetail))
    : undefined
  const previewCount = cardPreview && detailCounts.current.get(entityKey(cardPreview))
  const preview =
    result?.detailCard?.preview ??
    (cardPreview && previewCount != null ? { ...cardPreview, plays: previewCount } : cardPreview)
  const galleryDetail = result?.source === 'DB' && /^(artist|radio).*Id$/.test(result.kind)
  const photoCount = result?.photos?.length
  const loaded = photoCount ?? result?.songs.length
  const count =
    result && (result.total != null || loaded)
      ? { value: result.total ?? loaded ?? 0, loaded: result.total == null, photos: photoCount != null }
      : undefined
  const cardCount = result?.detailCard ? result.detailCard.count : count
  const detailId = rankId || profileTerm
  const pageTitle =
    result?.kind.endsWith('Id') && (!result.name || result.name === detailId)
      ? entityPageTitle(rankId ? 'rankId' : profileKind, result.source, detailId, en)
      : ''
  return {
    count,
    header: {
      detail,
      entityPage,
      openingId,
      artistView,
      profileKind,
      profileTerm,
      views,
      rankId,
      pageTitle,
      galleryDetail,
      preview,
      cardCount,
      rememberCount,
      detailCounts
    }
  }
}
