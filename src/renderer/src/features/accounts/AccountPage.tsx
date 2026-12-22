import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { sourceName } from '../../../../shared/catalogue'
import { duration } from '../../../../shared/model'
import type {
  AccountRequest,
  PersonalFeed,
  SourceAccount,
  PersonalPage,
  SyncPreview
} from '../../../../shared/sourceAccounts'
import { Icon, Segments } from '../../ui/Controls'
import { askUser } from '../../ui/DecisionDialog'
import { BusyIcon } from '../../ui/BusyIcon'
import { MenuButton } from '../../ui/Popups'
import { SourceBadge } from '../tracks/TrackBadges'
import { ResultBack } from '../catalogue/LookupSummary'
import { RecommendationChoices } from '../catalogue/RecommendationChoices'
import { accountError, requestAccount } from './session'
import { feeds, feedName as nameOf, sectionsOf, sectionOf, countLabels, type Section } from './sections'
import fallback from '../../../../../resources/icon/brand/cover.svg'

type Page = { feed: PersonalFeed; page: number; list?: string }
type Props = {
  account: SourceAccount
  en: boolean
  initial: { section: Section; feed?: PersonalFeed }
  changeSection: (section: Section, feed?: PersonalFeed) => void
  back: () => void
  notice: (message: string, failed: boolean) => void
}
export function AccountPage({ account: a, en, initial, changeSection, back, notice }: Props) {
  const cn = (a: string, b: string) => (en ? b : a)
  const [busy, wait] = useState(false),
    [message, show] = useState('')
  const [data, set] = useState<PersonalPage>(),
    [route, move] = useState<Page>(),
    [plan, preview] = useState<SyncPreview>()
  const section = initial.section
  const [parent, remember] = useState<Page>()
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
  async function run(q: AccountRequest) {
    const id = ++request.current
    const focused = document.activeElement
    if (focused instanceof HTMLElement && heading.current?.parentElement?.contains(focused))
      returnTo.current = focused
    wait(true)
    show('')
    if (q.op === 'feed') {
      set(undefined)
      move(q)
      preview(undefined)
      if (q.feed !== 'playlist') {
        changeSection(sectionOf(q.feed), q.feed)
        remember(undefined)
        editList(undefined)
      }
      if (q.feed !== 'playlists') choose(undefined)
      view.current?.scrollTo(0, 0)
    }
    try {
      const result = await requestAccount(q)
      if (request.current !== id) return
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
        show(accountError(result.error, en))
        if (q.op === 'sync') preview(undefined)
        return
      }
      if (q.op === 'check') show(cn('已验证本人身份', 'Identity verified'))
      if (q.op === 'feed') set(result.page)
      if (q.op === 'preview') {
        preview(result.preview)
        view.current?.scrollTo(0, 0)
      }
      if (q.op === 'renew') {
        preview(undefined)
        show(cn('会话已续期，已核对本人身份', 'Session renewed and identity verified'))
      }
      if (q.op === 'sync') {
        preview(undefined)
        show(cn('已确认同步 ', 'Confirmed changes · ') + result.completed)
      }
      if (q.op === 'member') {
        choose(undefined)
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
        if (!q.value) set((old) => old && { ...old, items: old.items.filter((i) => i.key !== q.key) })
      }
    } catch {
      if (request.current === id) show(accountError('network', en))
    } finally {
      if (request.current === id) wait(false)
    }
  }
  const load = (feed: PersonalFeed, page = 1, list?: string) =>
    void run({ ...base, op: 'feed', feed, page, list })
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
  const option = (text: string, click: () => void) => (
    <button type="button" role="menuitem" onClick={click}>
      {text}
    </button>
  )
  function openSection(id: Section, feed = choices(id)[0]) {
    if (feed) return load(feed)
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
    if (plan) {
      preview(undefined)
      return
    }
    if (parent) {
      if (!busy) load(parent.feed, parent.page)
      return
    }
    back()
  }
  const start = useEffectEvent(() => openSection(initial.section, initial.feed))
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
      goBack()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      alive = false
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  const play = cn('播放', 'Play')
  return (
    <>
      <div className="account-heading" ref={heading}>
        <ResultBack back={previous} en={en} />
        <SourceBadge source={source} en={en} />
        <div className="account-identity">
          <h1>{sourceName(source)}</h1>
          <small data-tip={a.name}>{a.name}</small>
        </div>
        {sections.length > 1 && (
          <Segments
            label={cn('账号栏目', 'Account sections')}
            items={sections.map(
              (id) =>
                (en ? ['For you', 'Library', 'History', 'Profile'] : ['推荐', '收藏', '记录', '我的'])[id]
            )}
            value={sections.indexOf(section)}
            disabled={sections.map(() => busy)}
            change={(i) => {
              if (!busy && sections[i] !== section) openSection(sections[i])
            }}
          />
        )}
      </div>
      {visible.length > 1 && (
        <RecommendationChoices
          label={cn('账号分类', 'Personal categories')}
          items={visible.map((feed) => [feed, feedName(feed)] as const)}
          value={parent?.feed ?? route?.feed ?? visible[0]}
          en={en}
          disabled={busy}
          onChange={(key) => {
            const next = visible.find((f) => f === key)
            if (next) load(next)
          }}
        />
      )}
      <div className="account-tools">
        <b>
          {plan
            ? cn('预览收藏同步', 'Preview sync')
            : route
              ? feedName(route.feed) + (route.page > 1 || data?.more ? ' · ' + route.page : '')
              : cn('我的账号', 'My account')}
        </b>
        {busy && <BusyIcon />}
        {!plan && route && (
          <>
            {route.page > 1 &&
              button(cn('上一页', 'Previous'), () => load(route.feed, route.page - 1, route.list))}
            {data?.more && button(cn('下一页', 'Next'), () => load(route.feed, route.page + 1, route.list))}
            {button(cn('刷新', 'Refresh'), () => load(route.feed, route.page, route.list))}
          </>
        )}
        {section === 1 &&
          a.sync &&
          !plan &&
          button(cn('预览收藏同步', 'Preview sync'), () => void run({ ...base, op: 'preview' }))}
        {section === 3 && (
          <>
            {button(cn('重新验证', 'Verify'), () => void run({ ...base, op: 'check' }))}
            {(a.canRenew || a.sessionControls) &&
              button(cn('续期登录', 'Renew session'), () => void run({ ...base, op: 'renew' }))}
            {a.sessionControls && (
              <>
                {button(
                  cn('结束平台会话', 'End platform session'),
                  () =>
                    void confirm(
                      { ...base, op: 'logout' },
                      cn('结束平台会话', 'End platform session'),
                      cn(
                        '向网易云请求退出当前会话并清除轻音中的登录信息。',
                        'Ask NetEase to end this session and clear your local sign-in.'
                      )
                    )
                )}
              </>
            )}
          </>
        )}
      </div>
      {message && (
        <small className="account-message" role="status">
          {message}
        </small>
      )}
      <div className="scroll account-results" ref={view} aria-busy={busy}>
        {plan && (
          <section className="account-preview">
            <b>
              {cn('仅新增，不删除 · 已匹配 ', 'Additions only · matched ')}
              {plan.matched}
            </b>
            <small>
              {a.source === 'QQ'
                ? cn(
                    '每批最多导入 30 首。上传时每次打开一首，请在 QQ 音乐官网点击喜欢并关闭窗口，轻音将回读确认。',
                    'Import up to 30 tracks. To upload, like one song on QQ Music and close its window to verify.'
                  )
                : cn(
                    '每批最多导入 30 首、上传 10 条喜欢记录。仅处理同源歌曲，导入后保留在本地。',
                    'Up to 30 imports or 10 cloud likes per batch. Imported songs stay in the local library.'
                  )}
            </small>
            {plan.missing > 0 && (
              <small>
                {cn('暂缺详情 ', 'Details unavailable · ')}
                {plan.missing}
              </small>
            )}
            {(['pull', 'push'] as const).map((direction) => {
              const label =
                (direction === 'pull'
                  ? cn('导入本地收藏', 'Add to local likes')
                  : a.source === 'QQ'
                    ? cn('前往官网喜欢', 'Like on QQ Music')
                    : cn('添加到云端喜欢', 'Add to cloud likes')) +
                ' · ' +
                plan[direction]
              const names = (direction === 'pull' ? plan.samples : plan.uploads).join('、')
              return (
                <div key={direction}>
                  {plan[direction] ? (
                    button(
                      label,
                      () =>
                        void confirm(
                          { ...base, op: 'sync', direction, preview: plan.key },
                          label,
                          a.name + ' · ' + names
                        )
                    )
                  ) : (
                    <small>{label}</small>
                  )}
                  <p>{names}</p>
                </div>
              )
            })}
          </section>
        )}
        {!plan && route && data && (
          <>
            {route.feed === 'playlists' && adding && (
              <div className="account-tools">
                <span className="account-name">
                  {cn('选择自建歌单 · ', 'Choose your playlist · ')}
                  {adding.title}
                </span>
                {button(cn('取消', 'Cancel'), () => choose(undefined))}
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
            {!data.items.length && <small>{cn('暂无内容', 'No items')}</small>}
            <div key={route.feed + route.page} className="account-items">
              {data.items.map((item, index) => {
                const subtitle = [item.subtitle, item.album].filter(Boolean).join(' · ')
                return (
                  <div key={item.key} className="account-item">
                    <span className="account-number" aria-hidden="true">
                      {index + 1}
                    </span>
                    {item.kind === 'song' && (
                      <img
                        width="42"
                        height="42"
                        alt=""
                        loading="lazy"
                        src={item.cover || fallback}
                        onError={(e) => {
                          if (e.currentTarget.getAttribute('src') !== fallback)
                            e.currentTarget.src = fallback
                        }}
                      />
                    )}
                    <div className="account-name">
                      <b data-tip={route.feed === 'counts' ? undefined : item.title}>
                        {route.feed === 'counts'
                          ? (countLabels.get(item.title)?.[Number(en)] ?? item.title)
                          : a.source === 'KG' && route.feed === 'membership' && item.title === '普通用户'
                            ? cn('普通用户', 'Free account')
                            : item.title}
                      </b>
                      <small data-tip={subtitle}>{subtitle}</small>
                    </div>
                    {!!item.duration && (
                      <small className="account-duration">{duration(item.duration)}</small>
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
                    {item.kind === 'playlist' &&
                      button(cn('查看歌曲', 'Tracks'), () => {
                        remember(route)
                        editList(item.editable ? item : undefined)
                        load('playlist', 1, item.key)
                      })}
                    {item.subscription !== undefined &&
                      button(
                        item.subscription
                          ? cn('取消云端收藏', 'Unsubscribe')
                          : cn('收藏到云端', 'Subscribe'),
                        () =>
                          void confirm(
                            { ...base, op: 'subscribe', key: item.key, value: !item.subscription },
                            item.subscription
                              ? cn('取消云端收藏', 'Unsubscribe')
                              : cn('收藏到云端', 'Subscribe'),
                            a.name + ' · ' + item.title
                          )
                      )}
                    {item.kind === 'song' && (
                      <button
                        type="button"
                        className="btn"
                        aria-label={play}
                        data-tip={play}
                        disabled={busy}
                        onClick={() => void run({ ...base, op: 'play', key: item.key })}
                      >
                        <Icon name="playSolid" size={18} />
                      </button>
                    )}
                    {item.kind === 'song' &&
                      a.likes &&
                      button(
                        a.source === 'QQ'
                          ? route.feed === 'likes'
                            ? cn('去官网取消喜欢', 'Unlike on QQ Music')
                            : cn('去官网喜欢', 'Like on QQ Music')
                          : route.feed === 'likes'
                            ? cn('取消云端喜欢', 'Unlike')
                            : cn('云端喜欢', 'Like'),
                        () =>
                          void confirm(
                            { ...base, op: 'like', key: item.key, value: route.feed !== 'likes' },
                            route.feed === 'likes'
                              ? cn('取消云端喜欢', 'Unlike')
                              : cn('添加到云端喜欢', 'Like'),
                            a.name +
                              ' · ' +
                              item.title +
                              (a.source === 'QQ'
                                ? cn(
                                    '。请在官网操作后关闭窗口，轻音将回读确认。',
                                    ' · Make the change on QQ Music, then close its window to verify.'
                                  )
                                : '')
                          )
                      )}
                    {((item.kind === 'song' && a.editPlaylists) || item.feedback) && (
                      <MenuButton
                        disabled={busy}
                        title={cn('更多操作', 'More actions')}
                        content={
                          <>
                            {item.kind === 'song' &&
                              a.editPlaylists &&
                              option(cn('添加到歌单', 'Add to playlist'), () => {
                                choose(item)
                                load('playlists')
                              })}
                            {item.kind === 'song' &&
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
                        }
                      >
                        <Icon name="more" />
                      </MenuButton>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </>
  )
}
