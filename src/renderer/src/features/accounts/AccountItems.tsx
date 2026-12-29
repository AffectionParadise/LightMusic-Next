import { accountGridKeys } from './accountGridKeys'
import { entityKey, type Entity } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
import { directoryKind } from '../../../../shared/directoryDownload'
import type { SourceAccount } from '../../../../shared/sourceAccounts'
import { Choice } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import { BusyIcon } from '../../ui/BusyIcon'
import { useItemMenu } from '../../ui/useItemMenu'
import { ResourceMenu } from '../../ui/ResourceTools'
import { VideoPoster } from '../catalogue/VideoPoster'
import { TrackHeading } from '../tracks/TrackRow'
import { mediaTitle } from '../tracks/mediaTitle'
import { DownloadAll } from '../tracks/DownloadAll'
import { AccountVideoCaption } from './AccountVideoCaption'
import {
  PersonalTrack,
  AccountTile,
  DetailArrow,
  TrackBatchItems,
  MediaMark,
  accountCountFeed,
  type cardLayout
} from './AccountDetails'
import { AccountRow } from './AccountRow'
import { AccountFeedback } from './AccountFeedback'
import { countLabels } from './sections'
import { Cloud, CloudCheck, Disc3, MicVocal, BookmarkPlus, BookmarkMinus } from 'lucide-react'
import type { Send } from '../../lib/appContract'
import type { ArtworkMotion } from '../../lib/entityMotion'
import type { AccountBrowser } from './useAccountBrowser'

