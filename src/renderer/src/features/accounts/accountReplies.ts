import type { AccountRequest, AccountResult } from '../../../../shared/sourceAccounts'
import { accountItemLimit } from '../../../../shared/sourceAccounts'
import { accountSessionIsCurrent, type AccountRevision } from './accountRequestModel'
import { appendPage, replaceKeys, type Loaded, type Page } from './pages'

type FeedRequest = Extract<AccountRequest, { op: 'feed' }>
type Reader = { current: () => boolean; send: (q: AccountRequest) => Promise<AccountResult> }
type Listing = { route?: Page; data?: Loaded }

export function accountReply(result: AccountResult, account: AccountRevision) {
  return result.accounts.find(row => row.source === account.source)
}

// 续页的凭据和页面同时提交。失败、失序或换栏目时不能把新凭据放入旧列表。
export function accountPageResult(
  q: FeedRequest, result: AccountResult, { data, route }: Listing
) {
  const append = q.page > 1
  if (!result.page || result.error || !accountSessionIsCurrent(accountReply(result, q), q)) return
  if (append && (!data || !route || route.page + 1 !== q.page || route.feed !== q.feed || route.list !== q.list))
    return
  const next = appendPage(append ? data : undefined, result.page, q.page, q.feed)
  return {
    data: next,
    route: { feed: q.feed, list: q.list, page: q.page, variant: append ? route?.variant : q.variant },
    continuation: append && next.more ? result.continuation : undefined,
    limited: !!q.continuation && next.more && !result.continuation && next.items.length >= accountItemLimit,
    clearRestriction: q.feed === 'likes' || (q.feed === 'playlist' && result.page.items.length > 0)
  }
}

// 二次查询只负责校验和刷新。原操作可能已完成，读回失败也不能重发写入。
export async function readAccountPage(reader: Reader, q: FeedRequest) {
  if (!reader.current()) return
  const result = await reader.send(q).catch(() => undefined)
  if (!reader.current() || !result || result.error || !accountSessionIsCurrent(accountReply(result, q), q)) return
  return result.page
}

export async function recoverAccountPage(
  reader: Reader, base: AccountRevision, q: AccountRequest, current: Listing, parent?: Listing
) {
  const parentKey = q.op === 'feed' ? q.list : q.op === 'member' && q.value ? q.key : undefined
  const { data, route } = (parentKey ? parent : current) ?? {}
  const key = parentKey ?? ('key' in q ? q.key : undefined)
  const item = key && data?.items.find(row => row.key === key)
  if (!data || !route || !item) return
  const page = await readAccountPage(reader, {
    ...base, op: 'feed', feed: route.feed, list: route.list, page: item.page,
    ...(item.page === 1 && route.variant && { variant: route.variant })
  })
  if (!reader.current()) return
  return { parent: !!parentKey, data: page && replaceKeys(data, item.page, page) }
}
