import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sourceName } from '../../../../shared/catalogue'
import type {
  AccountRequest,
  AccountResult,
  AccountSource,
  PersonalFeed,
  SourceAccount,
  PersonalPage,
  SyncPreview
} from '../../../../shared/sourceAccounts'
import { askUser } from '../../ui/DecisionDialog'
import { BusyIcon } from '../../ui/BusyIcon'
import { useDialogFocus } from '../../ui/Popups'
import { Icon, Segments } from '../../ui/Controls'
import './sourceAccounts.css'

const feeds: Record<PersonalFeed, [string, string]> = {
  dailyHistory: ['历史日推', 'Past daily mixes'],
  purchasedAlbums: ['已购专辑', 'Purchased albums'],
  daily: ['每日推荐', 'Daily mix'],
  home: ['首页推荐', 'Home picks'],
  radar: ['雷达推荐', 'Radar'],
  fm: ['私人 FM', 'Personal radio'],
  likes: ['喜欢的歌曲', 'Liked songs'],
  playlists: ['我的歌单', 'My playlists'],
  playlist: ['歌单曲目', 'Playlist tracks'],
  recommended: ['推荐歌单', 'Suggested playlists'],
  albums: ['收藏专辑', 'Albums'],
  artists: ['关注歌手', 'Artists'],
  likedVideos: ['赞过的视频', 'Liked videos'],
  videos: ['收藏视频', 'Videos'],
  radios: ['订阅电台', 'Radio'],
  cloud: ['我的云盘', 'Cloud files'],
  recent: ['最近播放', 'Recently played'],
  recentVideos: ['最近视频', 'Recent videos'],
  recentAlbums: ['最近专辑', 'Recent albums'],
  recentPlaylists: ['最近歌单', 'Recent playlists'],
  recentRadios: ['最近电台', 'Recent stations'],
  recentVoices: ['最近声音', 'Recent episodes'],
  week: ['近七天排行', 'Last 7 days'],
  allTime: ['所有时间排行', 'All-time ranking'],
  myRadio: ['我的电台', 'My stations'],
  programs: ['我的节目', 'My episodes'],
  following: ['我的关注', 'Following'],
  followers: ['我的粉丝', 'Followers'],
  counts: ['收藏统计', 'Collection counts'],
  level: ['账号等级', 'Account level'],
  membership: ['黑胶等级', 'VIP level'],
  myComments: ['我的评论', 'My comments'],
  purchases: ['已购歌曲', 'Purchases'],
  collection: ['云端收藏', 'Collections']
}
function sectionOf(feed: PersonalFeed) {
  if (['daily', 'dailyHistory', 'recommended', 'fm', 'radar', 'home'].includes(feed)) return 0
  if (
    [
      'likes',
      'collection',
      'playlists',
      'playlist',
      'albums',
      'artists',
      'videos',
      'likedVideos',
      'radios',
      'purchases',
      'purchasedAlbums',
      'cloud'
    ].includes(feed)
  )
    return 1
  if (feed.startsWith('recent') || feed === 'week' || feed === 'allTime') return 2
  return 3
}
const countLabels = new Map<string, [string, string]>([
  ['created', ['自建歌单', 'Created playlists']],
  ['subscribed', ['收藏歌单', 'Saved playlists']],
  ['programs', feeds.programs],
  ['myRadio', feeds.myRadio],
  ['albums', feeds.albums],
  ['artists', feeds.artists],
  ['videos', ['收藏 MV', 'Saved MVs']],
  ['radios', feeds.radios]
])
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
export function SourceAccounts({ en, only }: { en: boolean; only?: AccountSource }) {
  const [accounts, set] = useState<SourceAccount[]>()
  const [failed, fail] = useState(false)
  const cn = (a: string, b: string) => (en ? b : a)
  useEffect(() => {
    let current = true
    window.light
      .sourceAccount({ op: 'status' })
      .then((r) => {
        if (current) set(r.accounts)
      })
      .catch(() => {
        if (current) fail(true)
      })
    return () => {
      current = false
    }
  }, [])
  if (failed) return <p role="alert">{cn('账号服务暂不可用', 'Account service unavailable')}</p>
  if (!accounts) return <BusyIcon />
  return (
    <div className="source-accounts">
      <small>
        {cn(
          '在平台官方窗口登录，仅本次运行有效。关闭轻音或退出账号后会清除登录信息。',
          'Sign in on the official site. Sessions are cleared on sign-out or app exit.'
        )}
      </small>
      {accounts
        .filter((a) => !only || a.source === only)
        .map((a) => (
          <AccountRow
            key={a.source}
            account={a}
            en={en}
            update={(fresh) =>
              set((old) => old?.map((item) => (item.source === fresh.source ? fresh : item)))
            }
          />
        ))}
    </div>
  )
}
type Page = { feed: PersonalFeed; page: number; list?: string }
function AccountRow({
  account: a,
  en,
  update
}: {
  account: SourceAccount
  en: boolean
  update: (a: SourceAccount) => void
}) {
  const cn = (a: string, b: string) => (en ? b : a)
  const [busy, wait] = useState(false),
    [message, show] = useState(''),
    [open, expand] = useState(false)
  const [data, set] = useState<PersonalPage>(),
    [route, move] = useState<Page>(),
    [plan, preview] = useState<SyncPreview>()
  const [qr, image] = useState<string>()
  const [section, changeSection] = useState(0)
  const sections = [0, 1, 2, 3].filter((id) => a.feeds.some((feed) => sectionOf(feed) === id))
  const grouped = a.feeds.length > 10 && sections.length > 1
  const feedName = (feed: PersonalFeed) => {
    if (a.source === 'KG' && feed === 'membership') return cn('会员状态', 'Membership')
    if (a.source === 'KG' && feed === 'recommended') return cn('风格推荐', 'Style mix')
    if (a.source === 'QQ' && feed === 'fm') return cn('猜你喜欢', 'For you radio')
    if (a.source === 'QQ' && feed === 'collection') return cn('收藏歌单', 'Saved playlists')
    if (a.source === 'QQ' && feed === 'home') return cn('首页推荐歌单', 'Home playlists')
    return feeds[feed][Number(en)]
  }
  const visible = grouped ? a.feeds.filter((feed) => sectionOf(feed) === section) : a.feeds
  const [adding, choose] = useState<{ key: string; title: string }>()
  const [editable, editList] = useState<{ key: string; title: string }>()
  const request = useRef(0)
  const heading = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const active = a.phase === 'active',
    pending = a.phase === 'pending'
  const { source, revision } = a,
    base = { source, revision }
  const status = {
    guest: cn('未登录', 'Signed out'),
    active: a.name,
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
      const result = await window.light.sourceAccount(q)
      if (request.current !== id) return
      const fresh = result.accounts.find((item) => item.source === source)
      if (!fresh) return
      update(fresh)
      if (result.qr || fresh.phase !== 'pending') image(result.qr)
      if (fresh.revision !== revision) {
        set(undefined)
        move(undefined)
        preview(undefined)
        choose(undefined)
        editList(undefined)
        changeSection(0)
        expand(fresh.phase === 'active')
      }
      if (result.error) {
        show(
          q.op === 'logout' && result.error === 'uncertain' && fresh.phase === 'guest'
            ? cn(
                '本地已退出，未能确认平台会话已结束。请在网易云设备管理中核对。',
                'Signed out locally. Check NetEase device management to confirm the remote sign-out.'
              )
            : result.scanned
              ? cn('已扫码，请在手机确认', 'Scanned. Confirm on your phone.')
              : accountError(result.error, en)
        )
        if (q.op === 'sync') preview(undefined)
        return
      }
      show('')
      if (q.op === 'logout')
        show(cn('平台会话已结束，本地已退出', 'Platform session ended. Signed out locally.'))
      if (q.op === 'renew') {
        preview(undefined)
        show(cn('会话已续期，已核对本人身份', 'Session renewed and identity verified'))
      }
      if (q.op === 'feed') {
        set(result.page)
        if (grouped) changeSection(sectionOf(q.feed))
        if (q.feed !== 'playlists') choose(undefined)
        if (q.feed !== 'playlist') editList(undefined)
        move(q)
        preview(undefined)
      }
      if (q.op === 'preview') {
        preview(result.preview)
        set(undefined)
        move(undefined)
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
  const check = useRef(() => {})
  check.current = () => {
    if (!busy) void run({ ...base, op: 'check' })
  }
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(() => check.current(), 4500)
    return () => clearInterval(timer)
  }, [pending])
  const load = (feed: PersonalFeed, page = 1, list?: string) =>
    void run({ ...base, op: 'feed', feed, page, list })
  const button = (text: string, click: () => void, primary = false, selected?: boolean) => (
    <button
      type="button"
      className={'pill' + (primary ? ' primary' : '')}
      disabled={busy}
      aria-pressed={selected}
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
  return (
    <div className="source-account" data-account={source}>
      <div className="account-line" ref={heading}>
        <strong>{sourceName(source)}</strong>
        <span className="account-name">
          {status[a.phase]}{' '}
          {active && a.checked && (
            <small>
              {cn('已验证', 'Verified')} {new Date(a.checked).toLocaleTimeString(en ? 'en' : 'zh-CN')}
            </small>
          )}
        </span>
        {busy && <BusyIcon />}
        {a.phase === 'public' &&
          button(cn('仅在官网使用', 'Website only'), () => void run({ ...base, op: 'website' }))}
        {active &&
          button(open ? cn('收起', 'Collapse') : cn('管理', 'Manage'), () => expand(!open), false, open)}
        {pending && button(cn('检查登录', 'Check sign-in'), () => check.current())}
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
      {message && <small role="status">{message}</small>}
      {active && open && (
        <>
          {grouped && (
            <Segments
              label={cn('账号栏目', 'Account sections')}
              items={sections.map(
                (id) =>
                  (en ? ['For you', 'Library', 'History', 'Profile'] : ['推荐', '收藏', '记录', '我的'])[id]
              )}
              value={sections.indexOf(section)}
              disabled={sections.map(() => busy)}
              change={(index) => {
                const next = sections[index]
                if (busy || next === section) return
                changeSection(next)
                choose(undefined)
                editList(undefined)
                move(undefined)
                set(undefined)
                preview(undefined)
                show('')
              }}
            />
          )}
          <div className="account-line">
            {visible.map((feed) => (
              <span key={feed}>
                {button(
                  feedName(feed),
                  () => {
                    choose(undefined)
                    load(feed)
                  },
                  feed === route?.feed,
                  feed === route?.feed
                )}
              </span>
            ))}
            {a.sync &&
              button(cn('预览收藏同步', 'Preview sync'), () => void run({ ...base, op: 'preview' }))}
            {button(cn('重新验证', 'Verify'), () => check.current())}
            {(a.canRenew || a.sessionControls) &&
              (!grouped || section === 3) &&
              button(cn('续期登录', 'Renew session'), () => void run({ ...base, op: 'renew' }))}
            {a.sessionControls && section === 3 && (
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
          </div>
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
          {route && data && (
            <>
              <div className="account-line">
                <b>
                  {feedName(route.feed)} · {route.page}
                </b>
                {route.page > 1 &&
                  button(cn('上一页', 'Previous'), () => load(route.feed, route.page - 1, route.list))}
                {button(cn('刷新', 'Refresh'), () => load(route.feed, route.page, route.list))}
                {data.more &&
                  button(cn('下一页', 'Next'), () => load(route.feed, route.page + 1, route.list))}
              </div>
              {route.feed === 'playlists' && adding && (
                <div className="account-line">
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
                {data.items.map((item) => (
                  <div key={item.key} className="account-line">
                    <div className="account-name">
                      <b>
                        {route.feed === 'counts'
                          ? (countLabels.get(item.title)?.[Number(en)] ?? item.title)
                          : a.source === 'KG' && route.feed === 'membership' && item.title === '普通用户'
                            ? cn('普通用户', 'Free account')
                            : item.title}
                      </b>
                      <small>{item.subtitle}</small>
                    </div>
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
                    {item.kind === 'song' &&
                      button(cn('播放', 'Play'), () => void run({ ...base, op: 'play', key: item.key }))}
                    {item.kind === 'song' &&
                      a.editPlaylists &&
                      button(cn('添加到歌单', 'Add to playlist'), () => {
                        choose(item)
                        load('playlists')
                      })}
                    {item.kind === 'song' &&
                      editable &&
                      route.list === editable.key &&
                      button(
                        cn('移出歌单', 'Remove from playlist'),
                        () =>
                          void confirm(
                            { ...base, op: 'member', list: editable.key, key: item.key, value: false },
                            cn('从云端歌单移出', 'Remove from online playlist'),
                            [a.name, item.title, editable.title].join(' · ')
                          )
                      )}
                    {item.feedback &&
                      button(
                        cn('不感兴趣', 'Not interested'),
                        () =>
                          void confirm(
                            { ...base, op: 'dislike', key: item.key },
                            cn('减少此类推荐', 'Recommend less like this'),
                            [a.name, feeds[item.feedback!][Number(en)], item.title].join(' · ')
                          )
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
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

export function AccountEntry({ en, source }: { en: boolean; source?: string }) {
  const [open, set] = useState(false)
  const only =
    source && ['NC', 'QQ', 'KG', 'KW', 'MG', 'QS'].includes(source) ? (source as AccountSource) : undefined
  if (source && !only) return null
  return (
    <>
      <button className="pill" type="button" onClick={() => set(true)}>
        {en ? 'Music accounts' : '音源账号'}
      </button>
      {open && createPortal(<AccountDialog en={en} only={only} close={() => set(false)} />, document.body)}
    </>
  )
}
function AccountDialog({ en, only, close }: { en: boolean; only?: AccountSource; close: () => void }) {
  const dialog = useDialogFocus<HTMLElement>('source-account')
  return (
    <div
      className="backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <section
        ref={dialog}
        className="dialog account-dialog"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={en ? 'Music accounts' : '音源账号'}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            close()
          }
        }}
      >
        <div className="row">
          <h2 className="grow">{en ? 'Music accounts' : '音源账号'}</h2>
          <button type="button" className="pill" onClick={close} aria-label={en ? 'Close' : '关闭'}>
            <Icon name="close" />
          </button>
        </div>
        <div className="body">
          <SourceAccounts en={en} only={only} />
        </div>
      </section>
    </div>
  )
}
