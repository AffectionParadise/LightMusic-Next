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
export async function requestAccount(q: AccountRequest) {
  const result = await window.light.sourceAccount(q)
  const next = result.accounts.map((view) => {
    const previous = accounts?.find((a) => a.source === view.source)
    if (previous && previous.revision > view.revision) return previous
    if (view.phase !== 'pending') {
      if (q.op === 'check' && q.source === view.source && result.error && view.phase === 'expired')
        return { ...view, login: { error: result.error } }
      return view
    }
    const login = previous?.revision === view.revision ? previous.login : undefined
    if ((q.op === 'login' || q.op === 'check') && q.source === view.source) {
      return {
        ...view,
        login: { qr: result.qr ?? login?.qr, scanned: result.scanned, error: result.error }
      }
    }
    return { ...view, login }
  })
  accounts = next
  for (const notify of listeners) notify()
  return result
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
  useEffect(() => {
    if (!pending) return
    const checking = new Set<string>()
    const timer = setInterval(() => {
      for (const { phase, source, revision } of accounts ?? []) {
        if (phase !== 'pending' || checking.has(source)) continue
        checking.add(source)
        void requestAccount({ op: 'check', source, revision })
          .catch(() => {})
          .finally(() => checking.delete(source))
      }
    }, 4500)
    return () => clearInterval(timer)
  }, [pending])
  return list?.filter((a) => a.phase === 'active') ?? []
}

const errors: Record<NonNullable<AccountResult['error']>, [string, string]> = {
  expired: ['登录已过期，请重新登录', 'Session expired. Sign in again.'],
  qrRejected: [
    '汽水音乐未接受本次扫码（2156），请稍后重新登录。',
    'Soda Music declined the QR sign-in (2156). Try again later.'
  ],
  listRestricted: [
    '酷狗未授权读取歌单成员（20028），无法确认喜欢状态。可退出账号后尝试「登记设备并登录」。',
    'Kugou denied playlist access (20028). Sign out to try “Register device and sign in”.'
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