export type AccountItemOptions = {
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
  toggleResourceFavorite
}: Props) {
  const {
    base,
    cn,
    feed: { route, data, adding },
    status: { busy, recheck, restricted },
    commands: { run, confirm, playFrom, link, act }
  } = browser
  const {
    view,
    checking,
    cloud,
    inspectItem,
    cloudAction,
    openChild,
    openAccountList,
    playDirectory
  } = browser.rows
  const { songs, selectedSongs, picked, select } = browser.selection
  const { source } = a
  const menu = useItemMenu()
  if (!data || !route) return null
  const play = cn('播放', 'Play')
  const see = inspectItem
  // 混合集合的曲号、键盘选区和队列顺序须一致。
  const rows =
    songs.length && songs.length !== data.items.length && layout === 'library'
      ? [...songs, ...data.items.filter((item) => item.kind !== 'song')]
      : data.items
  const listeningTime = songs.some((song) => song.playedAt !== undefined)
  const metrics = listeningTime || (showPlays && songs.some((song) => song.plays !== undefined))
  const directory =
    !videoGrid &&
    ['people', 'library', 'videos'].includes(layout) &&
    data.items.some((item) => item.kind !== 'song')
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
        const song = item.kind === 'song',
          list = item.kind === 'playlist'
        const video = videoGrid && song && item.video
        const rowTitle = song ? mediaTitle(item.title, en, item.video) : item.title
        const tile = (directory || videoGrid) && !song
        const track = song && !item.video && item.track !== false
        const countFeed = route.feed === 'counts' ? accountCountFeed(item.title, a.feeds) : undefined
        const selected = picked.has(item.key)
        const inspectName = item.video ? cn('视频详情', 'Video details') : cn('歌曲详情', 'Track details')
        const detailName = cn('查看详情', 'Open details')
        const open = () => {
          if (busy) return
          if (adding) {
            if (list && item.editable && !recheck)
              void confirm(
                { ...base, op: 'member', list: item.key, key: adding.key, value: true },
                cn('添加到云端歌单', 'Add to online playlist'),
                [a.name, adding.title, item.title].join(' · ')
              )
            return
          }
          // 视频仅作者署名可打开上传者主页。
          if (song && item.video) return playFrom(item)
          if (tile && !item.entity)
            covers.capture(
              view.current?.querySelector<HTMLElement>('[data-entity-key="' + CSS.escape(item.key) + '"]')
            )
          if (item.entity) link(item, 'entity')
          else if (countFeed) {
            openChild(item, countFeed)
          } else if (song) playFrom(item)
          else if (list) openAccountList(item)
          else if (tile) see(item)
        }
        const more = cn('更多操作', 'More actions')
        const read = list ? cn('查看歌曲', 'Tracks') : song ? play : detailName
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
        const profile = !song && item.entity === 'userId'
        const resourceFavorite = item.resourceKey
          ? isResourceFavorite(item.resourceKey)
          : item.profileFavorite
        const canFavoriteResource = (!!item.resourceKey || profile) && !adding
        // 明确操作前保护账号身份标识。行键仅用于能力检查，不能作为目录编号提交。
        const resource = item.resource ?? (profile ? { kind: 'user' as const, id: item.key } : undefined)
        const resourceEntity: Entity | undefined = resource
          ? { ...resource, source, name: item.title, by: item.subtitle || '', image: item.cover }
          : undefined
        const withProfile = (action: (key: string) => void) =>
          void run({ ...base, op: 'link', target: 'entity', key: item.key }, false, action)
        const sendDirectory: Send = (cmd) => {
          if (profile && (cmd.type === 'playDirectory' || cmd.type === 'downloadDirectory'))
            withProfile((key) => send({ ...cmd, key }))
          else send(cmd)
        }
        const playAll = adding
          ? undefined
          : list
            ? () => playDirectory(item)
            : resourceEntity && directoryKind(resourceEntity)
              ? () => sendDirectory({ type: 'playDirectory', key: entityKey(resourceEntity) })
              : undefined
        const actionable =
          !adding &&
          (tile || list || song || canSubscribe || canFavoriteResource || !!item.entity || !!countFeed)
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
          menu.render(item.key, more, () =>
            song && selected && selectedSongs.length > 1 ? (
              <TrackBatchItems
                songs={selectedSongs}
                selected
                run={act}
                en={en}
                clear={() => select(undefined)}
              />
            ) : (
              <>
                {song ? (
                  <>
                    <Choice icon="play" click={open}>
                      {read}
                    </Choice>
                    <Choice icon="playNext" click={() => act('insert', [item])}>
                      {cn('下一首播放', 'Play next')}
                    </Choice>
                    <Choice icon="append" click={() => act('append', [item])}>
                      {cn('加入播放队列', 'Add to queue')}
                    </Choice>
                    {canLike && (
                      <Choice icon={unlike ? CloudCheck : Cloud} click={like}>
                        {likeLabel}
                      </Choice>
                    )}
                    {track && a.editPlaylists && !recheck && (
                      <Choice icon="addToPlaylist" click={() => openChild(item, 'playlists', true)}>
                        {cn('添加到歌单', 'Add to playlist')}
                      </Choice>
                    )}
                    <hr />
                    <Choice icon={item.video ? 'videoInfo' : 'songInfo'} click={() => see(item)}>
                      {inspectName}
                    </Choice>
                    {item.comments && (
                      <Choice icon="comment" click={() => link(item, 'comments')}>
                        {item.video ? cn('视频评论', 'Video comments') : cn('歌曲评论', 'Track comments')}
                      </Choice>
                    )}
                    {item.download && (
                      <Choice
                        icon={item.video ? 'downloadVideo' : 'download'}
                        click={() => act('download', [item])}
                      >
                        {item.video ? cn('下载视频', 'Download video') : cn('下载歌曲', 'Download track')}
                      </Choice>
                    )}
                    {item.albumLink && (
                      <Choice icon={Disc3} click={() => link(item, 'album')}>
                        {cn('查看专辑', 'View album')}
                      </Choice>
                    )}
                    {item.artistLink && (
                      <Choice icon={MicVocal} click={() => link(item, 'artist')}>
                        {cn('查看歌手', 'View artist')}
                      </Choice>
                    )}
                  </>
                ) : (
                  (tile || list || item.entity || countFeed) && (
                    <>
                      {playAll && (
                        <Choice icon="play" click={playAll}>
                          {cn('播放全部歌曲', 'Play all songs')}
                        </Choice>
                      )}
                      {resourceEntity && <ResourceMenu item={resourceEntity} en={en} />}
                      {resourceEntity && <DownloadAll item={resourceEntity} en={en} send={sendDirectory} />}
                      <Choice icon="open" click={open}>
                        {read}
                      </Choice>
                    </>
                  )
                )}
                {canSubscribe && (
                  <Choice icon={item.subscription ? BookmarkMinus : BookmarkPlus} click={subscribe}>
                    {subscription}
                  </Choice>
                )}
                {canFavoriteResource && (
                  <>
                    {resourceEntity && <hr />}
                    <Choice
                      icon={resourceFavorite ? 'selectionUnlike' : 'favorite'}
                      click={() =>
                        profile
                          ? withProfile(toggleResourceFavorite)
                          : toggleResourceFavorite(item.resourceKey!)
                      }
                    >
                      {resourceFavorite ? cn('取消收藏', 'Remove favorite') : cn('收藏资源', 'Favorite')}
                    </Choice>
                  </>
                )}
                <AccountFeedback browser={browser} accountName={a.name} item={item} en={en} track={track} />
              </>
            )
          )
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
                busy={busy || (!!adding && (recheck || !list || !item.editable))}
                showPlays={showPlays}
                open={open}
                play={playAll}
              />
              {moreButton}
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
            openOnClick={!!(list || item.entity || countFeed)}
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
                  inspect={() => see(item)}
                  link={(target, artistIndex) => link(item, target, artistIndex)}
                />
                <div className="video-actions">{moreButton}</div>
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
                inspect={() => see(item)}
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
                {(item.entity || countFeed) && !adding && (
                  <DetailArrow label={detailName} click={open} busy={busy} />
                )}
                {canSubscribe && !adding && !item.entity && !list && button(subscription, subscribe)}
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
