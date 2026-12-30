import { useEffect, useSyncExternalStore } from 'react'
import type { AccountRequest, AccountResult, SourceAccount } from '../../../../shared/sourceAccounts'
import { accountSessionIsCurrent } from './accountRequestModel'
export { accountError } from './accountMessages'

// 二维码验证仅留在当前窗口直至确认、取消或过期。私有页面和同步预览由账号页管理。
export type AccountView = SourceAccount & {
  login?: Pick<AccountResult, 'qr' | 'scanned' | 'error'> & { expired?: boolean }
}
let accounts: AccountView[] | undefined | null
const listeners = new Set<() => void>()
function subscribe(change: () => void) {
  listeners.add(change)
  return () => {
    listeners.delete(change)
  }
}
let issued = 0,
  latest = 0
const applied = new Map<string, number>()
const tails = new Map<string, Promise<void>>()
type Read = { promise: Promise<AccountResult>; wanted: Set<() => boolean> }
const reads = new Map<string, Read>()
const always = () => true
export function currentSession(a: Pick<SourceAccount, 'source' | 'revision'>) {
  return !!accounts?.some((v) => accountSessionIsCurrent(v, a))
}
// 主进程每个音源仅允许一个操作。只合并读取并取消过时的排队读取，写入不重试，断开连接可抢占慢读取。
export function requestAccount(q: AccountRequest, wanted = always): Promise<AccountResult> {
  const shared =
    q.op === 'status' ||
    q.op === 'check' ||
    q.op === 'feed' ||
    (q.op === 'trackLike' && q.value === undefined)
  const key = shared ? JSON.stringify(q) : ''
  const pending = key && reads.get(key)
  if (pending) {
    pending.wanted.add(wanted)
    return pending.promise
  }
  const lane =
    q.op === 'status' || q.op === 'disconnect' || q.op === 'refreshQr'
      ? undefined
      : q.source + ':' + q.revision
  const previous = lane ? tails.get(lane) : undefined
  const listenersForRead = new Set([wanted])
  const promise = (async (): Promise<AccountResult> => {
    if (previous) await previous
    if (
      ![...listenersForRead].some((fn) => fn()) ||
      (q.op !== 'status' && accounts?.some((v) => v.source === q.source && v.revision > q.revision))
    )
      return { accounts: accounts ?? [], error: 'changed' }
    const id = ++issued
    // 二维码创建或身份查询较慢时读取一次本地快照，不重复请求音源。
    const checkingQr = q.op === 'check' &&
      accounts?.some(a => a.source === q.source && a.revision === q.revision && a.login?.qr)
    const timer =
      q.op === 'login' || q.op === 'refreshQr' || checkingQr ? setTimeout(() => void refreshAccounts(), 300) : undefined
    const result = await window.light.sourceAccount(q).finally(() => clearTimeout(timer))
    const rows = new Map(result.accounts.map((v) => [v.source, v]))
    const snapshot = id < latest && accounts ? accounts : result.accounts
    latest = Math.max(latest, id)
    const next: AccountView[] = snapshot.map((row) => {
      const view = rows.get(row.source)
      if (!view) return row
      const old = accounts?.find((a) => a.source === row.source)
      const same = old?.revision === view.revision
      const own = (q.op === 'login' || q.op === 'refreshQr' || q.op === 'check') && q.source === row.source
      const prior = applied.get(row.source) ?? 0
      // 轮询期间迟到的状态快照不能丢弃轮询结果或回退手机确认状态。
      const pendingCheck = same && old?.phase === 'pending' && view.phase === 'pending' && own && q.op === 'check'
      if (same && old?.confirmedQr && !view.confirmedQr && view.phase === 'pending') return old
      if (
        old &&
        (old.revision > view.revision ||
          (same &&
            ((old.checked ?? 0) > (view.checked ?? 0) ||
              (old.issuingQr === false && view.issuingQr) ||
              (!pendingCheck && prior > id && (old.checked ?? 0) === (view.checked ?? 0)))))
      ) {
        // 并发状态请求自身不含二维码或验证结果。
        if (same && own && old.phase === 'pending' && !old.confirmedQr && result.qr && !old.login?.qr)
          return { ...old, issuingQr: false, login: { ...old.login, qr: result.qr } }
        return old
      }
      applied.set(row.source, Math.max(prior, id))
      const login = same ? old?.login : undefined
      if (view.confirmedQr && view.phase === 'pending') {
        // 音源解析身份期间不允许刷新已使用的二维码。
        const error = own ? result.error : login?.error
        return { ...view, login: { error: error === 'pending' || error === 'changed' ? undefined : error } }
      }
      if (view.phase === 'pending')
        return {
          ...view,
          login: own
            ? {
                qr: result.qr ?? login?.qr,
                scanned: result.scanned ?? login?.scanned,
                error: result.error === 'pending' || result.error === 'changed' ? undefined : result.error
              }
            : login
        }
      if (view.phase === 'expired' && (old?.login?.qr || login?.expired))
        return { ...view, login: { expired: true } }
      if (
        own &&
        result.error &&
        (view.phase === 'expired' ||
          result.error === 'qrLimited' ||
          result.error === 'qrRejected' ||
          result.error === 'qrInterrupted' ||
          result.error === 'qrFailed' ||
          result.error === 'qrNotCompleted' ||
          result.error === 'qrUnconfirmed')
      )
        return { ...view, login: { error: result.error } }
      return view.phase !== 'active' && login?.error && !login.qr ? { ...view, login } : view
    })
    accounts = next
    for (const notify of listeners) notify()
    if (q.op !== 'status') {
      const fresh = next.find((v) => v.source === q.source)
      const raw = rows.get(q.source)
      if (!fresh || fresh.revision !== raw?.revision || fresh.phase !== raw.phase)
        return { accounts: next, error: 'changed' }
    }
    return { ...result, accounts: next }
  })()
  if (key) reads.set(key, { promise, wanted: listenersForRead })
  const tail = promise
    .then(
      () => {},
      () => {}
    )
    .finally(() => {
      if (key && reads.get(key)?.promise === promise) reads.delete(key)
      if (lane && tails.get(lane) === tail) tails.delete(lane)
    })
  if (lane) tails.set(lane, tail)
  return promise
}
export async function refreshAccounts() {
  try {
    await requestAccount({ op: 'status' })
  } catch {
    if (!accounts) {
      accounts = null
      for (const notify of listeners) notify()
    }
  }
}
export function useAccounts(refresh = true) {
  const snapshot = useSyncExternalStore(subscribe, () => accounts)
  useEffect(() => {
    if (refresh) void refreshAccounts()
  }, [refresh])
  return snapshot
}

