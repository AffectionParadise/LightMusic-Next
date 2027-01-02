import { ListViewport } from '../../ui/ListViewport'
import { useLayoutEffect, useRef, useState } from 'react'
import { sourceName } from '../../../../shared/catalogue'
import { officialAccountSources, upgradedWebsiteSources, type AccountRequest } from '../../../../shared/sourceAccounts'
import {
  type AccountView,
  accountError,
  requestAccount,
  useAccounts,
  refreshAccounts
} from '../accounts/session'
import { AccountQr } from '../accounts/AccountQr'
import { accountMatches, loginProgress, type LoginStep } from '../accounts/loginView'
import { useLoginStorage } from '../accounts/useLoginStorage'
import { askUser } from '../../ui/DecisionDialog'
import { Icon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { useDialogFocus } from '../../ui/Popups'
import { iconHint } from '../../ui/Tooltip'
import { BusyIcon } from '../../ui/BusyIcon'
import { UserAvatar } from '../../ui/UserAvatar'
import { SourceBadge } from '../tracks/TrackBadges'
import './sourceAccounts.css'
import { EmptyState } from '../../ui/EmptyState'

export function SourceLoginDialog({ en, close }: { en: boolean; close: () => void }) {
  const ref = useDialogFocus<HTMLElement>('sourceLogin', '.account-login-trigger')
  const accounts = useAccounts()
  const signedIn = accounts?.filter((a) => a.phase === 'active').length ?? 0
  return (
    <div
      className="backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={ref}
        className="dialog source-login-dialog"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="source-login-title"
        aria-describedby="source-login-note"
      >
        <div className="source-login-title">
          <h2 id="source-login-title">{en ? 'Music accounts' : '音源登录'}</h2>
          {accounts && (
            <span role="status">{en ? signedIn + ' signed in' : '已登录 ' + signedIn + ' 个音源'}</span>
          )}
          <span className="list-return-slot" aria-hidden />
          <button type="button" className="btn" {...iconHint(en ? 'Close' : '关闭')} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <ListViewport en={en} returnDock="toolbar" className="body">
          <p className="source-login-note" id="source-login-note">
            {en
              ? 'Choose a source and sign in on its website or scan with its mobile app. Saved sign-ins are encrypted on this device and checked on startup.'
              : '选择音源，在官网登录或用对应的手机 App 扫码。保存的登录信息会在本机加密，重启轻音时重新验证。'}
          </p>
          <AccountList accounts={accounts} en={en} dialog />
        </ListViewport>
      </section>
    </div>
  )
}

export function SourceAccounts({ en }: { en: boolean }) {
  const accounts = useAccounts()
  return <AccountList accounts={accounts} en={en} />
}

function AccountList({
  accounts,
  en,
  dialog
}: {
  accounts: ReturnType<typeof useAccounts>
  en: boolean
  dialog?: boolean
}) {
  const cn = (a: string, b: string) => (en ? b : a)
  const [query, filter] = useState('')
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
  if (!accounts.length)
    return (
      <EmptyState
        compact
        title={cn('暂无可用的音源账号。', 'No music sources available.')}
        description={cn('当前没有可登录或已连接的音源。', 'There are no music sources available to sign in or connect.')}
      />
    )
  const matches = new Set(accounts.filter(account => accountMatches(account, query)))
  const row = (account: AccountView) => (
    <LoginRow key={account.source} account={account} en={en} settings={!dialog} visible={matches.has(account)} />
  )
  const native = accounts.filter((a) => a.phase !== 'public')
  const websites = accounts.filter((a) => a.phase === 'public')
  const shownWebsites = websites.filter(account => matches.has(account))
  const label = cn('搜索音源或账号名', 'Find a source or account')
  return (
    <div className="source-accounts">
      {!dialog && (
        <small>
          {cn(
            '登录前可取消「在本机保留」，仅本次使用。重启后只恢复已保存的有效登录。选择「退出账号」可清除该音源保存的登录信息。',
            'Uncheck “Keep on this device” to sign in for this session only. Restart restores saved sign-ins. Sign out to remove a saved sign-in.'
          )}
        </small>
      )}
      <div className="account-filter">
        <ClearField
          searchIcon="search"
          aria-label={label}
          placeholder={label}
          value={query}
          change={filter}
          clearLabel={cn('清空筛选', 'Clear filter')}
          maxLength={128}
          autoComplete="off"
        />
        <small role="status">{en ? matches.size + ' of ' + accounts.length : matches.size + ' / ' + accounts.length}</small>
      </div>
      <Reveal mode="details">
        {!matches.size && (
          <EmptyState
            compact
            title={cn('没有匹配的音源或账号', 'No matching sources or accounts')}
            description={cn('试试音源简称、名称或已登录的账号昵称。', 'Try a source code, name or signed-in nickname.')}
          />
        )}
      </Reveal>
      {native.map(row)}
      <Reveal mode="details">
        {!!shownWebsites.length && (dialog ? (
          <small className="account-public-note">
            {shownWebsites.map((a) => sourceName(a.source)).join(en ? ', ' : '、')}
            {cn(
              ' 可在「设置 → 音源」管理独立官网会话，轻音只读取公开内容。',
              ' · Manage separate website sessions in Settings → Sources. Only public content appears here.'
            )}
          </small>
        ) : (
          <small>
            {cn(
              '独立官网会话 · 音悦台的官网频道可读取公开悦单。登录状态与云端收藏尚无法核验。',
              'Website session · YinYueTai channels can show public playlists. Sign-in and cloud favorites remain unverified.'
            )}
          </small>
        ))}
      </Reveal>
      {!dialog && websites.map(row)}
    </div>
  )
}

function LoginRow({ account: a, en, settings, visible }: {
  account: AccountView
  en: boolean
  settings: boolean
  visible: boolean
}) {
  const cn = (a: string, b: string) => (en ? b : a)
  const [operation, wait] = useState<AccountRequest['op']>(),
    [message, show] = useState('')
  const busy = !!operation || !!a.issuingQr
  const storage = useLoginStorage(a, en, busy)
  const { qr, scanned, error, expired } = a.login ?? {}
  const retryAt = a.loginRetryAt ?? 0
  const [elapsed, markElapsed] = useState(() => Date.now())
  const cooling = retryAt > elapsed
  useLayoutEffect(() => {
    if (!cooling) return
    const timeout = setTimeout(() => markElapsed(retryAt), Math.max(0, retryAt - Date.now()))
    return () => clearTimeout(timeout)
  }, [cooling, retryAt])
  const feedback = cooling
    ? accountError('qrLimited', en)
    : error === 'qrLimited'
      ? cn('已结束本地等待，可手动重试。', 'You can try signing in again.')
      : accountError(error, en) || message
  const request = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const active = a.phase === 'active',
    pending = a.phase === 'pending'
  const progress = loginProgress(a, operation === 'check')
  const labels: Record<LoginStep, string> = {
    scan: cn('扫码', 'Scan QR'),
    phone: cn('手机确认', 'Confirm on phone'),
    website: cn('网页登录', 'Website sign-in'),
    read: cn('读取账号', 'Read account'),
    check: cn('核验身份', 'Verify identity')
  }
  useLayoutEffect(() => {
    if (!pending || !qr) return
    const row = heading.current?.parentElement
    if (!row) return
    const body = row.closest('.source-login-dialog .body')
    const target = body && row.clientHeight > body.clientHeight
      ? row.querySelector('.account-qr img')
      : row
    target?.scrollIntoView({ block: 'nearest' })
  }, [pending, qr])
  const { source, revision } = a,
    base = { source, revision }
  const status = {
    guest: cn('未登录', 'Signed out'),
    active: a.name || cn('已登录', 'Signed in'),
    pending: a.confirmedQr
      ? cn('手机已确认，等待读取账号。', 'Confirmed on your phone. Waiting for account details.')
      : a.restoreBlocked
      ? cn('平台未通过验证，请检查登录或退出后重新登录。', 'Verification failed. Check sign-in or sign out and sign in again.')
      : a.restoring
      ? a.retryAt
        ? cn('暂时无法恢复，将自动重试', 'Could not restore sign-in. Will retry automatically.')
        : cn('正在恢复登录…', 'Restoring sign-in…')
      : a.issuingQr
        ? cn('正在获取二维码…', 'Getting QR code…')
        : qr
          ? scanned
            ? cn('已扫码，请在手机确认', 'Scanned. Confirm on your phone.')
            : cn('等待扫码', 'Waiting for scan')
          : a.officialLogin === 'pending'
            ? source === 'QQ'
              ? cn('请在 QQ 音乐窗口完成登录', 'Finish signing in on the QQ Music website')
              : source === 'XM'
                ? cn('请在喜马拉雅窗口完成登录', 'Finish signing in on the Ximalaya website')
                : cn('请在网易云窗口完成登录', 'Finish signing in on the NetEase website')
            : officialAccountSources.some((s) => s === source)
              ? cn('请在' + sourceName(source) + '窗口完成登录', 'Finish signing in on the website')
              : cn('等待平台确认', 'Awaiting confirmation'),
    public: cn('仅公开内容 · 请在官网退出登录', 'Public content only · Sign out on the website'),
    expired: expired ? cn('二维码已失效', 'QR code expired') : cn('登录已过期', 'Expired')
  }
  useLayoutEffect(() => {
    if (busy || !returnTo.current) return
    const previous = returnTo.current
    returnTo.current = null
    if (document.activeElement !== document.body) return
    const target =
      previous.isConnected && !previous.matches(':disabled')
        ? previous
        : heading.current?.querySelector('button:enabled')
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }, [busy, revision, message])
  async function run(q: AccountRequest) {
    const id = ++request.current
    const focused = document.activeElement
    if (focused instanceof HTMLElement && heading.current?.parentElement?.contains(focused))
      returnTo.current = focused
    wait(q.op)
    show('')
    try {
      const result = await requestAccount(q)
      if (request.current !== id) return
      const fresh = result.accounts.find((item) => item.source === source)
      if (!fresh) return

      show(
        fresh.phase === 'pending' || (qr && fresh.phase === 'expired') ? '' : accountError(result.error, en)
      )
    } catch {
      if (request.current === id) show(accountError('network', en))
    } finally {
      if (request.current === id) wait(undefined)
    }
  }
  const button = (text: string, click: () => void, primary = false) => (
    <button
      type="button"
      className={'pill' + (primary ? ' primary' : '')}
      disabled={busy || cooling}
      onClick={click}
    >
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
  const content = (
    <div className="source-account" data-account={source} data-phase={a.phase} data-login-error={error}>
      <div className="account-line" ref={heading}>
        <span className="login-source">
          <SourceBadge source={source} en={en} />
          <strong>{sourceName(source)}</strong>
        </span>
        <div className="login-status" aria-live="polite" aria-atomic="true">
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
        {busy && operation !== 'refreshQr' && !a.issuingQr && <BusyIcon />}
        {storage.choice}
        {a.sessionOnly && (active || pending) && <small>{cn('仅本次登录', 'Session only')}</small>}
        {a.phase === 'public' &&
          button(cn('管理官网会话', 'Manage website session'), () => void run({ ...base, op: 'website' }))}
        {settings && !pending && upgradedWebsiteSources.some((s) => s === source) &&
          button(cn('旧官网会话', 'Legacy website session'), () => void run({ ...base, op: 'website' }))}
        {pending &&
          (!a.restoring || !!a.retryAt) &&
          button(cn('检查登录', 'Check sign-in'), () => void run({ ...base, op: 'check' }))}
        {(active || pending) && (
          <button
            className="pill"
            type="button"
            disabled={(operation === 'refreshQr' && !a.issuingQr) || operation === 'disconnect'}
            onClick={() => {
              const disconnect = { ...base, op: 'disconnect' } as const
              if (a.sessionOnly || (pending && !a.restoring)) void run(disconnect)
              else void confirm(disconnect, cn('退出账号', 'Sign out'),
                cn('将清除此音源在本机保存的登录信息。', 'This removes this source’s saved sign-in from this device.'))
            }}
          >
            {pending && !a.restoring ? cn('取消', 'Cancel') : cn('退出账号', 'Sign out')}
          </button>
        )}
        {source === 'KG' &&
          (a.phase === 'guest' || a.phase === 'expired') &&
          button(
            cn('登记设备并登录', 'Register device and sign in'),
            () =>
              void confirm(
                { ...base, op: 'login', ...storage.option, registerDevice: true },
                cn('向酷狗登记本次登录设备', 'Register this session with Kugou'),
                cn(
                  '登记设备不保证解除歌单限制。轻音将向酷狗提交本次随机标识，不读取硬件序列号。退出账号后轻音会清除标识，酷狗可能保留设备记录。',
                  'Registration may not lift playlist restrictions. Sends a random session ID to Kugou. No hardware serial is collected. LightMusic forgets the ID on sign-out. Kugou may keep the device record.'
                )
              )
          )}
        {(source === 'QQ' || source === 'XM') && (a.phase === 'guest' || a.phase === 'expired') &&
          button(cn('在官网登录', 'Sign in on website'), () => void run({ ...base, op: 'login', ...storage.option, official: true }))}
        {(a.phase === 'guest' || a.phase === 'expired') &&
          button(
            source === 'NC' || officialAccountSources.some((s) => s === source)
              ? cn('在官网登录', 'Sign in on website')
              : expired || error === 'qrInterrupted'
                ? cn('刷新二维码', 'Refresh QR code')
                : cn('登录', 'Sign in'),
            () => void run({ ...base, op: 'login', ...storage.option, ...(source === 'NC' && { official: true }) }),
            true
          )}
      </div>
      <Reveal mode="details">
        {progress && (
          <ol className="login-steps" aria-label={cn('登录步骤', 'Sign-in progress')}>
            {progress.steps.map((step, index) => (
              <li key={step} aria-current={progress.current === step ? 'step' : undefined}>
                <span aria-hidden>{index + 1}</span>
                {labels[step]}
              </li>
            ))}
          </ol>
        )}
      </Reveal>
      {(qr || a.issuingQr) && pending && (
        <AccountQr
          account={a}
          en={en}
          busy={busy}
          refreshing={operation === 'refreshQr' || a.issuingQr}
          refresh={() => void run({ ...base, op: 'refreshQr' })}
        />
      )}
      {active && a.temporary && (
        <small role="status">
          {cn(
            '无法安全保存登录信息，重启后可能需要重新登录。',
            'Could not save this sign-in securely. You may need to sign in again after restarting.'
          )}
        </small>
      )}
      {feedback && <small role="status">{feedback}</small>}
    </div>
  )
  // 查询变化时保留进行中的操作及反馈。
  return <Reveal mode="details" className="login-row">{visible && content}</Reveal>
}
