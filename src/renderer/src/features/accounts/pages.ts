import type { AccountRequest, PersonalFeed, PersonalPage, PersonalItem } from '../../../../shared/sourceAccounts'

export type Loaded = Omit<PersonalPage, 'items'> & {
  items: (PersonalItem & { page: number })[]
  signatures: string[]
  stopped: boolean
}

export type Page = {
  feed: PersonalFeed
  page: number
  list?: string
  variant?: string
  variants?: Loaded['variants']
}

function signature(items: PersonalItem[]) {
  return JSON.stringify(items.map((row) => row.group ? [row.group, row.identity ?? row.key] : row.identity ?? row.key))
}
export function appendPage(
  previous: Loaded | undefined,
  page: PersonalPage,
  n: number,
  feed: PersonalFeed
): Loaded {
  const token = signature(page.items),
    signatures = previous?.signatures ?? []
  // 历史和歌单允许重复。先比较整页特征，仅对集合类数据过滤重叠项。
  const duplicate = !!previous && page.items.length > 0 && signatures.includes(token)
  const seen =
    feed === 'playlist' || feed.startsWith('recent') || feed === 'dailyHistory'
      ? undefined
      : new Set(previous?.items.map((row) => row.identity))
  const incoming = duplicate ? [] : page.items.filter(({ identity }) => {
    if (!identity || !seen) return true
    if (seen.has(identity)) return false
    // 喜欢是集合，同一页重复也只保留首次出现的行和操作键。
    if (feed === 'likes') seen.add(identity)
    return true
  })
  const knownGap = ((feed === 'playlist' || feed === 'cloud' || feed === 'likes') && (page.missing ?? 0) > 0) ||
    (feed === 'dailyHistory' && !page.items.length)
  const stopped = duplicate || (!incoming.length && !knownGap && page.more) || (n >= 1700 && page.more)
  // 续页允许只返回条目。保留首屏的分类，显式返回空选项时仍按平台结果清空。
  const selector = page.variants === undefined ? previous : page
  return {
    ...(selector?.variants && { variants: selector.variants, selectedVariant: selector.selectedVariant }),
    items: [...(previous?.items ?? []), ...incoming.map((item) => ({ ...item, page: n }))],
    missing: (previous?.missing ?? 0) + (duplicate ? 0 : (page.missing ?? 0)),
    more: page.more && !stopped,
    signatures: [...signatures, token],
    stopped
  }
}

// 核实完整原页后才刷新不透明键，不重发原操作。行被排序或移除时须整页刷新。
export function replaceKeys(data: Loaded, n: number, page: PersonalPage): Loaded | undefined {
  if (!page.items.every((i) => i.identity) || data.signatures[n - 1] !== signature(page.items)) return
  const old = data.items.filter((i) => i.page === n)
  if (old.length !== page.items.length || signature(old) !== signature(page.items)) return
  let i = 0
  return {
    ...data,
    items: data.items.map((item) => (item.page === n ? { ...page.items[i++], page: n } : item))
  }
}

// 行键代表本次出现的位置。一次移出不能连带删除同曲的其他出现位置。
export function updateAccountRow(
  data: Loaded | undefined,
  feed: PersonalFeed | undefined,
  q: Extract<AccountRequest, { op: 'member' | 'subscribe' | 'like' | 'dislike' }>,
  replacement?: PersonalItem
) {
  if (!data || !data.items.some((item) => item.key === q.key)) return data
  if (q.op === 'subscribe')
    return { ...data, items: data.items.map((item) => item.key === q.key ? { ...item, subscription: q.value } : item) }
  if (q.op !== 'dislike' && (q.value || (q.op === 'like' && feed !== 'likes'))) return data
  const insert = q.op === 'dislike' && replacement &&
    !data.items.some((item) => item.identity === replacement.identity)
  return {
    ...data,
    items: data.items.flatMap((item) =>
      item.key !== q.key ? [item] : insert ? [{ ...replacement, page: item.page }] : []
    )
  }
}
