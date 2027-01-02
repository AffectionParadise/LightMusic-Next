import { ShieldCheck, ChevronDown, Info } from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import type { SourceAccount } from '../../../../shared/sourceAccounts'
import { ListViewport } from '../../ui/ListViewport'
import { Reveal } from '../../ui/Disclosure'
import { UserAvatar } from '../../ui/UserAvatar'
import { SourceBadge } from '../tracks/TrackBadges'
import { SessionPanel } from './AccountPanels'
import type { AccountBrowser } from './useAccountBrowser'

type Props = {
  account: SourceAccount
  en: boolean
  browser: Pick<AccountBrowser, 'base' | 'cn' | 'nickname' | 'header' | 'status' | 'commands' | 'viewport'>
  button: (label: string, click: () => void, primary?: boolean) => React.ReactNode
  showStatus: string
}

export function AccountHeader({ account: a, en, browser, showStatus }: Omit<Props, 'button'>) {
  const {
    cn, nickname,
    header: { sessionOpen, showSession, sessionTrigger },
    viewport: { heading, short }
  } = browser
  const { source } = a
  const verified = a.checked
    ? cn('已验证 ', 'Verified ') + new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')
    : ''
  const identity = [
    sourceName(source),
    cn('本次登录', 'This session'),
    verified
  ]
    .filter(Boolean)
    .join(' · ')
  const sessionLabel = cn('登录状态', 'Sign-in status')
  return (
    <div className="account-heading" ref={heading}>
      <div className="account-portrait">
        <UserAvatar className="account-avatar" src={a.avatar} name={nickname} en={en} />
        <SourceBadge source={source} en={en} />
      </div>
      <div className="account-identity">
        <h1 data-tip={nickname}>{nickname}</h1>
        <small data-tip={identity}>
          <i aria-hidden />
          {sourceName(source)}
          <span className="account-sign-in"> · {cn('本次登录', 'This session')}</span>
          <span>{verified && ' · ' + verified}</span>
        </small>
      </div>
      {showStatus && !short && (
        <div className="account-message" role="status" data-tip={showStatus}>
          <Info size={16} aria-hidden />
          <small>{showStatus}</small>
        </div>
      )}
      <span className="list-return-slot" aria-hidden />
      <button
        type="button"
        ref={sessionTrigger}
        className="pill account-session-toggle"
        aria-label={sessionLabel}
        aria-expanded={sessionOpen}
        aria-controls="account-session-panel"
        data-tip={sessionLabel}
        onClick={() => showSession(!sessionOpen)}
      >
        <ShieldCheck size={17} aria-hidden />
        <span>{sessionLabel}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
    </div>
  )
}

export function AccountSession({ account: a, en, browser, button }: Omit<Props, 'showStatus'>) {
  const {
    base, cn, nickname,
    header: { sessionOpen },
    status: { busy },
    commands: { run, confirm }
  } = browser
  const { source } = a
  return (
    <div className="account-top">
      <div id="account-session-panel">
        <Reveal mode="details" keepTriggerVisible={false}>
          {sessionOpen && (
            <ListViewport en={en} returnDock="toolbar" className="account-session-scroll scroll">
              <SessionPanel en={en} account={a}>
                {button(cn('重新验证', 'Verify'), () => void run({ ...base, op: 'check' }), true)}
                {(a.canRenew || a.sessionControls) &&
                  button(cn('续期登录', 'Renew session'), () => void run({ ...base, op: 'renew' }))}
                {button(
                  cn('退出本机账号', 'Sign out locally'),
                  () =>
                    void confirm(
                      { ...base, op: 'disconnect' },
                      cn('退出本机账号', 'Sign out locally'),
                      nickname +
                        cn(
                          '。清除本机保存的登录信息，保留已导入的本地收藏。',
                          '. Remove the saved sign-in from this device and keep imported favorites.'
                        )
                    )
                )}
                {a.sessionControls && (
                  <button
                    className="pill session-exit"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void confirm(
                        { ...base, op: 'logout' },
                        cn('结束平台会话', 'End platform session'),
                        cn(
                          `向${sourceName(source)}请求退出当前会话并清除轻音中的登录信息。`,
                          `Ask ${sourceName(source)} to end this session and clear your local sign-in.`
                        )
                      )
                    }
                  >
                    {cn('结束平台会话', 'End platform session')}
                  </button>
                )}
              </SessionPanel>
            </ListViewport>
          )}
        </Reveal>
      </div>
    </div>
  )
}
