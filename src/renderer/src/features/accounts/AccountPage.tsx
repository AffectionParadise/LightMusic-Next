import { ListViewport } from '../../ui/ListViewport'
import { sourceName } from '../../../../shared/catalogue'
import { Reveal } from '../../ui/Disclosure'
import { Choice, Layer, MenuButton } from '../../ui/Popups'
import { Comments } from '../comments/Comments'
import {
  CollectionHeader,
  DirectoryInfo,
  LoadedActions,
  RecordingPanel,
  cardLayout
} from './AccountDetails'
import type { PersonalFeed } from '../../../../shared/sourceAccounts'
import { Icon } from '../../ui/Controls'
import './accountDetails.css'
import { PageTabs } from '../../ui/PageTabs'
import { UserAvatar } from '../../ui/UserAvatar'
import { BusyIcon } from '../../ui/BusyIcon'
import { AccountLoading, AccountMessage, SessionPanel, SyncPanel } from './AccountPanels'
import { accountFeedIcons } from './accountFeedIcons'
import { SourceBadge } from '../tracks/TrackBadges'
import {
  ShieldCheck,
  ChevronDown,
  Sparkles,
  Heart,
  History,
  UserRound,
  RefreshCw,
  Info
} from 'lucide-react'
import { ResultBack } from '../catalogue/LookupSummary'
import { RecommendationChoices } from '../catalogue/RecommendationChoices'
import { QQPreferences } from './QQPreferences'
import { CloudPlaylist } from './CloudPlaylist'
import { emptyFeedMessage, feedName as nameOf, sectionsOf } from './sections'
import { useAccountBrowser, type AccountBrowserOptions } from './useAccountBrowser'
import { AccountItems, type AccountItemOptions } from './AccountItems'

const mixLabels: Record<string, string> = {
  '3006': 'VIP picks',
  '3001': 'Made for you',
  '3004': 'Hidden gems',
  '3014': 'Similar listeners',
  '3101': 'Concept picks',
  '3005': 'Trending now'
}
function variantName(item: { id: string; name: string } | undefined, source: string, en: boolean) {
  return item && source === 'KG' && en ? (mixLabels[item.id] ?? item.name) : item?.name
}
type Props = AccountBrowserOptions & AccountItemOptions & { pageSize: number }

