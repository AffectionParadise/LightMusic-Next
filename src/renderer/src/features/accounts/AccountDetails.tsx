import { Fragment, useState, type ReactNode } from 'react'
import {
  Disc3,
  AudioLines,
  ChevronRight,
  CircleUserRound,
  Crown,
  FolderClosed,
  ListMusic,
  MessageCircle,
  MicVocal,
  Radio,
  Video
} from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { PlayCount } from '../tracks/PlayCount'
import { Choice, MenuButton } from '../../ui/Popups'
import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import { TrackNumber, TrackTitle } from '../tracks/TrackRow'
import { ArtistCredits } from '../tracks/TrackLinks'
import { mediaTitle } from '../tracks/mediaTitle'
import { SourceBadge } from '../tracks/TrackBadges'
import { UserAvatar } from '../../ui/UserAvatar'
import { detailDescription } from '../catalogue/detailDescription'
import { TileButton } from '../catalogue/TileButton'
import { localizedCount } from '../../../../shared/playCount'
import { duration } from '../../../../shared/model'
import type {
  PersonalItem,
  PersonalFeed,
  PersonalAction,
  PersonalLink
} from '../../../../shared/sourceAccounts'
import { AccountCover } from './AccountPanels'

function cardSummary(item: PersonalItem, en: boolean) {
  const metric = (value: number | undefined, zh: string, english: string) =>
    value != null && localizedCount(value, en) + ' ' + (en ? english : zh)
  return [
    metric(item.followers, '粉丝', 'followers'),
    metric(item.trackCount, '首', 'tracks'),
    metric(item.episodes, '期', 'episodes'),
    metric(item.albums, '张专辑', 'albums'),
    metric(item.playlists, '个歌单', 'playlists'),
    item.subtitle,
    metric(item.following, '关注', 'following'),
    metric(item.saves, '收藏', 'saves'),
    item.published && new Date(item.published).toLocaleDateString(en ? 'en' : 'zh-CN')
  ]
    .filter(Boolean)
    .join(' · ')
}

export function AccountTile({
  item,
  portrait,
  choosing,
  source,
  en,
  busy,
  showPlays,
  open,
  play
}: {
  item: PersonalItem
  portrait: boolean
  choosing: boolean
  source: string
  en: boolean
  busy: boolean
  showPlays: boolean
  open: () => void
  play?: () => void
}) {
  const summary = cardSummary(item, en)
  const date = item.playedAt && new Date(item.playedAt).toLocaleDateString(en ? 'en' : 'zh-CN')
  const subtitle = [date, summary || item.description || source].filter(Boolean).join(' · ')
  const action = choosing
    ? item.editable
      ? en
        ? 'Add here'
        : '添加到此歌单'
      : en
        ? 'Read only'
        : '不可编辑'
    : undefined
  return (
    <TileButton
      imageKey={item.key}
      artwork={
        portrait && item.title ? (
          <UserAvatar className="directory-avatar" name={item.title} src={item.cover} en={en} />
        ) : undefined
      }
      en={en}
      disabled={busy}
      cover={item.cover}
      plays={showPlays ? item.plays : undefined}
      title={item.title}
      subtitle={subtitle}
      hint={[item.title, subtitle, summary && item.description, action].filter(Boolean).join(' · ')}
      after={action && <span className="account-destination">{action}</span>}
      play={play}
      open={open}
    />
  )
}

