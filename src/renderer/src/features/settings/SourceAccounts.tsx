import { useLayoutEffect, useRef, useState } from 'react'
import { sourceName } from '../../../../shared/catalogue'
import type { AccountRequest } from '../../../../shared/sourceAccounts'
import {
  type AccountView,
  AccountQr,
  accountError,
  requestAccount,
  useAccounts,
  refreshAccounts
} from '../accounts/session'
import { askUser } from '../../ui/DecisionDialog'
import { BusyIcon } from '../../ui/BusyIcon'
import { UserAvatar } from '../../ui/UserAvatar'
import { SourceBadge } from '../tracks/TrackBadges'
import './sourceAccounts.css'

export function SourceAccounts({ en }: { en: boolean }) {
  const accounts = useAccounts()
  const cn = (a: string, b: string) => (en ? b : a)
  if (accounts === null)
    return (
      <div role="alert">
        {accountError('network', en)}{' '}
        <button type="button" className="pill" onClick={() => void refreshAccounts()}>
          {cn('重试', 'Retry')}
        </button>
      </div>
    )
  if (!accounts) return <BusyIcon />
  return (
    <div className="source-accounts">
      <small>
        {cn(
          '登录仅在本次运行有效。登录后可从主界面左侧栏打开对应音源。',
          'Sign in for this session. Open a signed-in source from the main sidebar.'
        )}
      </small>
      {accounts.map((a) => (
        <LoginRow key={a.source} account={a} en={en} />
      ))}
    </div>
  )
}
function LoginRow({ account: a, en }: { account: AccountView; en: boolean }) {
  const cn = (a: string, b: string) => (en ? b : a)
  const [busy, wait] = useState(false),
    [message, show] = useState('')
  const { qr, scanned, error } = a.login ?? {}
  const feedback = a.login
    ? scanned
      ? cn('已扫码，请在手机确认', 'Scanned. Confirm on your phone.')
      : accountError(error, en)
    : message
  const request = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const active = a.phase === 'active',
    pending = a.phase === 'pending'
  const { source, revision } = a,
    base = { source, revision }
  const status = {
    guest: cn('未登录', 'Signed out'),
    active: a.name || cn('已登录', 'Signed in'),
    pending: cn('等待平台确认', 'Awaiting confirmation'),
    public: cn('仅公开内容 · 暂无可验证的登录方式', 'Public content only · sign-in unavailable'),
    expired: cn('登录已过期', 'Expired')
  }
  useLayoutEffect(() => {
    if (busy || !returnTo.current) return
    const previous = returnTo.current
    returnTo.current = null
    if (document.activeElement !== document.body) return
    const target = previous.isConnected ? previous : heading.current?.querySelector('button:enabled')
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }, [busy, revision, message])
  async function run(q: AccountRequest) {
    const id = ++request.current
    const focused = document.activeElement
    if (focused instanceof HTMLElement && heading.current?.parentElement?.contains(focused))
      returnTo.current = focused
    wait(true)
    try {
      const result = await requestAccount(q)
      if (request.current !== id) return
      const fresh = result.accounts.find((item) => item.source === source)
      if (!fresh) return

      show(fresh.phase === 'pending' ? '' : accountError(result.error, en))
    } catch {
      if (request.current === id) show(accountError('network', en))
    } finally {
      if (request.current === id) wait(false)
    }
  }
  const button = (text: string, click: () => void, primary = false) => (
    <button type="button" className={'pill' + (primary ? ' primary' : '')} disabled={busy} onClick={click}>
      {text}
    </button>
  )
  async function confirm(action: AccountRequest, label: string, description: string) {
    const trigger = document.activeElement
    const answer = await askUser({ kind: 'remove', title: label, description, confirm: label })
    if (answer === 'confirm') {
      if (trigger instanceof HTMLElement) returnTo.current = trigger
      await run(action)
    }
  }
  return (
    <div className="source-account" data-account={source}>
      <div className="account-line" ref={heading}>
        <span className="login-source">
          <SourceBadge source={source} en={en} />
          <strong>{sourceName(source)}</strong>
        </span>
        <div className="login-status">
          {active && <UserAvatar className="account-avatar" src={a.avatar} name={status.active} en={en} />}
          <span className="account-name">
            {active ? <span data-tip={a.name}>{status.active}</span> : <small>{status[a.phase]}</small>}
            {active && a.checked && (
              <small>
                {cn('已验证', 'Verified')} {new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')}
              </small>
            )}
          </span>
        </div>
        {busy && <BusyIcon />}
        {a.phase === 'public' &&
          button(cn('仅在官网登录', 'Sign in on website'), () => void run({ ...base, op: 'website' }))}
        {pending && button(cn('检查登录', 'Check sign-in'), () => void run({ ...base, op: 'check' }))}
        {(active || pending) && (
          <button className="pill" type="button" onClick={() => void run({ ...base, op: 'disconnect' })}>
            {pending ? cn('取消', 'Cancel') : cn('退出账号', 'Sign out')}
          </button>
        )}
        {source === 'KG' &&
          (a.phase === 'guest' || a.phase === 'expired') &&
          button(
            cn('登记设备并登录', 'Register device and sign in'),
            () =>
              void confirm(
                { ...base, op: 'login', registerDevice: true },
                cn('向酷狗登记本次登录设备', 'Register this session with Kugou'),
                cn(
                  '歌单受限时可尝试此方式。轻音将向酷狗提交本次随机标识，不读取硬件序列号。退出后轻音会清除标识，酷狗可能保留设备记录。',
                  'For restricted playlists, send a random session ID to Kugou. No hardware serial is collected. LightMusic forgets the ID on sign-out. Kugou may keep the device record.'
                )
              )
          )}
        {(a.phase === 'guest' || a.phase === 'expired') &&
          button(cn('登录', 'Sign in'), () => void run({ ...base, op: 'login' }), true)}
      </div>
      {qr && pending && <AccountQr qr={qr} en={en} />}
      {feedback && <small role="status">{feedback}</small>}
    </div>
  )
}
