import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import type { AccountSource, SourceAccount, PersonalFeed } from '../../../../shared/sourceAccounts'
import { sourceName } from '../../../../shared/catalogue'
import { ChevronDown, Sparkles } from 'lucide-react'
import { iconHint } from '../../ui/Tooltip'
import { Icon } from '../../ui/Controls'
import { MenuButton } from '../../ui/Popups'
import { SourceBadge } from '../tracks/TrackBadges'
import { useSignedInAccounts } from './session'
import { feeds, sectionsOf, sectionOf, type Section } from './sections'
import './accounts.css'

type Destination = {
  source: AccountSource
  revision: number
  section: Section
  feed?: PersonalFeed
  fallback?: boolean
  preview?: boolean
  visitId: number
}
type Navigation = {
  accounts: SourceAccount[]
  route?: Destination
  visit: (account: SourceAccount, section: Section, feed?: PersonalFeed, preview?: boolean) => void
}
export const AccountNavigation = createContext<Navigation | undefined>(undefined)

// Like a catalogue detail, this is a transient destination. Do not persist a
// user's account or replace the previous page's scroll and selection state.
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
    move({
      preview,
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
      const button =
        target?.isConnected && target.getClientRects().length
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

export function AccountSidebar({ en, labels, login }: { en: boolean; labels: boolean; login: () => void }) {
  const nav = useContext(AccountNavigation)
  if (!nav) return null
  const title = en ? 'Sign in to a music source' : '登录音源'
  const caption = nav.accounts.length ? (en ? 'SIGNED IN' : '已登录音源') : (en ? 'ACCOUNTS' : '音源账号')
  return (
    <>
      <div className="caption row account-caption">
        {labels && caption}
        <div className="grow" />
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
      {nav.accounts.map((a) => {
        const selected = nav.route?.source === a.source
        const name = sourceName(a.source)
        return (
          <button
            type="button"
            key={a.source}
            className={'nav account-nav' + (selected ? ' selected' : '')}
            data-source={a.source}
            aria-label={name}
            aria-current={selected ? 'page' : undefined}
            data-tip={labels ? a.name : name}
            onClick={() => {
              if (!selected) nav.visit(a, nav.route?.section ?? 0, nav.route?.feed)
            }}
          >
            <SourceBadge source={a.source} en={en} />
            {labels && <span>{name}</span>}
          </button>
        )
      })}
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