export function PersonalTrack({
  item,
  showPlays,
  index,
  leader,
  source,
  selected,
  en,
  busy,
  play,
  inspect,
  link,
  children
}: {
  item: PersonalItem
  index: number
  leader?: 1 | 2 | 3
  source: string
  selected: boolean
  showPlays: boolean
  en: boolean
  busy: boolean
  play: () => void
  inspect: () => void
  link: (target: PersonalLink, artistIndex?: number) => void
  children: ReactNode
}) {
  const details = item.video ? (en ? 'Video details' : '视频详情') : en ? 'Track details' : '歌曲详情'
  const title = mediaTitle(item.title, en, item.video)
  const credit = (
    label: string | undefined,
    target: 'artist' | 'album',
    enabled: boolean,
    artistIndex?: number
  ) =>
    enabled && label ? (
      <button
        className="credit"
        type="button"
        data-tip={label}
        disabled={busy}
        onMouseDown={selectLinkText}
        onClick={(e) => {
          if (!selectedTextIn(e)) link(target, artistIndex)
        }}
      >
        {label}
      </button>
    ) : (
      <span className="credit-label" data-tip={label}>
        {label || '—'}
      </span>
    )
  return (
    <>
      <TrackNumber
        index={index}
        leader={leader}
        selected={selected}
        label={(en ? 'Play ' : '播放 ') + title}
        tip={en ? 'Play' : '播放'}
        disabled={busy}
        play={play}
      />
      <TrackTitle
        art={
          <button
            type="button"
            className="track-art account-show-record"
            disabled={busy}
            onClick={inspect}
            data-tip={details}
            aria-label={details}
          >
            <AccountCover cover={item.cover} index={index} />
          </button>
        }
        badges={
          <div className="track-badges">
            <SourceBadge source={source} en={en} />
          </div>
        }
      >
        <strong data-tip={title}>{title}</strong>
      </TrackTitle>
      <span className="track-credits artists">
        {item.artists?.length ? (
          <ArtistCredits
            artists={item.artists}
            title={title}
            en={en}
            disabled={busy}
            render={({ name, linked }, artistIndex, menu) =>
              menu ? (
                <Choice
                  icon={MicVocal}
                  disabled={!linked || busy}
                  click={() => link('artist', artistIndex)}
                >
                  {name}
                </Choice>
              ) : credit(name, 'artist', linked, artistIndex)
            }
          />
        ) : (
          credit(item.subtitle, 'artist', !!item.artistLink && item.subtitle === item.artistLink)
        )}
      </span>
      <span className="track-credits account-album">{credit(item.album, 'album', !!item.albumLink)}</span>
      <div className="track-actions">{children}</div>
      <div className="track-numbers">
        {showPlays && <PlayCount value={item.plays} en={en} />}
        {item.playedAt && (
          <time
            className="account-listen-time"
            dateTime={new Date(item.playedAt).toISOString()}
            data-tip={new Date(item.playedAt).toLocaleString(en ? 'en' : 'zh-CN')}
          >
            {new Date(item.playedAt).toLocaleTimeString(en ? 'en' : 'zh-CN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false
            })}
          </time>
        )}
        <small className="account-duration">{item.duration ? duration(item.duration) : '—'}</small>
      </div>
    </>
  )
}

