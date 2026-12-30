import { accountGridKeys } from './accountGridKeys'
import { entityKey, type Entity } from '../../../../shared/model'
import { supports, sourceName } from '../../../../shared/catalogue'
import { directoryKind } from '../../../../shared/directoryDownload'
import type { PersonalItem, SourceAccount } from '../../../../shared/sourceAccounts'
import { Icon } from '../../ui/Controls'
import { BusyIcon } from '../../ui/BusyIcon'
import { useItemMenu } from '../../ui/useItemMenu'
import { VideoPoster } from '../catalogue/VideoPoster'
import { TrackHeading } from '../tracks/TrackRow'
import { mediaTitle } from '../tracks/mediaTitle'
import { AccountVideoCaption } from './AccountVideoCaption'
import {
  PersonalTrack,
  AccountTile,
  DetailArrow,
  MediaMark,
  accountCountFeed,
  type cardLayout
} from './AccountDetails'
import { AccountRow } from './AccountRow'
import { AccountItemMenu } from './AccountItemMenu'
import { countLabels } from './sections'
import { Cloud, CloudCheck, BookmarkPlus, BookmarkMinus } from 'lucide-react'
import type { Send, Shared } from '../../lib/appContract'
import type { ArtworkMotion } from '../../lib/entityMotion'
import type { AccountBrowser } from './useAccountBrowser'
import { Btn } from '../../ui/Btn'
import {
  accountItemCapabilities,
  accountItemMetrics,
  accountItemRows,
  isAccountDirectory
} from './accountItemModel'

export type AccountItemOptions = {
  jobs: Shared['s']['jobs']
  lists: Shared['s']['lists']
  open: Shared['open']
  queueNext: boolean
  showPlays: boolean
  send: Send
  isResourceFavorite: (key: string) => boolean
  toggleResourceFavorite: (key: string) => void
}

type Props = AccountItemOptions & {
  account: SourceAccount
  covers: ArtworkMotion
  en: boolean
  browser: Pick<AccountBrowser, 'base' | 'cn' | 'rows' | 'feed' | 'status' | 'commands' | 'selection'>
  layout: ReturnType<typeof cardLayout>
  videoGrid: boolean
  button: (text: string, click: () => void) => React.ReactNode
  localActions: (items: PersonalItem[], batch?: boolean) => React.ReactNode
}

