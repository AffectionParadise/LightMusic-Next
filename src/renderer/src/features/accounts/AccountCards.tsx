import type { PersonalItem, PersonalLink, PersonalFeed } from '../../../../shared/sourceAccounts'
import { localizedCount } from '../../../../shared/playCount'
import { type Entity, duration } from '../../../../shared/model'
import { TileButton } from '../catalogue/TileButton'
import { UserAvatar } from '../../ui/UserAvatar'
import { type ReactNode, useState } from 'react'
import { mediaTitle } from '../tracks/mediaTitle'
import { selectLinkText, selectedTextIn } from '../../ui/textSelection'
import { TrackNumber, TrackTitle } from '../tracks/TrackRow'
import { AccountCover } from './AccountPanels'
import { SourceBadge } from '../tracks/TrackBadges'
import { ArtistCredits } from '../tracks/TrackLinks'
import { Choice } from '../../ui/Popups'
import {
  MicVocal,
  ListMusic,
  CircleUserRound,
  Video,
  Crown,
  MessageCircle,
  FolderClosed,
  Radio,
  Disc3,
  AudioLines
} from 'lucide-react'
import { PlayCount } from '../tracks/PlayCount'

export function cardSummary(item: PersonalItem, en: boolean) {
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
  const entityKind: Entity['kind'] | undefined =
    item.resource ? item.resource.kind
      : item.entity === 'albumId' ? 'album'
      : item.entity === 'artistId' ? 'artist'
        : item.entity === 'radioId' ? 'radio'
          : item.entity === 'userId' ? 'user'
            : undefined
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
      entityKind={entityKind}
      artwork={
        portrait && item.title ? (
          <span className="directory-avatar-frame" data-entity-key={item.key}>
            <UserAvatar className="directory-avatar" name={item.title} src={item.cover} en={en} />
          </span>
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
        tip={item.unavailable ? (en ? 'Content unavailable' : '平台未提供此内容') : (en ? 'Play' : '播放')}
        disabled={busy || item.unavailable}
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
  if (
    [
      'artists',
      'suggestedCreators',
      'followers',
      'following',
      'friends',
      'dislikedArtists',
      'recentFollowing',
      'liveFollowing'
    ].includes(feed)
  )
    return 'people'
  if (
    [
      'playlists',
      'collectedPlaylists',
      'audioCollections',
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
  if (
    [
      'videos',
      'likedVideos',
      'recentVideos',
      'newVideos',
      'suggestedVideos',
      'watchLater',
      'followingDynamic'
    ].includes(feed)
  )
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
