import { createContext, useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import type { AccountSource, SourceAccount, PersonalFeed } from '../../../../shared/sourceAccounts'
import { sourceName } from '../../../../shared/catalogue'
import { ChevronDown, Sparkles } from 'lucide-react'
import { iconHint } from '../../ui/Tooltip'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { useChoice } from '../../ui/browseMemory'
import { MenuButton } from '../../ui/Popups'
import { SourceBadge } from '../tracks/TrackBadges'
import { useSignedInAccounts } from './session'
import type { AccountScroll } from './useAccountScroll'
import { feeds, sectionsOf, sectionOf, type Section } from './sections'
import './accounts.css'
import './accountSidebar.css'

type Destination = {
  source: AccountSource
  revision: number
  section: Section
  feed?: PersonalFeed
  fallback?: boolean
  preview?: boolean
  visitId: number
  scroll: AccountScroll
}
type Navigation = {
  accounts: SourceAccount[]
  route?: Destination
  visit: (account: SourceAccount, section: Section, feed?: PersonalFeed, preview?: boolean) => void
}
export const AccountNavigation = createContext<Navigation | undefined>(undefined)

// 与目录详情一样临时打开，不持久化用户账号，不覆盖前页的滚动和选中状态。
export function useAccountNavigation(beforeOpen: () => void) {
  const accounts = useSignedInAccounts()
  const [route, move] = useState<Destination>()
  const origin = useRef<HTMLElement>(undefined)
  const current = accounts.find((a) => a.source === route?.source && a.revision === route.revision)
  useLayoutEffect(() => {
    if (route && !current) {
      if (document.activeElement === document.body) back()
      else move(undefined)
    }
  }, [route, current])
  const sequence = useRef(0)
  const positions = useRef(new Map<AccountSource, AccountScroll>())
  useLayoutEffect(() => {
    const slots = positions.current
    for (const [source, slot] of slots)
      if (!route || !accounts.some(a => a.source === source && a.revision === slot.revision))
        slots.delete(source)
  }, [accounts, route])
  function visit(a: SourceAccount, section: Section, feed?: PersonalFeed, preview?: boolean) {
    if (!route && document.activeElement instanceof HTMLElement) {
      const focused = document.activeElement
      origin.current = focused.closest('.popup-menu')
        ? (document.querySelector<HTMLElement>('.library .account-link[aria-expanded="true"]') ?? focused)
        : focused
    }
    beforeOpen()
    const choices = sectionsOf(a)
    const supported = choices.includes(section)
    const valid = feed && feed !== 'playlist' && sectionOf(feed) === section && a.feeds.includes(feed)
    const last = positions.current.get(a.source)
    const scroll = last?.revision === a.revision ? last : { revision: a.revision }
    positions.current.set(a.source, scroll)
    move({
      preview,
      scroll,
      visitId: ++sequence.current,
      fallback: !supported || (!!feed && !valid),
      source: a.source,
      revision: a.revision,
      section: supported ? section : choices[0],
      feed: valid ? feed : undefined
    })
  }
  function back() {
    move(undefined)
    const target = origin.current
    requestAnimationFrame(() => {
      // 离开已折叠账号时移除最后一个可见行。
      if (target?.matches('.account-nav')) {
        const toggle = document.querySelector<HTMLElement>('.library aside .account-toggle[aria-expanded="false"]')
        if (toggle) {
          toggle.focus()
          return
        }
      }
      const button =
        target?.isConnected && !target.closest('[inert]') && target.getClientRects().length
          ? target
          : document.querySelector<HTMLElement>('.library aside [aria-current="page"]')
      button?.focus({ preventScroll: true })
    })
  }
  function changeSection(section: Section, feed?: PersonalFeed) {
    move((prev) =>
      prev && (prev.section !== section || prev.feed !== feed) ? { ...prev, section, feed } : prev
    )
  }
  const navigation: Navigation = { accounts, route, visit }
  return { navigation, current, route, back, changeSection, close: () => move(undefined) }
}

// 退出过渡期间仍从上下文读取选择，侧栏始终只有一个当前页和滑动标记。
function AccountRow({ account, en, labels }: { account: SourceAccount; en: boolean; labels: boolean }) {
  const nav = useContext(AccountNavigation)!
  const selected = nav.route?.source === account.source
  const name = sourceName(account.source)
  return (
    <button
      type="button"
      className={'nav account-nav' + (selected ? ' selected' : '')}
      data-source={account.source}
      aria-label={name}
      aria-current={selected ? 'page' : undefined}
      data-tip={labels ? account.name : name}
      onClick={() => {
        if (!selected) nav.visit(account, nav.route?.section ?? 0, nav.route?.feed)
      }}
    >
      <SourceBadge source={account.source} en={en} />
      {labels && <span>{name}</span>}
    </button>
  )
}

export function AccountSidebar({ en, labels, login }: { en: boolean; labels: boolean; login: () => void }) {
  const nav = useContext(AccountNavigation)
  const group = useId()
  const [fold, setFold] = useChoice('tab', 'online.accountSidebar', ['', 'collapsed'], '')
  if (!nav) return null
  const count = nav.accounts.length
  const collapsible = count > 1
  const expanded = !collapsible || !fold
  const title = en ? 'Sign in to a music source' : '登录音源'
  const caption = count ? (en ? 'SIGNED IN' : '已登录音源') : (en ? 'ACCOUNTS' : '音源账号')
  const toggle = en
    ? expanded ? 'Collapse signed-in sources' : 'Expand signed-in sources'
    : expanded ? '收起已登录音源' : '展开已登录音源'
  const summary = en ? count + ' sources' : '共 ' + count + ' 个音源'
  return (
    <>
      <div className="caption row account-caption">
        {collapsible ? (
          <button
            type="button"
            className="account-toggle"
            aria-label={toggle}
            aria-description={summary}
            aria-expanded={expanded}
            aria-controls={group}
            data-tip={toggle + ' · ' + summary}
            onClick={() => setFold(expanded ? 'collapsed' : '')}
            onKeyDown={(e) => {
              if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              e.stopPropagation()
              setFold(e.key === 'ArrowLeft' ? 'collapsed' : '')
            }}
          >
            <ChevronDown aria-hidden="true" />
            {labels && caption}
            <small>{count}</small>
          </button>
        ) : (
          <>
            {labels && caption}
            <div className="grow" />
          </>
        )}
        <button
          type="button"
          className="btn account-login-trigger"
          {...iconHint(title)}
          aria-haspopup="dialog"
          onClick={login}
        >
          <Icon name="sourceLogin" />
        </button>
      </div>
      <div id={group} className="account-sources">
        {nav.accounts.map((a) => (
          <Reveal key={a.source}>
            {(expanded || nav.route?.source === a.source) && <AccountRow account={a} en={en} labels={labels} />}
          </Reveal>
        ))}
      </div>
    </>
  )
}

export function AccountLink({
  en,
  section,
  source,
  feed
}: {
  en: boolean
  section: 0 | 1 | 2
  source?: string
  feed?: PersonalFeed
}) {
  const nav = useContext(AccountNavigation)
  const [selected, pick] = useState<{ source: AccountSource; revision: number }>()
  if (!nav) return null
  const supported = nav.accounts.filter(
    (a) => (!source || source === 'ALL' || source === a.source) && sectionsOf(a).includes(section)
  )
  const matching = feed ? supported.filter((a) => a.feeds.includes(feed)) : []
  const choices = matching.length ? matching : supported
  const active = choices.find((a) => a.source === selected?.source && a.revision === selected.revision)
  const account = choices[0]
  if (!account) return null
  const label = (
    en ? ['For you', 'Cloud favorites', 'Cloud history'] : ['个性推荐', '云端收藏', '云端记录']
  )[section]
  const recommendation = section === 0
  const mark = recommendation ? (
    <Sparkles className="account-link-mark" size={15} aria-hidden="true" />
  ) : (
    section === 1 && <Icon name="cloudFavorites" />
  )
  const cls = 'pill account-link ' + ['recommendation-link', 'cloud-link cloud-favorites', ''][section]
  const caption = matching.length && feed ? feeds[feed][Number(en)] : label
  const recent = en ? 'Last used' : '上次访问'
  if (choices.length > 1)
    return (
      <MenuButton
        title={label}
        cls={cls}
        menuClass={'two-line-menu account-chooser' + (section === 1 ? ' favorite-sources' : '')}
        align={section === 2 ? 'end' : 'start'}
        hint={
          active
            ? [label, recent, sourceName(active.source)].join(' · ')
            : label + (en ? ' · Choose a music account' : ' · 选择已登录音源')
        }
        content={
          <>
            <div className="menu-heading" aria-hidden="true">
              {caption}
              <small>{choices.length + (en ? ' sources' : ' 个音源')}</small>
            </div>
            {choices.map((a) => {
              const name = sourceName(a.source)
              const nickname = a.name?.trim()
              const user = nickname && nickname !== name ? nickname : en ? 'Signed in' : '已登录'
              const last = a === active ? recent : ''
              return (
                <button
                  type="button"
                  role="menuitem"
                  key={a.source}
                  aria-label={[name, user, last].filter(Boolean).join(' · ')}
                  onClick={() => {
                    pick({ source: a.source, revision: a.revision })
                    nav.visit(a, section, feed)
                  }}
                >
                  <SourceBadge source={a.source} en={en} />
                  <span className="account-identity">
                    <strong>{name}</strong>
                    {last && <small className="account-recent">{last}</small>}
                    <small dir="auto">
                      {user}
                    </small>
                  </span>
                </button>
              )
            })}
          </>
        }
      >
        {mark}
        <span>{label}{section !== 1 && active ? ' · ' + sourceName(active.source) : ''}</span>
        <ChevronDown className="account-chevron" aria-hidden="true" size={16} />
      </MenuButton>
    )
  return (
    <button
      type="button"
      aria-label={label}
      className={cls}
      data-tip={sourceName(account.source) + ' · ' + label}
      onClick={() => nav.visit(account, section, feed)}
    >
      {mark}
      <span>{label}</span>
    </button>
  )
}