export function AccountItems({
  account: a,
  en,
  covers,
  browser,
  layout,
  videoGrid,
  button,
  send,
  showPlays,
  isResourceFavorite,
  toggleResourceFavorite,
  jobs,
  open: openPanel,
  queueNext,
  localActions
}: Props) {
  const {
    base,
    cn,
    feed: { route, data, adding },
    status: { busy, recheck, restricted },
    commands: { run, confirm, playFrom, link, act, goTo }
  } = browser
  const {
    view,
    checking,
    cloud,
    inspectItem,
    cloudAction,
    openChild,
    openAccountList,
    prepare
  } = browser.rows
  const { songs, picked } = browser.selection
  const { source } = a
  const menu = useItemMenu()
  if (!data || !route) return null
  const play = cn('播放', 'Play')
  function openResource(item: PersonalItem) {
    const resource = item.resource
    if (busy || !resource) return false
    if (!supports(source, resource.kind + 'Id')) {
      send({ type: 'sourcePage', id: entityKey({ source, ...resource }) })
      return true
    }
    goTo(
      {
        kind: resource.kind + 'Id',
        term: resource.id,
        name: item.title,
        source
      },
      item.key
    )
    return true
  }
  function isVideoDetail(item: PersonalItem) {
    return (
      item.video ||
      (item.kind === 'info' &&
        !item.resource &&
        !item.entity &&
        layout === 'videos' &&
        route?.feed !== 'followingDynamic')
    )
  }
  // 混合集合的曲号、键盘选区和队列顺序须一致。
  const rows = accountItemRows(data.items, songs, layout)
  const { listeningTime, metrics } = accountItemMetrics(songs, showPlays)
  const directory = isAccountDirectory(layout, videoGrid, data.items)
  return (
    <div
      key={route.feed + route.list}
      className={
        'account-items' +
        (videoGrid ? ' video-grid' : directory ? ' tiles' : songs.length ? ' song-results' : '')
      }
      data-mixed={(directory && !!songs.length) || undefined}
      data-feed={route.feed}
      data-layout={layout}
      onKeyDown={directory || videoGrid ? accountGridKeys : undefined}
    >
      {!!songs.length && !videoGrid && (
        <TrackHeading
          en={en}
          extra
          showPlays={metrics}
          metric={listeningTime ? cn('收听时间', 'Played') : cn('次数', 'Plays')}
        />
      )}
      {rows.map((item, index) => {
        const tile = (directory || videoGrid) && item.kind !== 'song'
        const countFeed = route.feed === 'counts' ? accountCountFeed(item.title, a.feeds) : undefined
        const capabilities = accountItemCapabilities({
          item,
          source,
          tile,
          editPlaylists: a.editPlaylists,
          adding: !!adding,
          recheck: !!recheck,
          restricted: !!restricted,
          accountLikes: !!a.likes,
          accountSync: !!a.sync,
          routeIsLikes: route.feed === 'likes',
          cloudLiked: !!cloud.get(item.identity ?? item.key),
          countFeed: !!countFeed
        })
        const {
          song, list, canQueue, canChooseList,
          canLike,
          unlike,
          canSubscribe,
          profile,
          favoriteKey,
          canFavoriteResource,
          actionable
        } = capabilities
        const video = videoGrid && song && item.video
        const rowTitle = song ? mediaTitle(item.title, en, item.video) : item.title
        const videoDetail = !!isVideoDetail(item)
        const inspect = () => inspectItem(item, videoDetail)
        const openOnClick = !!(list || item.entity || item.resource || countFeed)
        const selected = picked.has(item.key)
        const inspectName = videoDetail
          ? cn('视频详情', 'Video details')
          : cn('歌曲详情', 'Track details')
        const external = item.resource && !supports(source, item.resource.kind + 'Id')
        const detailName = videoDetail
          ? inspectName
          : external
            ? cn('打开来源网页', 'Open source page')
            : cn('查看详情', 'View details')
        const open = () => {
          if (busy) return
          if (adding) {
            if (canChooseList)
              void confirm(
                { ...base, op: 'member', list: item.key, key: adding.key, value: true },
                cn('添加到云端歌单', 'Add to online playlist'),
                [a.name, adding.title, item.title].join(' · ')
              )
            return
          }
          // 视频仅作者署名可打开上传者主页。
          if (song && item.video) return playFrom(item)
          if (!song && item.resource && openResource(item)) return
          if (tile && !item.entity && !videoDetail)
            covers.capture(
              view.current?.querySelector<HTMLElement>('[data-entity-key="' + CSS.escape(item.key) + '"]')
            )
          if (item.entity) link(item, 'entity')
          else if (countFeed) {
            openChild(item, countFeed)
          } else if (song) playFrom(item)
          else if (list) openAccountList(item)
          else if (tile) inspect()
        }
        const more = cn('更多操作', 'More actions')
        const read = list && !item.resource ? cn('查看歌曲', 'Tracks') : song ? play : detailName
        const like = () => void cloudAction(item)
        const subscription = item.subscription
          ? cn('取消云端收藏', 'Unsubscribe')
          : cn('收藏到云端', 'Subscribe')
        const subscribe = () =>
          void confirm(
            { ...base, op: 'subscribe', key: item.key, value: !item.subscription },
            subscription,
            a.name + ' · ' + item.title
          )
        const likeLabel =
          source === 'QQ'
            ? unlike
              ? cn('去官网取消喜欢', 'Unlike on QQ Music')
              : cn('去官网喜欢', 'Like on QQ Music')
            : unlike
              ? cn('取消云端喜欢', 'Unlike')
              : cn('云端喜欢', 'Like')
        const resourceFavorite = favoriteKey ? isResourceFavorite(favoriteKey) : !!item.profileFavorite
        // 明确操作前保护账号身份标识。行键仅用于能力检查，不能作为目录编号提交。
        const resource = item.resource ?? (profile ? { kind: 'user' as const, id: item.key } : undefined)
        const resourceEntity: Entity | undefined = resource
          ? { ...resource, source, name: item.title, by: item.subtitle || '', image: item.cover }
          : undefined
        const withProfile = (action: (key: string) => void) =>
          void run({ ...base, op: 'link', target: 'entity', key: item.key }, false, { profile: action })
        const favoriteLabel = resourceFavorite
          ? cn('取消收藏', 'Remove favorite')
          : song
            ? cn('收藏', 'Favorite')
            : cn('收藏资源', 'Favorite')
        const toggleFavorite = () => {
          if (busy) return
          if (song && item.videoKey) act('favoriteVideo', [item])
          else if (song && item.media) prepare([item], () => send({ type: 'like', ids: [item.media!.id] }))
          else if (profile) withProfile(toggleResourceFavorite)
          else if (favoriteKey) toggleResourceFavorite(favoriteKey)
        }
        const favoriteButton = canFavoriteResource && (
          <Btn
            cls={song && !item.video ? (resourceFavorite ? 'favorite on' : 'favorite') : 'save-resource'}
            title={favoriteLabel}
            pressed={resourceFavorite}
            disabled={busy}
            click={toggleFavorite}
          >
            <Icon name={resourceFavorite ? 'favorited' : 'favorite'} />
          </Btn>
        )
        const sendDirectory: Send = (cmd) => {
          if (profile && (cmd.type === 'playDirectory' || cmd.type === 'downloadDirectory'))
            withProfile((key) => send({ ...cmd, key }))
          else send(cmd)
        }
        const playAll = adding
          ? undefined
          : list && !resourceEntity
            ? () => send({ type: 'playDirectory', key: 'account:' + item.key })
            : resourceEntity && directoryKind(resourceEntity)
              ? () => sendDirectory({ type: 'playDirectory', key: entityKey(resourceEntity) })
              : undefined
        const events = menu.bind(item.key)
        const moreButton = actionable && (
          <button
            type="button"
            className={tile || video ? 'btn resource-more' : song ? 'search-row-more resource-more' : 'btn'}
            aria-label={more}
            data-tip={more}
            disabled={busy}
            {...menu.trigger(item.key)}
          >
            <Icon name={tile || video ? 'entityActions' : 'more'} size={17} />
          </button>
        )
        const actions =
          !busy &&
          actionable &&
          menu.render(item.key, rowTitle, () => (
            <AccountItemMenu
              item={item} account={a} en={en} browser={browser} capabilities={capabilities}
              jobs={jobs} send={send} sendDirectory={sendDirectory} openPanel={openPanel} localActions={localActions}
              resourceEntity={resourceEntity} resourceFavorite={resourceFavorite} external={!!external}
              hasDirectoryActions={tile || openOnClick}
              labels={{ read, likeLabel, favoriteLabel, subscription, inspectName }}
              actions={{ open, inspect, like, toggleFavorite, subscribe, playAll }}
            />
          ))
        if (tile)
          return (
            <div
              key={item.key}
              className="account-item tile"
              data-kind={item.kind}
              data-item={item.key}
              {...(actionable && !busy ? events : {})}
            >
              <AccountTile
                portrait={layout === 'people' || item.entity === 'artistId'}
                item={item}
                en={en}
                source={sourceName(source)}
                choosing={!!adding}
                busy={busy || (!!adding && !canChooseList)}
                showPlays={showPlays}
                open={open}
                play={playAll}
              />
              {moreButton}
              {favoriteButton}
              {canSubscribe && !adding && (
                <button
                  type="button"
                  className="btn account-subscribe"
                  aria-label={subscription}
                  data-tip={subscription}
                  aria-pressed={item.subscription}
                  disabled={busy}
                  onClick={subscribe}
                >
                  {item.subscription ? (
                    <BookmarkMinus size={16} aria-hidden />
                  ) : (
                    <BookmarkPlus size={16} aria-hidden />
                  )}
                </button>
              )}
              {actions}
            </div>
          )
        return (
          <AccountRow
            key={item.key}
            browser={browser}
            rows={rows}
            index={index}
            rowTitle={rowTitle}
            en={en}
            video={video}
            metrics={metrics}
            directory={directory}
            actionable={actionable}
            events={events}
            open={open}
            openOnClick={openOnClick}
          >
            {video ? (
              <>
                <VideoPoster
                  title={rowTitle}
                  en={en}
                  disabled={busy}
                  cover={item.cover}
                  seconds={item.duration}
                  plays={showPlays ? item.plays : undefined}
                  open={open}
                />
                <AccountVideoCaption
                  item={item}
                  title={rowTitle}
                  fallback={sourceName(source)}
                  en={en}
                  busy={busy}
                  inspect={inspect}
                  link={(target, artistIndex) => link(item, target, artistIndex)}
                />
                <div className="video-actions">
                  {moreButton}
                  {item.media && canQueue && (
                    <Btn
                      title={queueNext ? cn('下一首播放', 'Play next') : cn('追加到队尾', 'Append')}
                      disabled={busy}
                      click={() => act(queueNext ? 'insert' : 'append', [item])}
                    >
                      <Icon name={queueNext ? 'playNext' : 'append'} />
                    </Btn>
                  )}
                  {favoriteButton}
                </div>
              </>
            ) : song ? (
              <PersonalTrack
                item={item}
                showPlays={showPlays && !listeningTime}
                index={index}
                source={source}
                selected={selected}
                en={en}
                busy={busy}
                play={open}
                inspect={inspect}
                link={(target, artistIndex) => link(item, target, artistIndex)}
              >
                {canLike && !adding && (
                  <button
                    className="account-like"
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
                  </button>
                )}

                {favoriteButton}
                {moreButton}
              </PersonalTrack>
            ) : (
              <>
                {route.feed !== 'counts' && <MediaMark item={item} feed={route.feed} />}
                <div className="account-name">
                  <b data-tip={route.feed === 'counts' ? undefined : item.title}>
                    {route.feed === 'counts'
                      ? (countLabels.get(item.title)?.[Number(en)] ?? item.title)
                      : ['KG', 'QQ'].includes(a.source) &&
                          route.feed === 'membership' &&
                          item.title === '普通用户'
                        ? cn('普通用户', 'Free account')
                        : item.title}
                  </b>

                  {item.subtitle && <small data-tip={item.subtitle}>{item.subtitle}</small>}
                </div>
                {list && !adding && button(read, open)}
                {(item.entity || item.resource || countFeed) && !adding && (
                  <DetailArrow label={detailName} click={open} busy={busy} />
                )}
                {canSubscribe && !adding && !item.entity && !list && button(subscription, subscribe)}
                {favoriteButton}
                {moreButton}
              </>
            )}
            {actions}
          </AccountRow>
        )
      })}
    </div>
  )
}
