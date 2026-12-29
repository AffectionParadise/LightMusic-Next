import type { AccountRequest, SourceAccount } from '../../../../shared/sourceAccounts'

export type AccountTaskKind = 'append' | 'replace' | 'command'
export type AccountRevision = Pick<SourceAccount, 'source' | 'revision'>

/** 账号请求按是否续页分配任务类型，所有入口共用同一排队语义。 */
export function accountTaskKind(request: AccountRequest, append: boolean): AccountTaskKind {
  if (append) return 'append'
  return request.op === 'feed' ? 'replace' : 'command'
}

/** 这些操作会修改远端或本地会话，网络异常时需要提示用户复核。 */
export function accountRequestWrites(op: AccountRequest['op']) {
  return ['member', 'subscribe', 'like', 'dislike', 'sync', 'logout'].includes(op)
}

/** 只接受当前来源和修订号的活动账号，避免旧会话回包污染页面。 */
export function accountSessionIsCurrent(
  account: Pick<SourceAccount, 'phase' | 'source' | 'revision'> | undefined,
  expected: AccountRevision
) {
  return !!account && account.phase === 'active' && account.source === expected.source && account.revision === expected.revision
}

/** 续页只携带当前任务产生的一次性凭据，首屏和其他命令不能复用它。 */
export function accountContinuation(request: AccountRequest, page: number, continuation?: string) {
  return request.op === 'feed' && page > 1 ? continuation : undefined
}