// 同一音源的弹窗、设置和评论共用验证状态及轮询器。
export function useSignedInAccounts() {
  const list = useAccounts()
  const pending = list?.some((a) => a.phase === 'pending' && !a.restoreBlocked)
  const restoring = list?.some((a) => a.restoring && !a.retryAt)
  useEffect(() => {
    if (!restoring) return
    // 窗口挂载前主进程已开始验证。
    const timer = setInterval(() => void refreshAccounts(), 650)
    return () => clearInterval(timer)
  }, [restoring])
  useEffect(() => {
    if (!pending) return
    const checking = new Set<string>()
    function check(online = false) {
      for (const { phase, source, revision, restoring, retryAt, restoreBlocked, issuingQr } of accounts ?? []) {
        if (phase !== 'pending' || restoreBlocked || issuingQr || checking.has(source)) continue
        if (online && !restoring) continue
        if (restoring && (!retryAt || (!online && Date.now() < retryAt))) continue
        checking.add(source)
        void requestAccount({ op: 'check', source, revision })
          .catch(() => {})
          .finally(() => checking.delete(source))
      }
    }
    const timer = setInterval(check, 4500)
    const reconnect = () => check(true)
    window.addEventListener('online', reconnect)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', reconnect)
    }
  }, [pending])
  return list?.filter((a) => a.phase === 'active') ?? []
}