export function AccountPage(props: Props) {
  const { account: a, en, showPlays, pageSize } = props
  const browser = useAccountBrowser(props)
  const {
    base,
    cn,
    nickname,
    navigation: { section, visible, parent, detail, recording, previous, openSection },
    header: { sessionOpen, showSession, sessionTrigger, fallbackNotice, explain },
    feed: { route, data, plan, variants, selectedVariant, adding },
    status: { pending, message, busy, writing, paused, blocked, restricted, recheck },
    viewport: { short, bindView, heading, categoryAnchor, sentinel },
    commands: { confirm, run, load, goTo, act, link, playFrom },
    overlays: { discussion, discuss }
  } = browser
  const { songs, selectedSongs, select, picked } = browser.selection
  const { source, revision } = a
  const sections = sectionsOf(a)
  const feedName = (feed: PersonalFeed) => nameOf(a, feed, en)
  const button = (text: string, click: () => void, primary = false, disabled = false) => (
    <button
      type="button"
      className={'pill' + (primary ? ' primary' : '')}
      disabled={busy || disabled}
      onClick={click}
    >
      {text}
    </button>
  )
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
  const nested = !!(detail || recording || plan || adding || parent)
  const shelves = route?.feed === 'home' || (route?.feed === 'recommended' && source !== 'KG')
  const layout = route ? cardLayout(route.feed) : 'rows'
  const videoGrid =
    (layout === 'videos' && songs.some((item) => item.video)) ||
    (source === 'BI' &&
      route?.feed === 'playlist' &&
      songs.length > 0 &&
      songs.length === data?.items.length &&
      songs.every((item) => item.video))
  const showStatus =
    message ||
    (fallbackNotice
      ? cn('此音源没有对应栏目，已显示可用内容。', 'Category unavailable. Showing a supported category.')
      : '')
  const fail = !!message && !data && !!route && !plan
  const sessionLabel = cn('登录状态', 'Sign-in status')
  const top = (
    <div className="account-top">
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
      <div id="account-session-panel">
        <Reveal mode="details" keepTriggerVisible={false}>
          {sessionOpen && (
            <ListViewport en={en} sideDock={!short} className="account-session-scroll scroll">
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
            </ListViewport>
          )}
        </Reveal>
      </div>
    </div>
  )
  const controls = (
    <>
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
            if (!writing && next !== undefined && (next !== section || plan || parent || recording)) {
              categoryAnchor.current = 'account-tabs'
              explain(false)
              openSection(next)
            }
          }}
        />
      )}
      {visible.length > 1 && (
        <RecommendationChoices
          key={section}
          icons={accountFeedIcons(source)}
          label={cn('账号分类', 'Personal categories')}
          items={visible.map((feed) => [feed, feedName(feed)] as const)}
          value={detail ? (parent?.route.feed ?? visible[0]) : (route?.feed ?? visible[0])}
          en={en}
          disabled={writing}
          onChange={(key) => {
            const next = visible.find((f) => f === key)
            if (next && (next !== route?.feed || adding || plan || recording || (!busy && !data))) {
              categoryAnchor.current = 'recommendation-choices'
              explain(false)
              load(next)
            }
          }}
        />
      )}
    </>
  )
  const retry = () =>
    route &&
    void run(
      {
        ...base,
        op: 'feed',
        feed: route.feed,
        page: 1,
        list: route.list,
        ...(route.variant && { variant: route.variant })
      },
      !!adding
    )
  const page = (
    <>
      {top}
      {controls}
      <ListViewport
        en={en}
        className={short ? 'account-results' : 'scroll account-results'}
        ref={short ? undefined : bindView}
        aria-busy={busy}
      >
        {recording?.kind === 'info' && route && (
          <DirectoryInfo
            item={recording}
            feed={route.feed}
            label={headingText}
            en={en}
            back={previous}
            showPlays={showPlays}
          />
        )}
        {recording?.kind === 'song' && (
          <>
            <div className="account-tools">
              <div className="account-toolbar">
                <div className="account-list-title">
                  <ResultBack back={previous} en={en} />
                  <b>{headingText}</b>
                </div>
              </div>
            </div>
            <RecordingPanel
              item={recording}
              en={en}
              busy={busy}
              run={act}
              link={(target, index) => link(recording, target, index)}
              play={() => playFrom(recording)}
            />
          </>
        )}
        {!recording && (
          <>
            {detail && !plan && !adding && (
              <CollectionHeader
                item={detail}
                feed={parent?.route.feed ?? 'playlists'}
                en={en}
                showPlays={showPlays}
                count={data?.items.length}
                more={data?.more || data?.stopped || !!data?.missing}
                songs={songs}
              />
            )}
            {(route || plan) && (
              <div className="account-tools">
                <div className="account-toolbar" key={plan ? 'preview' : route?.feed}>
                  <div className="account-list-title">
                    {nested && <ResultBack back={previous} en={en} />}
                    {hero ? (
                      <strong>
                        {shelves
                          ? cn('推荐歌单', 'Playlists for you')
                          : layout === 'videos'
                            ? cn('视频', 'Videos')
                            : route.feed === 'suggestedRadios'
                              ? source === 'XM' || source === 'ME'
                                ? feedName(route.feed)
                                : cn('电台', 'Stations')
                              : route.feed === 'suggestedPrograms'
                                ? cn('节目', 'Episodes')
                                : cn('推荐歌曲', 'Tracks for you')}
                      </strong>
                    ) : (
                      <b>{headingText}</b>
                    )}
                  </div>
                  {!plan && data && !detail && (
                    <small className="account-total">
                      {cn('已加载 ', 'Loaded ')}
                      {data.items.length}
                      {videoGrid
                        ? cn(' 个视频', ' videos')
                        : songs.length === data.items.length && songs.length > 0
                          ? cn(' 首', ' tracks')
                          : layout === 'people'
                            ? cn(' 人', ' people')
                            : cn(' 项', ' items')}
                    </small>
                  )}
                  <div className="account-actions">
                    {!plan &&
                      !adding &&
                      !detail &&
                      route?.feed === 'playlists' &&
                      source === 'QQ' &&
                      a.createPlaylist && (
                        <CloudPlaylist
                          key={revision}
                          revision={revision}
                          en={en}
                          disabled={busy || writing}
                          refresh={() => void run({ ...base, op: 'feed', feed: 'playlists', page: 1 })}
                        />
                      )}
                    {!plan &&
                      !adding &&
                      !detail &&
                      source === 'QQ' &&
                      route &&
                      ['fm', 'daily', 'radar'].includes(route.feed) && (
                        <QQPreferences
                          key={revision}
                          revision={revision}
                          en={en}
                          disabled={busy || writing}
                        />
                      )}
                    {!plan && route && variants?.length ? (
                      <MenuButton
                        cls="pill account-variant"
                        title={
                          route.feed === 'recommended'
                            ? cn('推荐类型', 'Mix category')
                            : route.feed === 'fm'
                              ? cn('听歌模式', 'Radio mode')
                              : cn('选择日期', 'Choose date')
                        }
                        disabled={busy || writing}
                        content={[
                          {
                            id: '',
                            name:
                              route.feed === 'recommended'
                                ? cn('风格推荐', 'Style mix')
                                : route.feed === 'fm'
                                  ? cn('默认', 'Default')
                                  : cn('全部日期', 'All dates')
                          },
                          ...variants
                        ].map((v) => (
                          <Choice
                            key={v.id}
                            icon={accountFeedIcons(source)[route.feed]}
                            active={(selectedVariant ?? '') === v.id}
                            click={() =>
                              void run({
                                ...base,
                                op: 'feed',
                                feed: route.feed,
                                page: 1,
                                variant: v.id || undefined
                              })
                            }
                          >
                            {variantName(v, source, en)}
                          </Choice>
                        ))}
                      >
                        {variantName(
                          variants.find((v) => v.id === selectedVariant),
                          source,
                          en
                        ) ??
                          (route.feed === 'recommended'
                            ? cn('风格推荐', 'Style mix')
                            : route.feed === 'fm'
                              ? cn('听歌模式', 'Radio mode')
                              : cn('选择日期', 'Choose date'))}
                      </MenuButton>
                    ) : null}
                    {!plan && !adding && !!data && (
                      <LoadedActions
                        songs={selectedSongs.length ? selectedSongs : songs}
                        selected={!!selectedSongs.length}
                        clear={() => select(undefined)}
                        run={act}
                        busy={busy}
                        en={en}
                      />
                    )}
                    {plan ? (
                      <button
                        type="button"
                        className="pill account-cancel-preview"
                        disabled={busy}
                        onClick={previous}
                      >
                        {cn('取消预览', 'Cancel preview')}
                      </button>
                    ) : (
                      route && (
                        <button
                          className="btn account-refresh"
                          type="button"
                          disabled={busy}
                          aria-label={cn('刷新', 'Refresh')}
                          data-tip={cn('刷新', 'Refresh')}
                          onClick={retry}
                        >
                          {busy ? <BusyIcon /> : <Icon name="refresh" size={17} />}
                        </button>
                      )
                    )}
                    {section === 1 && a.sync && !adding && (!detail || plan) && (
                      <button
                        className="pill primary account-sync"
                        type="button"
                        disabled={busy}
                        aria-label={
                          plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')
                        }
                        data-tip={
                          plan ? cn('重新预览', 'Refresh preview') : cn('预览收藏同步', 'Preview sync')
                        }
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
          </>
        )}
        {short && showStatus && !fail && (
          <div className="account-message" role="status">
            <Info size={16} aria-hidden />
            <small>{showStatus}</small>
          </div>
        )}
        {!recording && fail && (
          <AccountMessage en={en} message={message} offline={blocked}>
            <div className="account-recovery">
              {blocked &&
                sections.includes(0) &&
                button(cn('查看推荐', 'View recommendations'), () => openSection(0), true)}
              {button(
                blocked && restricted ? cn('稍后重试', 'Retry later') : cn('重新加载', 'Reload'),
                retry,
                !blocked,
                blocked && restricted
              )}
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
        {!plan && !recording && route && data && (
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
                empty={
                  route.feed === 'playlists' || source === 'XM'
                    ? 'playlist'
                    : section === 3
                      ? 'info'
                      : 'song'
                }
                message={emptyFeedMessage(a, route.feed, en)}
              >
                {button(cn('重新加载', 'Reload'), retry)}
              </AccountMessage>
            )}
            <AccountItems
              {...props}
              browser={browser}
              layout={layout}
              videoGrid={videoGrid}
              button={button}
            />
            {data.stopped && (
              <div className="account-footer" role="status">
                {button(cn('重新加载', 'Reload'), retry)}
                {cn('没有取得新条目，请刷新后再试。', 'No new items. Refresh to retry.')}
              </div>
            )}
            {data.more && !recheck && (
              <div className="account-footer" ref={sentinel} aria-busy={pending === 'append'}>
                <button
                  type="button"
                  className="pill"
                  disabled={!!pending}
                  onClick={() => load(route.feed, route.page + 1, route.list)}
                >
                  {pending === 'append' ? (
                    <>
                      <BusyIcon />
                      {cn('加载中', 'Loading')}
                    </>
                  ) : paused ? (
                    cn('重试加载', 'Retry loading')
                  ) : (
                    cn('加载更多', 'Load more')
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </ListViewport>
    </>
  )
  return (
    <>
      <ListViewport
        en={en}
        sideDock={short}
        className={short ? 'scroll account-viewport' : 'account-stack'}
        ref={short ? bindView : undefined}
      >
        {page}
      </ListViewport>
      <Layer portal>
        {discussion && (
          <Comments
            track={discussion}
            pageSize={pageSize}
            en={en}
            close={() => discuss(undefined)}
            onAuthor={(author, coverOrigin) => {
              discuss(undefined)
              goTo(
                {
                  kind: 'userId',
                  term: author.id,
                  name: author.name,
                  author,
                  source: author.source,
                  coverOrigin
                },
                picked.values().next().value
              )
            }}
          />
        )}
      </Layer>
    </>
  )
}