export function cardLayout(feed: PersonalFeed) {
  if (['artists', 'suggestedCreators', 'followers', 'following', 'friends', 'dislikedArtists'].includes(feed)) return 'people'
  if (
    [
      'playlists',
      'collection',
      'recommended',
      'home',
      'recentPlaylists',
      'albums',
      'wishAlbums',
      'listeningAlbums',
      'purchasedAlbums',
      'recentAlbums',
      'suggestedRadios',
      'programs',
      'recentVoices',
      'topics',
      'myRadio',
      'recentRadios',
      'radios'
    ].includes(feed)
  )
    return 'library'
  if (['videos', 'likedVideos', 'recentVideos', 'newVideos', 'suggestedVideos', 'watchLater'].includes(feed))
    return 'videos'
  if (['level', 'membership'].includes(feed)) return 'status'
  return 'rows'
}
export function MediaMark({ item, feed }: { item: PersonalItem; feed: PersonalFeed }) {
  const [failed, fail] = useState(false)
  const layout = cardLayout(feed)
  const Glyph =
    item.kind === 'playlist'
      ? ListMusic
      : layout === 'people'
        ? feed === 'artists'
          ? MicVocal
          : CircleUserRound
        : layout === 'videos'
          ? Video
          : layout === 'status'
            ? Crown
            : feed === 'myComments'
              ? MessageCircle
              : feed === 'cloud'
                ? FolderClosed
                : feed.toLowerCase().includes('radio')
                  ? Radio
                  : layout === 'library'
                    ? Disc3
                    : AudioLines
  return (
    <span aria-hidden className="account-folder" data-shape={layout}>
      {item.cover && !failed ? (
        <img data-entity-key={item.key} src={item.cover} alt="" loading="lazy" onError={() => fail(true)} />
      ) : (
        <Glyph size={23} />
      )}
    </span>
  )
}
export function accountCountFeed(field: string, available: PersonalFeed[]) {
  const name = field === 'created' || field === 'subscribed' ? 'playlists' : field
  return available.find((x) => x === name)
}
type Action = (action: PersonalAction, items: PersonalItem[]) => void
type BatchProps = { songs: PersonalItem[]; selected: boolean; run: Action; en: boolean; clear: () => void }
export function TrackBatchItems({ songs, selected, run, en, clear }: BatchProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const count = ' · ' + songs.length
  const video = songs.every((item) => item.video)
  return (
    <>
      {songs.length > 500 ? (
        <button disabled role="menuitem">
          {video
            ? cn('一次最多操作 500 个视频，请缩小选择范围', 'Select up to 500 videos')
            : cn('一次最多操作 500 首，请缩小选择范围', 'Select up to 500 tracks')}
        </button>
      ) : (
        <>
          <Choice icon={selected ? 'playResults' : 'playAll'} click={() => run('play', songs)}>
            {(selected
              ? cn('播放所选', 'Play selected')
              : video
                ? cn('播放已加载视频', 'Play loaded videos')
                : cn('播放已加载歌曲', 'Play loaded tracks')) + count}
          </Choice>
          {selected && (
            <Choice icon="playNext" click={() => run('insert', songs)}>
              {cn('下一首播放', 'Play next') + count}
            </Choice>
          )}
          <Choice icon={selected ? 'append' : 'appendVisible'} click={() => run('append', songs)}>
            {(selected
              ? cn('所选歌曲加入队列', 'Queue selected tracks')
              : video
                ? cn('已加载视频加入队列', 'Queue loaded videos')
                : cn('已加载歌曲加入队列', 'Queue loaded tracks')) + count}
          </Choice>
          {songs.every((item) => item.download) && (
            <Choice icon="download" click={() => run('download', songs)}>
              {(selected
                ? cn('下载所选', 'Download selected')
                : video
                  ? cn('下载已加载视频', 'Download loaded videos')
                  : cn('下载已加载歌曲', 'Download loaded tracks')) + count}
            </Choice>
          )}
        </>
      )}
      {selected && (
        <Choice icon="clearSelection" click={clear}>
          {cn('取消选择', 'Clear selection')}
        </Choice>
      )}
    </>
  )
}
export function LoadedActions({ busy, ...props }: BatchProps & { busy: boolean }) {
  const { en, songs, selected, run, clear } = props
  if (!songs.length) return null
  const video = songs.every((item) => item.video)
  const cn = (a: string, b: string) => (en ? b : a)
  const play = selected
    ? cn('播放所选', 'Play selected')
    : video
      ? cn('播放已加载视频', 'Play loaded videos')
      : cn('播放已加载歌曲', 'Play loaded tracks')
  const cancel = cn('取消选择', 'Clear selection')
  return (
    <>
      {selected && (
        <button
          type="button"
          className="btn account-clear"
          aria-label={cancel}
          data-tip={cancel}
          onClick={clear}
          disabled={busy}
        >
          <Icon name="clearSelection" size={16} />
          <span>{songs.length}</span>
        </button>
      )}
      {songs.length <= 500 && (
        <button
          type="button"
          className="btn account-play-loaded"
          aria-label={play}
          data-tip={play + ' · ' + songs.length}
          disabled={busy}
          onClick={() => run('play', songs)}
        >
          <Icon name={selected ? 'playResults' : 'playAll'} size={18} />
        </button>
      )}
      <MenuButton
        title={
          selected
            ? video
              ? cn('所选视频操作', 'Selected video actions')
              : cn('所选歌曲操作', 'Selected track actions')
            : video
              ? cn('已加载视频操作', 'Loaded video actions')
              : cn('已加载歌曲操作', 'Loaded track actions')
        }
        cls="account-batch"
        disabled={busy}
        content={<TrackBatchItems {...props} />}
      >
        <Icon name="more" />
      </MenuButton>
    </>
  )
}
export function DirectoryInfo({
  item,
  feed,
  label,
  en,
  back,
  showPlays
}: {
  item: PersonalItem
  feed: PersonalFeed
  label: string
  en: boolean
  back: () => void
  showPlays: boolean
}) {
  const summary = cardSummary(item, en)
  const description = detailDescription(item.description)
  return (
    <section className="account-recording">
      <div className="account-collection-head">
        <MediaMark item={item} feed={feed} />
        <div>
          <small>{label}</small>
          <h2>{item.title}</h2>
          {summary && <p>{summary}</p>}
          {showPlays && item.plays != null && (
            <p>
              {localizedCount(item.plays, en)}
              {en ? ' plays' : ' 次播放'}
            </p>
          )}
          {description && <p className="account-description">{description}</p>}
          <div className="account-recording-actions">
            <button className="pill" type="button" onClick={back}>
              {en ? 'Back to list' : '返回列表'}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function CollectionHeader({
  item,
  feed,
  en,
  count,
  showPlays,
  more,
  songs
}: {
  item: PersonalItem
  feed: PersonalFeed
  en: boolean
  count?: number
  showPlays: boolean
  more?: boolean
  songs: PersonalItem[]
}) {
  const description = detailDescription(item.description)
  const seconds =
    songs.length > 0 && songs.every((t) => t.duration && t.duration > 0)
      ? songs.reduce((sum, t) => sum + (t.duration || 0), 0)
      : 0
  return (
    <section className="account-collection-head">
      <MediaMark item={item} feed={feed} />
      <div>
        <small>{item.editable ? (en ? 'My playlist' : '自建歌单') : en ? 'Playlist' : '歌单'}</small>
        <h2 data-tip={item.title}>{item.title}</h2>
        <p>
          {[
            item.subtitle,
            (more || count == null) &&
              item.trackCount != null &&
              localizedCount(item.trackCount, en) + (en ? ' tracks total' : ' 首'),
            showPlays && item.plays != null && localizedCount(item.plays, en) + (en ? ' plays' : ' 次播放'),
            count === undefined
              ? ''
              : (more ? (en ? 'Loaded ' : '已加载 ') : '') + count + (en ? ' tracks' : ' 首'),
            seconds ? duration(seconds) : ''
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {description && (
          <p className="account-description" data-tip={description}>
            {description}
          </p>
        )}
      </div>
    </section>
  )
}
export function DetailArrow({ label, click, busy }: { label: string; click: () => void; busy: boolean }) {
  return (
    <button
      className="btn account-forward"
      type="button"
      disabled={busy}
      onClick={click}
      aria-label={label}
      data-tip={label}
    >
      <ChevronRight size={18} />
    </button>
  )
}
export function RecordingPanel({
  item,
  en,
  busy,
  run,
  link,
  play
}: {
  item: PersonalItem
  en: boolean
  busy: boolean
  run: Action
  link: (target: PersonalLink, artistIndex?: number) => void
  play: () => void
}) {
  const cn = (a: string, b: string) => (en ? b : a)
  const artist = item.artistLink
  return (
    <section className="account-recording">
      <div className="account-recording-overview">
        <AccountCover cover={item.cover} index={0} />
        <div>
          <small>{item.video ? cn('视频详情', 'Video details') : cn('歌曲详情', 'Track details')}</small>
          <h2>{mediaTitle(item.title, en, item.video)}</h2>
          {item.subtitle && <p>{item.subtitle}</p>}
          <div className="account-recording-actions">
            <button type="button" disabled={busy} className="pill primary" onClick={play}>
              <Icon name="playSolid" />
              {cn('播放', 'Play')}
            </button>
            <button type="button" className="pill" disabled={busy} onClick={() => run('insert', [item])}>
              <Icon name="playNext" />
              {cn('下一首播放', 'Play next')}
            </button>
          </div>
        </div>
      </div>
      <dl>
        {(artist || item.artists) && (
          <div>
            <dt>{cn('歌手', 'Artist')}</dt>
            <dd className="account-credits">
              {item.artists ? item.artists.map(({ name, linked }, index) => linked ? (
                <button key={index} type="button" disabled={busy} onClick={() => link('artist', index)}>
                  {name}
                  <ChevronRight size={15} />
                </button>
              ) : <span key={index}>{name}</span>) : (
                <button type="button" disabled={busy} onClick={() => link('artist')}>
                  {artist}
                  <ChevronRight size={15} />
                </button>
              )}
            </dd>
          </div>
        )}
        {item.album && (
          <div>
            <dt>{cn('专辑', 'Album')}</dt>
            <dd>
              {item.albumLink ? (
                <button type="button" disabled={busy} onClick={() => link('album')}>
                  {item.album}
                  <ChevronRight size={15} />
                </button>
              ) : (
                item.album
              )}
            </dd>
          </div>
        )}
        {!!item.duration && (
          <div>
            <dt>{cn('时长', 'Duration')}</dt>
            <dd>{duration(item.duration)}</dd>
          </div>
        )}
        {item.playedAt && (
          <div>
            <dt>{cn('播放时间', 'Played')}</dt>
            <dd>{new Date(item.playedAt).toLocaleString(en ? 'en' : 'zh-CN')}</dd>
          </div>
        )}
        {item.plays !== undefined && (
          <div>
            <dt>{cn('收听次数', 'Plays')}</dt>
            <dd>{item.plays}</dd>
          </div>
        )}
      </dl>
      <div className="account-recording-actions">
        <button type="button" disabled={busy} className="pill" onClick={() => run('append', [item])}>
          <Icon name="append" />
          {cn('加入播放队列', 'Add to queue')}
        </button>
        {item.comments && (
          <button type="button" disabled={busy} className="pill" onClick={() => link('comments')}>
            <Icon name="comment" />
            {cn('评论', 'Comments')}
          </button>
        )}
        {item.download && (
          <button type="button" disabled={busy} className="pill" onClick={() => run('download', [item])}>
            <Icon name={item.video ? 'downloadVideo' : 'download'} />
            {cn('下载', 'Download')}
          </button>
        )}
      </div>
    </section>
  )
}
