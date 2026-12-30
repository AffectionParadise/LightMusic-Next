import { isRecommendation } from '../../../../shared/recommendations'
import type { Entity } from '../../../../shared/model'

const collectionKinds = new Set<string>(['playlist', 'album', 'radio'])

// QQ 制作名单与时刻评论是资料行。筛选后即使没有匹配也不能回退成普通标签。
export function discoverNotes(kind: string | undefined, notes: readonly string[] | undefined, matches: (text: string) => boolean) {
  const lines = notes?.filter(matches) ?? []
  const facts = kind === 'qqMomentsId' || kind === 'qqCreditsId'
  return { tags: facts ? [] : lines, facts: facts ? lines : undefined, visible: lines.length > 0 }
}

export type DiscoverLayoutInput = {
  kind?: string
  source?: string
  term?: string
  filter: string
  cards: readonly Pick<Entity, 'kind'>[]
  ended?: boolean
}

/** 计算目录结果的推荐布局，渲染层只负责传入已筛选的卡片。 */
export function discoverLayout(input: DiscoverLayoutInput) {
  const featureRank = input.kind === 'rank' ||
    (input.source === 'KG' && input.kind === 'kgChartsId' && input.term === 'recommended')
  const collectionFeed = isRecommendation(input.kind ?? '') && input.cards.length > 0 &&
    input.cards.slice(0, 6).every((item) => collectionKinds.has(item.kind))
  const feature = !input.filter && input.cards.length >= (featureRank ? 3 : 6) && (featureRank || collectionFeed)
  // 筛选移除前三个推荐项后普通行仍对齐。
  const collectionGrid = feature || collectionFeed || (!!input.ended && collectionKinds.has(input.kind ?? ''))
  return { featureRank, collectionFeed, feature, collectionGrid }
}

/** 判断结果是否还有可继续读取的页，试听推荐项不触发分页。 */
export function discoverMoreAvailable(input: {
  batched: boolean
  pending: boolean
  canPage: boolean
  more?: boolean
  page: number
  suggestionsOnly: boolean
}) {
  return (input.batched && input.pending) ||
    (input.canPage && input.more !== false && input.page < 500 && !input.suggestionsOnly)
}

/** 目录尾部提示只在请求已结束且确实有可见内容时出现。 */
export function discoverAtEnd(input: {
  kind?: string
  moreAvailable: boolean
  more?: boolean
  suggestionsOnly: boolean
  failed?: readonly string[]
  incomplete?: boolean
  ncGap?: boolean
  pendingView?: boolean
  xmMissingUpdates?: boolean
  kgUnavailable?: boolean
  retryStatus?: boolean
  canPage: boolean
  batches?: number
  visible: boolean
}) {
  return !!input.kind && input.kind !== 'saved' && !input.moreAvailable && !input.more &&
    !input.suggestionsOnly && !input.failed?.length && !input.incomplete && !input.ncGap &&
    !input.pendingView && !input.retryStatus && !input.xmMissingUpdates && !input.kgUnavailable &&
    (input.canPage || (input.batches ?? 1) > 1) && input.visible
}
