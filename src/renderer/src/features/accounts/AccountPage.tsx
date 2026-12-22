import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { sourceName } from '../../../../shared/catalogue'
import { duration } from '../../../../shared/model'
import type {
  AccountRequest,
  PersonalFeed,
  SourceAccount,
  PersonalItem,
  SyncPreview
} from '../../../../shared/sourceAccounts'
import { Icon } from '../../ui/Controls'
import { PageTabs } from '../../ui/PageTabs'
import { UserAvatar } from '../../ui/UserAvatar'
import { askUser } from '../../ui/DecisionDialog'
import { BusyIcon } from '../../ui/BusyIcon'
import { useItemMenu } from '../../ui/useItemMenu'
import { isRowContent } from '../../ui/rowActions'
import { appendPage, replaceKeys, type Loaded } from './pages'
import {
  PersonalBanner,
  AccountCover,
  AccountLoading,
  AccountMessage,
  SessionPanel,
  SyncPanel
} from './AccountPanels'
import { useShortAccount } from './accountViewport'
import { SourceBadge } from '../tracks/TrackBadges'
import { Sparkles, Heart, History, UserRound, Cloud, CloudCheck, RefreshCw, Info } from 'lucide-react'
import { ResultBack } from '../catalogue/LookupSummary'
import { RecommendationChoices } from '../catalogue/RecommendationChoices'
import { accountError, requestAccount, currentSession } from './session'
import { feeds, feedName as nameOf, sectionsOf, sectionOf, countLabels, type Section } from './sections'

