import { ListViewport } from '../../ui/ListViewport'
import { AccountHeader, AccountSession } from './AccountHeader'
import { AccountCategories, AccountVariant } from './AccountCategories'
import { Layer } from '../../ui/Popups'
import { Comments } from '../comments/Comments'
import {
  CollectionHeader,
  AccountVideoDetails,
  DirectoryInfo,
  LoadedActions,
  RecordingPanel,
  cardLayout
} from './AccountDetails'
import { accountBatchLimit, type PersonalFeed, type PersonalItem } from '../../../../shared/sourceAccounts'
import { Icon } from '../../ui/Controls'
import './accountDetails.css'
import { BusyIcon } from '../../ui/BusyIcon'
import { AccountLoading, AccountMessage, SyncPanel } from './AccountPanels'
import { RefreshCw, Info } from 'lucide-react'
import { ResultBack } from '../catalogue/LookupSummary'
import { QQPreferences } from './QQPreferences'
import { CloudPlaylist } from './CloudPlaylist'
import { emptyFeedMessage, feedName as nameOf, sectionsOf } from './sections'
import { useAccountBrowser, type AccountBrowserOptions } from './useAccountBrowser'
import { AccountItems, type AccountItemOptions } from './AccountItems'
import { LocalTrackActions } from '../catalogue/ResourceActions'
import { hasLyrics, LyricsDownload } from '../tracks/TrackShortcuts'

type Props = AccountBrowserOptions & AccountItemOptions

export function AccountPage(props: Props) {
  const { account: a, en, covered, showPlays, commentOptions, lists, send, isResourceFavorite } = props
  const browser = useAccountBrowser(props)
  const {
    base,
    cn,
    nickname,
    navigation: { section, parent, detail, recording, previous, openSection },
    header: { fallbackNotice },
    feed: { route, data, plan, adding },
    status: { pending, message, busy, writing, paused, blocked, restricted, recheck },
    viewport: { short, bindView, sentinel },
    commands: { confirm, run, load, goTo, act, link, playFrom },
    overlays: { discussion, discuss, commentOrigin, videoDetail, closeVideo }
  } = browser
  const { songs, selectedSongs, select, picked, invertSongs } = browser.selection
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
  const headingText = plan
    ? cn('预览收藏同步', 'Preview sync')
    : route
      ? feedName(route.feed)
      : cn('我的账号', 'My account')
  const hero = section === 0 && route && !detail && !plan && !adding
  const nested = !!(detail || recording || plan || adding || parent)
  const { prepare } = browser.rows
  function localActions(items: PersonalItem[], batch = true) {
    if (!items.length || items.length > accountBatchLimit) return null
    // 队列保留重复项，收藏、加入歌单和下载按录音去重。
    const media = [
      ...new Map(items.filter((item) => item.media).map((item) => [item.media!.id, item])).values()
    ]
    if (!media.length) return null
    const ids = media.map((item) => item.media!.id)
    const lyrics = batch ? media.filter((item) => hasLyrics({ source, video: item.video })) : []
    return (
      <>
        <LocalTrackActions
          lists={lists}
          ids={ids}
          en={en}
          liked={ids.every(isResourceFavorite)}
          localLabel
          send={(cmd) => prepare(media, () => send(cmd))}
        />
        <LyricsDownload
          ids={lyrics.map((item) => item.media!.id)}
          en={en}
          send={(cmd) => prepare(lyrics, () => send(cmd))}
        />
      </>
    )
  }
  const shelves = route?.feed === 'home' || (route?.feed === 'recommended' && source !== 'KG')
  const layout = route ? cardLayout(route.feed) : 'rows'
  const videoGrid =
    layout === 'videos' ||
    (source === 'BI' &&
      route?.feed === 'playlist' &&
      songs.length > 0 &&
      songs.length === data?.items.length &&
      songs.every((item) => item.video))
  const showStatus =
    (!videoDetail && message) ||
    (fallbackNotice
      ? cn('此音源没有对应栏目，已显示可用内容。', 'Category unavailable. Showing a supported category.')
      : '')
  const fail = !!message && !data && !!route && !plan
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
      <AccountSession account={a} en={en} browser={browser} button={button} />
      <AccountCategories account={a} en={en} browser={browser} />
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
                    <AccountVariant account={a} en={en} browser={browser} />
                    {!plan && !adding && !!data && (
                      <LoadedActions
                        songs={selectedSongs.length ? selectedSongs : songs}
                        localActions={localActions}
                        invert={invertSongs}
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
              localActions={localActions}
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
      <AccountHeader account={a} en={en} browser={browser} showStatus={fail ? '' : showStatus} />
      <ListViewport
        en={en}
        returnDock="toolbar"
        className={short ? 'scroll account-viewport' : 'account-stack'}
        ref={short ? bindView : undefined}
      >
        {page}
      </ListViewport>
      <Layer portal cssTransition>
        {videoDetail && !covered && (
          <AccountVideoDetails
            key={videoDetail.key}
            item={videoDetail}
            source={source}
            en={en}
            busy={busy}
            message={message}
            close={closeVideo}
            run={act}
            link={(target, index) => link(videoDetail, target, index)}
            play={() => playFrom(videoDetail)}
          />
        )}
      </Layer>
      <Layer portal>
        {discussion && (
          <Comments
            track={discussion}
            commentOptions={commentOptions}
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
                commentOrigin.current ?? videoDetail?.key ?? picked.values().next().value
              )
            }}
          />
        )}
      </Layer>
    </>
  )
}
