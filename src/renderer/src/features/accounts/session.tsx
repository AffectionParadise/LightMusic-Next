import { useEffect, useSyncExternalStore } from 'react'
import type { AccountRequest, AccountResult, SourceAccount } from '../../../../shared/sourceAccounts'

// Keep QR challenges in this window only until confirmation, cancellation or
// expiry. Private pages and synchronization previews belong to AccountPage.
export type AccountView = SourceAccount & { login?: Pick<AccountResult, 'qr' | 'scanned' | 'error'> }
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
  return !!accounts?.some((v) => v.source === a.source && v.revision === a.revision && v.phase === 'active')
}
// The main process permits one operation per source. Coalesce reads only;
// cancel obsolete, queued reads, never retry writes. Disconnect preempts a slow read.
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
  const lane = q.op === 'status' || q.op === 'disconnect' ? undefined : q.source + ':' + q.revision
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
    const result = await window.light.sourceAccount(q)
    const rows = new Map(result.accounts.map((v) => [v.source, v]))
    const snapshot = id < latest && accounts ? accounts : result.accounts
    latest = Math.max(latest, id)
    const next: AccountView[] = snapshot.map((row) => {
      const view = rows.get(row.source)
      if (!view) return row
      const old = accounts?.find((a) => a.source === row.source)
      const same = old?.revision === view.revision
      const own = (q.op === 'login' || q.op === 'check') && q.source === row.source
      const prior = applied.get(row.source) ?? 0
      if (
        old &&
        (old.revision > view.revision ||
          (same &&
            ((old.checked ?? 0) > (view.checked ?? 0) ||
              (prior > id && (old.checked ?? 0) === (view.checked ?? 0)))))
      ) {
        // A concurrent status request has no QR or challenge result of its own.
        if (same && own && old.phase === 'pending' && result.qr && !old.login?.qr)
          return { ...old, login: { ...old.login, qr: result.qr } }
        return old
      }
      applied.set(row.source, id)
      const login = same ? old?.login : undefined
      if (view.phase === 'pending')
        return {
          ...view,
          login: own
            ? { qr: result.qr ?? login?.qr, scanned: result.scanned ?? login?.scanned, error: result.error }
            : login
        }
      if (
        own &&
        result.error &&
        (view.phase === 'expired' ||
          result.error === 'qrLimited' ||
          result.error === 'qrRejected' ||
          result.error === 'qrFailed' ||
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

// One poller for the main window. Closing settings or a comments panel must
// not interrupt verification in an already-open platform window.
export function useSignedInAccounts() {
  const list = useAccounts()
  const pending = list?.some((a) => a.phase === 'pending')
  const restoring = list?.some((a) => a.restoring && !a.retryAt)
  useEffect(() => {
    if (!restoring) return
    // The main process already started verification before this window mounted.
    const timer = setInterval(() => void refreshAccounts(), 650)
    return () => clearInterval(timer)
  }, [restoring])
  useEffect(() => {
    if (!pending) return
    const checking = new Set<string>()
    function check(online = false) {
      for (const { phase, source, revision, restoring, retryAt } of accounts ?? []) {
        if (phase !== 'pending' || checking.has(source)) continue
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

const errors: Record<NonNullable<AccountResult['error']>, [string, string]> = {
  vault: ['无法访问本机保存的登录信息，请重试', 'Could not access the saved sign-in. Try again.'],
  expired: ['登录已过期，请重新登录', 'Session expired. Sign in again.'],
  qrLimited: [
    '汽水音乐提示操作频繁，已停止扫码检查。请至少等 1 分钟，再重新登录。',
    'Soda Music rate-limited sign-in. Checking has stopped. Wait at least a minute before trying again.'
  ],
  qrUnconfirmed: [
    '汽水音乐未确认本次登录（7），请在手机端核对后重新扫码。',
    'Soda Music did not confirm sign-in (7). Check your phone before retrying.'
  ],
  qrFailed: [
    '汽水音乐未完成扫码验证，已停止检查。请核对手机端提示后重新登录。',
    'Soda Music could not verify the QR sign-in. Checking stopped. Check your phone before retrying.'
  ],
  qrRejected: [
    '汽水音乐未接受本次扫码（2156），请稍后重新登录。',
    'Soda Music declined the QR sign-in (2156). Try again later.'
  ],
  listRestricted: [
    '酷狗要求安全验证或限制了歌单请求（20028 / 34139）。请在酷狗查看验证提示，至少 1 分钟后重试。未把读取失败视为空歌单。',
    'Kugou requires verification or limited playlist requests (20028 / 34139). Check Kugou and retry after at least a minute. The list is still unverified.'
  ],
  renewUnchanged: [
    '本人身份仍有效，平台未返回新凭据，无法确认有效期是否延长。',
    'Still signed in. No new credentials were returned, so the extension could not be verified.'
  ],
  renewDenied: [
    '平台未允许续期。已核对当前登录仍有效，失效后请重新登录。',
    'Renewal was declined. Your current session is still valid. Sign in again when it expires.'
  ],
  unchanged: ['已回读 QQ 音乐，喜欢状态未改变。', 'QQ Music confirmed no change to your likes.'],
  changed: ['账号或列表已变化，请重新获取', 'Account or list changed. Refresh to continue.'],
  pending: [
    '请在平台窗口完成登录，等待身份确认',
    'Sign in on the official site and wait for verification.'
  ],
  busy: ['正在处理上一个请求', 'Another request is in progress.'],
  network: ['无法验证平台响应，请稍后重试', 'Could not verify the response. Try again later.'],
  unsupported: ['此操作暂不可用', 'Action unavailable.'],
  unavailable: ['平台未提供此内容', 'Content unavailable.'],
  limit: ['平台限制了请求，请稍后重试', 'Request limited. Try later.'],
  uncertain: [
    '平台未确认结果，请先刷新核对，避免重复操作',
    'Result unconfirmed. Refresh before trying again.'
  ]
}
export function accountError(error: AccountResult['error'], en: boolean) {
  return error ? errors[error][Number(en)] : ''
}
export function AccountQr({ qr, en }: { qr: string; en: boolean }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  return (
    <div className="account-qr">
      <img src={qr} width="208" height="208" alt={cn('登录二维码', 'Sign-in QR code')} />
      <small>{cn('使用手机扫码并确认登录', 'Scan with your phone and confirm')}</small>
    </div>
  )
}