type Page = { feed: PersonalFeed; page: number; list?: string }
type Snapshot = {
  route: Page
  data: Loaded
  top: number
  focus?: string
  parent?: Snapshot
  detail?: PersonalItem
  selected?: string
}
type Props = {
  account: SourceAccount
  en: boolean
  initial: { section: Section; feed?: PersonalFeed; fallback?: boolean; preview?: boolean }
  changeSection: (section: Section, feed?: PersonalFeed) => void
  back: () => void
  notice: (message: string, failed: boolean) => void
}
export function AccountPage({ account: a, en, initial, changeSection, back, notice }: Props) {
  const cn = (a: string, b: string) => (en ? b : a)
  const [busy, wait] = useState(false),
    [message, show] = useState('')
  const [data, set] = useState<Loaded>(),
    [route, move] = useState<Page>(),
    [plan, preview] = useState<SyncPreview>()
  const short = useShortAccount()
  const section = initial.section
  const [parent, remember] = useState<Snapshot>()
  const [picked, select] = useState<string>()
  const [cloud, markCloud] = useState(new Map<string, boolean>())
  const [checking, checkRow] = useState<string>()
  const [writing, lock] = useState(false)
  const [paused, pause] = useState(false)
  const [restricted, restrict] = useState(false)
  const [blocked, block] = useState(false)
  const [fallbackNotice, explain] = useState(!!initial.fallback)
  const [detail, setDetail] = useState<PersonalItem>()
  const [recheck, requireCheck] = useState(false)
  const anchor = useRef<{ top: number; focus?: string }>(undefined)
  const previewTop = useRef(0)
  const sentinel = useRef<HTMLDivElement>(null)
  const running = useRef(false)
  const menu = useItemMenu()
  const sections = sectionsOf(a)
  const feedName = (feed: PersonalFeed) => nameOf(a, feed, en)
  const choices = (id: Section) => a.feeds.filter((f) => f !== 'playlist' && sectionOf(f) === id)
  const visible = choices(section)
  const view = useRef<HTMLDivElement>(null)
  const [adding, choose] = useState<{ key: string; title: string }>()
  const [editable, editList] = useState<{ key: string; title: string }>()
  const request = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const { source, revision } = a,
    base = { source, revision }
  useLayoutEffect(() => {
    if (busy || !returnTo.current) return
    const previous = returnTo.current
    returnTo.current = null
    if (document.activeElement !== document.body) return
    const target = previous.isConnected ? previous : heading.current?.querySelector('button:enabled')
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }, [busy, revision, message])
  function save(focus: string) {
    if (data && route)
      remember({ route, data, top: view.current?.scrollTop ?? 0, focus, parent, detail, selected: picked })
  }
  function restore(saved: Snapshot) {
    ++request.current
    running.current = false
    wait(false)
    lock(false)
    pause(false)
    show('')
    requireCheck(false)
    select(saved.selected)
    set(saved.data)
    move(saved.route)
    remember(saved.parent)
    setDetail(saved.detail)
    editList(saved.detail?.editable ? saved.detail : undefined)
    choose(undefined)
    preview(undefined)
    changeSection(
      sectionOf(saved.parent?.route.feed ?? saved.route.feed),
      saved.parent?.route.feed ?? saved.route.feed
    )
    anchor.current = saved
  }
  useLayoutEffect(() => {
    const mark = anchor.current,
      el = view.current
    if (!mark || !el || plan) return
    anchor.current = undefined
    el.scrollTop = mark.top
    if (mark.focus)
      Array.from(el.querySelectorAll<HTMLElement>('[data-item]'))
        .find((row) => row.dataset.item === mark.focus)
        ?.focus({ preventScroll: true })
  }, [data, plan])
  useEffect(() => {
    if (!plan?.expires) return
    const id = setTimeout(
      () => {
        if (!running.current) {
          preview(undefined)
          anchor.current = { top: previewTop.current }
          show(cn('预览已过期，请重新预览', 'Preview expired. Preview again.'))
        }
      },
      Math.max(0, plan.expires - Date.now())
    )
    return () => clearTimeout(id)
  }, [plan, en])
  async function run(q: AccountRequest, child = false) {
    const append = q.op === 'feed' && q.page > 1
    if (running.current && (writing || q.op !== 'feed' || append)) return
    running.current = true
    lock(q.op !== 'feed')
    if (q.op === 'preview' && !plan) previewTop.current = view.current?.scrollTop ?? 0
    const id = ++request.current
    const focused = document.activeElement
    if (focused instanceof HTMLElement && heading.current?.parentElement?.contains(focused))
      returnTo.current = focused
    wait(true)
    block(false)
    show('')
    if (q.op === 'feed' && !append) {
      pause(false)
      requireCheck(false)
      select(undefined)
      set(undefined)
      markCloud(new Map())
      checkRow(undefined)
      move(q)
      preview(undefined)
      if (q.feed !== 'playlist') {
        changeSection(sectionOf(q.feed), q.feed)
        if (!child) {
          remember(undefined)
          choose(undefined)
        }
        setDetail(undefined)
        editList(undefined)
      }
      if (q.feed !== 'playlists') choose(undefined)
      view.current?.scrollTo(0, 0)
    }
    try {
      const result = await requestAccount(q, () => request.current === id && currentSession(a))
      if (request.current !== id && q.op !== 'logout' && result.error !== 'expired') return
      const fresh = result.accounts.find((item) => item.source === source)
      if (q.op === 'logout' && fresh?.phase === 'guest') {
        notice(
          result.error
            ? cn(
                '本地已退出，未能确认平台会话已结束。请在网易云设备管理中核对。',
                'Signed out locally. Check NetEase device management to confirm the remote sign-out.'
              )
            : cn('平台会话已结束，本地已退出', 'Platform session ended. Signed out locally.'),
          !!result.error
        )
        return
      }
      if (fresh?.phase !== 'active' || fresh.revision !== revision) {
        notice(accountError(result.error || 'changed', en), true)
        return
      }
      if (result.error) {
        if (q.op === 'preview' && plan) {
          anchor.current = { top: previewTop.current }
          preview(undefined)
        }
        if (append) pause(true)
        if (result.error === 'listRestricted') {
          restrict(true)
          block(true)
        }
        if (result.error === 'uncertain' || result.error === 'unchanged') requireCheck(true)
        if (q.op === 'sync') {
          anchor.current = { top: previewTop.current }
          preview(undefined)
          show(
            [
              result.completed ? cn('已确认 ', 'Verified · ') + result.completed : '',
              accountError(result.error, en),
              cn('请重新预览剩余差异', 'Preview remaining changes again.')
            ]
              .filter(Boolean)
              .join(' · ')
          )
          return
        }
        show(accountError(result.error, en))
        if (result.error === 'changed') {
          const parentKey = q.op === 'feed' ? q.list : q.op === 'member' && q.value ? q.key : undefined
          const old = parentKey ? parent?.data : data
          const previous = parentKey ? parent?.route : route
          const key = parentKey ?? ('key' in q ? q.key : undefined)
          const item = key && old?.items.find((i) => i.key === key)
          if (old && previous && item) {
            const fresh = await requestAccount(
              { ...base, op: 'feed', feed: previous.feed, list: previous.list, page: item.page },
              () => request.current === id && currentSession(a)
            )
            if (request.current !== id) return
            const updated = fresh.page && replaceKeys(old, item.page, fresh.page)
            if (parentKey && parent)
              restore({ ...parent, data: updated ?? old, focus: undefined, selected: undefined })
            else if (updated) {
              set(updated)
              select(undefined)
            }
            requireCheck(!updated)
            show(
              updated
                ? cn('列表已核对，请重新选择', 'List verified. Select the item again.')
                : cn('列表已变化，请刷新后重新选择', 'List changed. Refresh and select again.')
            )
          }
        }
        return
      }
      if (q.op === 'check') show(cn('已验证本人身份', 'Identity verified'))
      if (q.op === 'feed') {
        if (!result.page) {
          pause(true)
          show(accountError('network', en))
          return
        }
        if (q.feed === 'likes') restrict(false)
        move(q)
        pause(false)
        set(appendPage(append ? data : undefined, result.page, q.page, q.feed))
      }
      if (q.op === 'preview') {
        restrict(false)
        requireCheck(false)
        preview(result.preview)
        view.current?.scrollTo(0, 0)
      }
      if (q.op === 'renew') {
        preview(undefined)
        show(cn('会话已续期，已核对本人身份', 'Session renewed and identity verified'))
      }
      if (q.op === 'sync') {
        markCloud(new Map())
        preview(undefined)
        show(cn('已确认同步 ', 'Confirmed changes · ') + result.completed)
        if (route?.feed === 'likes' && (q.direction === 'push' || !data)) {
          const updated = await requestAccount(
            { ...base, op: 'feed', feed: 'likes', page: 1 },
            () => request.current === id
          )
          if (request.current !== id) return
          if (updated.page) {
            move({ feed: 'likes', page: 1 })
            set(appendPage(undefined, updated.page, 1, 'likes'))
            view.current?.scrollTo(0, 0)
          } else {
            requireCheck(true)
            show(cn('已确认同步，喜欢列表需刷新', 'Sync verified. Refresh likes.'))
          }
        } else anchor.current = { top: previewTop.current }
      }
      if (q.op === 'member') {
        choose(undefined)
        if (q.value && parent) restore(parent)
        show(cn('已回读歌单曲目', 'Playlist membership verified'))
        if (!q.value) set((old) => old && { ...old, items: old.items.filter((i) => i.key !== q.key) })
      }
      if (q.op === 'subscribe') {
        show(cn('已回读云端收藏状态', 'Subscription verified'))
        set(
          (old) =>
            old && {
              ...old,
              items: old.items.map((item) =>
                item.key === q.key ? { ...item, subscription: q.value } : item
              )
            }
        )
      }
      if (q.op === 'dislike') {
        show(cn('已提交不感兴趣反馈', 'Feedback submitted'))
        set((old) => old && { ...old, items: old.items.filter((item) => item.key !== q.key) })
      }
      if (q.op === 'like') {
        show(cn('已更新云端喜欢', 'Cloud likes updated'))
        const changed = data?.items.find((item) => item.key === q.key)
        if (changed) markCloud((old) => new Map(old).set(changed.identity ?? changed.key, q.value))
        if (!q.value && route?.feed === 'likes')
          set((old) => old && { ...old, items: old.items.filter((i) => i.key !== q.key) })
      }
    } catch {
      if (request.current === id) {
        if (append) pause(true)
        const write = ['member', 'subscribe', 'like', 'dislike', 'sync', 'logout'].includes(q.op)
        if (q.op === 'sync' || q.op === 'preview') {
          if (plan) anchor.current = { top: previewTop.current }
          preview(undefined)
        }
        requireCheck(write)
        show(accountError(write ? 'uncertain' : 'network', en))
      }
    } finally {
      if (request.current === id) {
        running.current = false
        wait(false)
        lock(false)
      }
    }
  }
  const load = (feed: PersonalFeed, page = 1, list?: string) =>
    void run({ ...base, op: 'feed', feed, page, list })
  useEffect(() => {
    const root = view.current,
      end = sentinel.current
    if (!root || !end || !route || busy || plan || paused || !data?.more || recheck) return
    const generation = request.current
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          generation === request.current &&
          entries.some((e) => e.isIntersecting) &&
          !running.current &&
          root.getClientRects().length &&
          !root.closest('[inert]')
        )
          load(route.feed, route.page + 1, route.list)
      },
      { root, rootMargin: '0px 0px ' + Math.round(root.clientHeight * 1.7) + 'px 0px' }
    )
    observer.observe(end)
    return () => observer.disconnect()
  }, [busy, plan, paused, route, data, recheck])
  const button = (text: string, click: () => void, primary = false) => (
    <button type="button" className={'pill' + (primary ? ' primary' : '')} disabled={busy} onClick={click}>
      {text}
    </button>
  )
  async function confirm(action: AccountRequest, label: string, description: string) {
    const trigger = document.activeElement
    if (running.current) return
    const id = request.current
    const answer = await askUser({
      kind: action.op === 'sync' || ('value' in action && action.value) ? 'playlist' : 'remove',
      title: label,
      description: sourceName(source) + ' · ' + description,
      confirm: label
    })
    if (
      answer === 'confirm' &&
      id === request.current &&
      currentSession(a) &&
      !running.current &&
      (action.op !== 'sync' ||
        (plan?.key === action.preview && (!plan.expires || Date.now() < plan.expires)))
    ) {
      if (trigger instanceof HTMLElement) returnTo.current = trigger
      await run(action)
    }
  }
  const option = (text: string, click: () => void) => (
    <button type="button" role="menuitem" onClick={click}>
      {text}
    </button>
  )
  // Read on demand. Never infer cloud membership from a local heart or fetch it for every visible row.
  async function cloudAction(item: PersonalItem) {
    if (running.current || !currentSession(a)) return
    const generation = request.current
    let liked = route?.feed === 'likes'
    if (!liked) {
      running.current = true
      checkRow(item.key)
      wait(true)
      try {
        const result = await requestAccount(
          { ...base, op: 'likeStatus', key: item.key },
          () => generation === request.current && currentSession(a)
        )
        if (generation !== request.current || !currentSession(a)) return
        if (result.error || typeof result.liked !== 'boolean') {
          if (result.error === 'listRestricted') restrict(true)
          show(accountError(result.error ?? 'unavailable', en))
          return
        }
        liked = result.liked
        markCloud((old) => new Map(old).set(item.identity ?? item.key, liked))
      } catch {
        if (generation === request.current) show(accountError('network', en))
        return
      } finally {
        if (generation === request.current) {
          checkRow(undefined)
          running.current = false
          wait(false)
        }
      }
    }
    await confirm(
      { ...base, op: 'like', key: item.key, value: !liked },
      liked ? cn('取消云端喜欢', 'Unlike') : cn('添加到云端喜欢', 'Like'),
      nickname +
        ' · ' +
        item.title +
        (source === 'QQ'
          ? cn(
              '。请在官网操作后关闭窗口，轻音将回读确认。',
              ' · Make the change on QQ Music, then close its window to verify.'
            )
          : '')
    )
  }
  function openSection(id: Section, feed = choices(id)[0]) {
    if (feed) return load(feed)
    ++request.current
    running.current = false
    wait(false)
    view.current?.scrollTo(0, 0)
    pause(false)
    setDetail(undefined)
    requireCheck(false)
    changeSection(id)
    move(undefined)
    set(undefined)
    remember(undefined)
    preview(undefined)
    choose(undefined)
    editList(undefined)
    show('')
  }
  function previous() {
    if (plan && !writing) {
      if (!data && route) {
        load(route.feed, 1, route.list)
        return
      }
      anchor.current = { top: previewTop.current }
      preview(undefined)
      show('')
      return
    }
    if (parent) {
      if (!writing) restore(parent)
      return
    }
    back()
  }
  const start = useEffectEvent(() => {
    if (initial.preview && a.sync) {
      move({ feed: 'likes', page: 1 })
      void run({ ...base, op: 'preview' })
    } else openSection(initial.section, initial.feed)
  })
  const goBack = useEffectEvent(previous)
  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      if (alive) start()
    })
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      if (!(event.altKey ? event.key === 'ArrowLeft' : event.key === 'Escape')) return
      if (
        !heading.current?.getClientRects().length ||
        heading.current.closest('[inert]') ||
        document.querySelector('dialog:modal,.popup-menu,.popup-layer:not([inert]) > .backdrop')
      )
        return
      event.preventDefault()
      event.stopPropagation()
      goBack()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      alive = false
      ++request.current
      running.current = false
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
  const play = cn('播放', 'Play')
  const nickname = a.name || cn('已登录', 'Signed in')
  const identity = [
    sourceName(source),
    cn('本次登录', 'This session'),
    a.checked && cn('已验证 ', 'Verified ') + new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')
  ]
    .filter(Boolean)
    .join(' · ')
  const headingText = plan
    ? cn('预览收藏同步', 'Preview sync')
    : route
      ? feedName(route.feed)
      : cn('我的账号', 'My account')
  const hero = section === 0 && route && !detail && !plan && !adding
  const showStatus =
    message ||
    (fallbackNotice
      ? cn('此音源没有对应栏目，已显示可用内容。', 'Category unavailable. Showing a supported category.')
      : '')
  const fail = !!message && !data && !!route && !plan
  const controls = (
    <>
      <div className="account-heading" ref={heading}>
        <ResultBack back={previous} en={en} />
        <div className="account-portrait">
          <UserAvatar className="account-avatar" src={a.avatar} name={nickname} en={en} />
          <SourceBadge source={source} en={en} />
        </div>
        <div className="account-identity">
          <h1 data-tip={nickname}>{nickname}</h1>
          <small data-tip={identity}>
            <i aria-hidden />
            {sourceName(source)} · {cn('本次登录', 'This session')}
            <span>
              {a.checked
                ? ' · ' +
                  cn('已验证 ', 'Verified ') +
                  new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')
                : ''}
            </span>
          </small>
        </div>
        {showStatus && !fail && !short && (
          <div className="account-message" role="status" data-tip={showStatus}>
            <Info size={16} aria-hidden />
            <small>{showStatus}</small>
          </div>
        )}
      </div>
      {sections.length > 1 && (
        <PageTabs
          className="account-tabs"
          label={cn('账号栏目', 'Account sections')}
          en={en}
          disabled={writing}
          current={String(section)}
          items={sections.map((id) => ({
            id: String(id),
            label: (en ? ['For you', 'Library', 'History', 'Profile'] : ['推荐', '收藏', '记录', '我的'])[
              id
            ],
            icon: [Sparkles, Heart, History, UserRound][id]
          }))}
          onChange={(id) => {
            const next = sections.find((s) => String(s) === id)
            if (!writing && next !== undefined && (next !== section || plan || parent)) {
              explain(false)
              openSection(next)
            }
          }}
        />
      )}
      {visible.length > 1 && (
        <RecommendationChoices
          label={cn('账号分类', 'Personal categories')}
          items={visible.map((feed) => [feed, feedName(feed)] as const)}
          value={detail ? (parent?.route.feed ?? visible[0]) : (route?.feed ?? visible[0])}
          en={en}
          disabled={writing}
          onChange={(key) => {
            const next = visible.find((f) => f === key)
            if (next && (next !== route?.feed || adding || plan || (!busy && !data))) {
              explain(false)
              load(next)
            }
          }}
        />
      )}
    </>
  )
  const retry = () =>
    route && void run({ ...base, op: 'feed', feed: route.feed, page: 1, list: route.list }, !!adding)
  return (
    <>
      {!short && controls}
      <div className="scroll account-results" ref={view} aria-busy={busy}>
        {short && controls}
        {section === 3 && !plan && (
          <SessionPanel en={en} account={a}>
            {button(cn('重新验证', 'Verify'), () => void run({ ...base, op: 'check' }), true)}
            {(a.canRenew || a.sessionControls) &&
              button(cn('续期登录', 'Renew session'), () => void run({ ...base, op: 'renew' }))}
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
                      '向网易云请求退出当前会话并清除轻音中的登录信息。',
                      'Ask NetEase to end this session and clear your local sign-in.'
                    )
                  )
                }
              >
                {cn('结束平台会话', 'End platform session')}
              </button>
            )}
          </SessionPanel>
        )}
        {(route || plan) && (
          <div className="account-tools">
            {hero && <PersonalBanner en={en} account={a} feed={route.feed} title={headingText} />}
            <div className="account-toolbar">
              {hero ? (
                <strong>
                  {route.feed === 'recommended'
                    ? cn('推荐歌单', 'Playlists for you')
                    : cn('推荐歌曲', 'Tracks for you')}
                </strong>
              ) : (
                <b>{headingText}</b>
              )}
              {!plan && data && section !== 3 && (
                <small className="account-total">
                  {cn('已加载 ', 'Loaded ')}
                  {data.items.length}
                </small>
              )}
              <div className="account-actions">
                {plan
                  ? button(cn('取消预览', 'Cancel preview'), previous)
                  : route && (
                      <button
                        className="btn"
                        type="button"
                        disabled={busy}
                        aria-label={cn('刷新', 'Refresh')}
                        data-tip={cn('刷新', 'Refresh')}
                        onClick={retry}
                      >
                        {busy ? <BusyIcon /> : <Icon name="refresh" size={17} />}
                      </button>
                    )}
                {section === 1 && a.sync && !adding && (
                  <button
                    className="pill primary account-sync"
                    type="button"
                    disabled={busy}
                    aria-label={
                      plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')
                    }
                    data-tip={plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')}
                    onClick={() => void run({ ...base, op: 'preview' })}
                  >
                    <RefreshCw size={16} aria-hidden />
                    <span>
                      {plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        {short && showStatus && !fail && (
          <div className="account-message" role="status">
            <Info size={16} aria-hidden />
            <small>{showStatus}</small>
          </div>
        )}
        {fail && (
          <AccountMessage en={en} message={message} offline={blocked}>
            <div className="account-recovery">
              {blocked &&
                sections.includes(0) &&
                button(cn('查看推荐', 'View recommendations'), () => openSection(0), true)}
              {button(cn('重新加载', 'Reload'), retry, !blocked)}
            </div>
          </AccountMessage>
        )}
        {busy && !plan && !data && <AccountLoading en={en} />}
        {plan && (
          <SyncPanel
            key={plan.key}
            account={a}
            en={en}
            plan={plan}
            busy={busy}
            submit={(direction, label) => {
              const tracks = direction === 'pull' ? plan.samples : plan.uploads
              const names =
                tracks.slice(0, 3).join(en ? ', ' : '、') +
                (tracks.length > 3
                  ? cn(' 等 ' + tracks.length + ' 首', ' and ' + (tracks.length - 3) + ' more')
                  : '')
              void confirm(
                { ...base, op: 'sync', direction, preview: plan.key },
                label,
                nickname +
                  ' · ' +
                  names +
                  cn('。只新增，不会删除已有歌曲。', ' · Additions only. No deletions.')
              )
            }}
          />
        )}
        {!plan && route && data && (
          <>
            {route.feed === 'playlists' && adding && (
              <div className="account-tools">
                <span className="account-name">
                  {cn('选择自建歌单 · ', 'Choose your playlist · ')}
                  {adding.title}
                </span>
                {button(cn('取消', 'Cancel'), previous)}
                {!data.items.some((item) => item.editable) && (
                  <small>{cn('本页没有可编辑的自建歌单', 'No editable playlists on this page')}</small>
                )}
              </div>
            )}
            {!!data.missing && (
              <small>
                {cn('暂缺详情 ', 'Details unavailable · ')}
                {data.missing}
              </small>
            )}
            {!data.items.length && !data.missing && !data.more && !data.stopped && (
              <AccountMessage
                en={en}
                empty={route.feed === 'playlists' ? 'playlist' : section === 3 ? 'info' : 'song'}
                message={
                  feedName(route.feed) +
                  cn('中还没有内容，可切换其他分类。', ' is empty. Try another category.')
                }
              />
            )}
            {detail && <div className="account-detail">{detail.title}</div>}
            <div key={route.feed + route.list} className="account-items" data-feed={route.feed}>
              {data.items.map((item, index) => {
                const subtitle = [item.subtitle, item.album].filter(Boolean).join(' · ')
                const song = item.kind === 'song',
                  list = item.kind === 'playlist'
                const track = song && item.track !== false
                const open = () => {
                  if (busy || adding) return
                  if (song) void run({ ...base, op: 'play', key: item.key })
                  else if (list) {
                    save(item.key)
                    setDetail(item)
                    editList(item.editable ? item : undefined)
                    load('playlist', 1, item.key)
                  }
                }
                const more = cn('更多操作', 'More actions')
                const read = list ? cn('查看歌曲', 'Tracks') : play
                const unlike = route.feed === 'likes' ? true : cloud.get(item.identity ?? item.key)
                const likeLabel =
                  source === 'QQ'
                    ? unlike
                      ? cn('去官网取消喜欢', 'Unlike on QQ Music')
                      : cn('去官网喜欢', 'Like on QQ Music')
                    : unlike
                      ? cn('取消云端喜欢', 'Unlike')
                      : cn('云端喜欢', 'Like')
                const like = () => void cloudAction(item)
                const canLike = track && a.likes && a.sync && !restricted && !recheck
                const subscription = item.subscription
                  ? cn('取消云端收藏', 'Unsubscribe')
                  : cn('收藏到云端', 'Subscribe')
                const subscribe = () =>
                  void confirm(
                    { ...base, op: 'subscribe', key: item.key, value: !item.subscription },
                    subscription,
                    a.name + ' · ' + item.title
                  )
                const canSubscribe = item.subscription !== undefined && !recheck
                const actionable = !adding && (list || song || canSubscribe)
                const events = menu.bind(item.key)
                return (
                  <div
                    key={item.key}
                    className="account-item"
                    data-kind={item.kind}
                    data-item={item.key}
                    data-picked={item.key === picked || undefined}
                    tabIndex={actionable ? 0 : undefined}
                    role={actionable ? 'group' : undefined}
                    aria-label={actionable ? item.title : undefined}
                    onContextMenu={
                      actionable && !busy
                        ? (e) => {
                            events.onContextMenu(e)
                            select(item.key)
                          }
                        : undefined
                    }
                    onClick={(e) => {
                      if (actionable && isRowContent(e)) {
                        select(item.key)
                        e.currentTarget.focus({ preventScroll: true })
                        if (list) open()
                      }
                    }}
                    onDoubleClick={(e) => {
                      if (song && isRowContent(e)) open()
                    }}
                    onKeyDown={(e) => {
                      if (busy || !actionable || e.nativeEvent.isComposing || e.repeat) return
                      events.onKeyDown(e)
                      if (e.currentTarget !== e.target || e.defaultPrevented) return
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        e.stopPropagation()
                        select(item.key)
                        if (e.key === 'Enter') open()
                      }
                    }}
                  >
                    {song && !adding && (
                      <button
                        type="button"
                        className="btn account-play"
                        aria-label={play}
                        data-tip={play}
                        disabled={busy}
                        onClick={open}
                      >
                        <Icon name="playSolid" size={16} />
                      </button>
                    )}
                    {list && (
                      <span className="account-folder">
                        <Icon name="playlists" size={21} />
                      </span>
                    )}
                    {item.kind === 'info' && route.feed !== 'counts' && (
                      <span className="account-number" aria-hidden="true">
                        {index + 1}
                      </span>
                    )}
                    {song && <AccountCover cover={item.cover} index={index} />}
                    <div className="account-name">
                      <b data-tip={route.feed === 'counts' ? undefined : item.title}>
                        {route.feed === 'counts'
                          ? (countLabels.get(item.title)?.[Number(en)] ?? item.title)
                          : a.source === 'KG' && route.feed === 'membership' && item.title === '普通用户'
                            ? cn('普通用户', 'Free account')
                            : item.title}
                      </b>
                      {subtitle && (
                        <small data-tip={subtitle}>
                          {item.subtitle}
                          {item.album && (
                            <span className="account-inline-album">
                              {item.subtitle ? ' · ' : ''}
                              {item.album}
                            </span>
                          )}
                        </small>
                      )}
                    </div>
                    {song && (
                      <>
                        <span className="account-album" data-tip={item.album}>
                          {item.album}
                        </span>
                        <small className="account-duration">
                          {item.duration ? duration(item.duration) : ''}
                        </small>
                      </>
                    )}
                    {item.kind === 'playlist' &&
                      item.editable &&
                      adding &&
                      button(
                        cn('添加到此歌单', 'Add here'),
                        () =>
                          void confirm(
                            { ...base, op: 'member', list: item.key, key: adding.key, value: true },
                            cn('添加到云端歌单', 'Add to online playlist'),
                            [a.name, adding.title, item.title].join(' · ')
                          ),
                        true
                      )}
                    {list && !adding && button(read, open)}
                    {canSubscribe && !adding && button(subscription, subscribe)}
                    {canLike && !adding && (
                      <button
                        className="pill account-like"
                        type="button"
                        aria-label={likeLabel}
                        data-tip={likeLabel}
                        aria-pressed={unlike}
                        disabled={busy}
                        onClick={like}
                      >
                        {checking === item.key ? (
                          <BusyIcon />
                        ) : unlike ? (
                          <CloudCheck size={16} aria-hidden />
                        ) : (
                          <Cloud size={16} aria-hidden />
                        )}
                        <span>{likeLabel}</span>
                      </button>
                    )}
                    {actionable && (
                      <>
                        <button
                          type="button"
                          className="btn"
                          aria-label={more}
                          data-tip={more}
                          disabled={busy}
                          {...menu.trigger(item.key)}
                        >
                          <Icon name="more" />
                        </button>
                        {!busy &&
                          menu.render(item.key, more, () => (
                            <>
                              {(song || list) && option(read, open)}
                              {canLike && option(likeLabel, like)}
                              {canSubscribe && option(subscription, subscribe)}
                              {track &&
                                a.editPlaylists &&
                                !recheck &&
                                option(cn('添加到歌单', 'Add to playlist'), () => {
                                  save(item.key)
                                  choose(item)
                                  void run({ ...base, op: 'feed', feed: 'playlists', page: 1 }, true)
                                })}
                              {track &&
                                !recheck &&
                                editable &&
                                route.list === editable.key &&
                                option(
                                  cn('移出歌单', 'Remove from playlist'),
                                  () =>
                                    void confirm(
                                      {
                                        ...base,
                                        op: 'member',
                                        list: editable.key,
                                        key: item.key,
                                        value: false
                                      },
                                      cn('从云端歌单移出', 'Remove from online playlist'),
                                      [a.name, item.title, editable.title].join(' · ')
                                    )
                                )}
                              {item.feedback &&
                                !recheck &&
                                option(
                                  cn('不感兴趣', 'Not interested'),
                                  () =>
                                    void confirm(
                                      { ...base, op: 'dislike', key: item.key },
                                      cn('减少此类推荐', 'Recommend less like this'),
                                      [a.name, feeds[item.feedback!][Number(en)], item.title].join(' · ')
                                    )
                                )}
                            </>
                          ))}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
            {data.stopped && (
              <div className="account-footer" role="status">
                {button(cn('重新加载', 'Reload'), retry)}
                {cn('没有取得新条目，请刷新后再试。', 'No new items. Refresh to retry.')}
              </div>
            )}
            {data.more && !recheck && (
              <div className="account-footer" ref={sentinel}>
                {button(paused ? cn('重试加载', 'Retry loading') : cn('加载更多', 'Load more'), () =>
                  load(route.feed, route.page + 1, route.list)
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}
