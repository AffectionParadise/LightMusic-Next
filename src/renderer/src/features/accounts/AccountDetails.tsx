import { useState } from 'react'
import {
  Disc3,
  AudioLines,
  BookmarkCheck,
  ChartNoAxesColumn,
  ChevronRight,
  CircleUserRound,
  Crown,
  FolderClosed,
  History,
  Library,
  ListMusic,
  MessageCircle,
  MicVocal,
  Radio,
  Video
} from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { MenuButton } from '../../ui/Popups'
import { duration } from '../../../../shared/model'
import type {
  PersonalItem,
  PersonalFeed,
  PersonalAction,
  PersonalLink
} from '../../../../shared/sourceAccounts'
import { AccountCover } from './AccountPanels'

export function cardLayout(feed: PersonalFeed) {
  if (['artists', 'followers', 'following'].includes(feed)) return 'people'
  if (
    [
      'playlists',
      'collection',
      'recommended',
      'home',
      'recentPlaylists',
      'albums',
      'purchasedAlbums',
      'recentAlbums',
      'myRadio',
      'recentRadios',
      'radios'
    ].includes(feed)
  )
    return 'library'
  if (['videos', 'likedVideos', 'recentVideos'].includes(feed)) return 'videos'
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
        <img src={item.cover} alt="" loading="lazy" onError={() => fail(true)} />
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
export function ListCaption({ feed, section }: { feed: PersonalFeed; section: number }) {
  const Glyph =
    section === 2
      ? ['week', 'allTime'].includes(feed)
        ? ChartNoAxesColumn
        : History
      : section === 1
        ? BookmarkCheck
        : Library
  return <Glyph aria-hidden size={17} className="account-caption-icon" />
}
type Action = (action: PersonalAction, items: PersonalItem[]) => void
type BatchProps = { songs: PersonalItem[]; selected: boolean; run: Action; en: boolean; clear: () => void }
export function TrackBatchItems({ songs, selected, run, en, clear }: BatchProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const count = ' · ' + songs.length
  return (
    <>
      {songs.length > 500 ? (
        <button disabled role="menuitem">
          {cn('一次最多操作 500 首，请缩小选择范围', 'Select up to 500 tracks')}
        </button>
      ) : (
        <>
          <button type="button" role="menuitem" onClick={() => run('play', songs)}>
            <Icon name={selected ? 'playResults' : 'playAll'} />
            {(selected ? cn('播放所选', 'Play selected') : cn('播放已加载歌曲', 'Play loaded tracks')) +
              count}
          </button>
          {selected && (
            <button type="button" role="menuitem" onClick={() => run('insert', songs)}>
              <Icon name="playNext" />
              {cn('下一首播放', 'Play next') + count}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => run('append', songs)}>
            <Icon name={selected ? 'append' : 'appendVisible'} />
            {(selected
              ? cn('所选歌曲加入队列', 'Queue selected tracks')
              : cn('已加载歌曲加入队列', 'Queue loaded tracks')) + count}
          </button>
          {songs.every((item) => item.download) && (
            <button type="button" role="menuitem" onClick={() => run('download', songs)}>
              <Icon name="download" />
              {(selected
                ? cn('下载所选', 'Download selected')
                : cn('下载已加载歌曲', 'Download loaded tracks')) + count}
            </button>
          )}
        </>
      )}
      {selected && (
        <button type="button" role="menuitem" onClick={clear}>
          <Icon name="clearSelection" />
          {cn('取消选择', 'Clear selection')}
        </button>
      )}
    </>
  )
}
export function LoadedActions({ busy, ...props }: BatchProps & { busy: boolean }) {
  const { en, songs, selected, run, clear } = props
  if (!songs.length) return null
  const cn = (a: string, b: string) => (en ? b : a)
  const play = selected ? cn('播放所选', 'Play selected') : cn('播放已加载歌曲', 'Play loaded tracks')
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
            ? cn('所选歌曲操作', 'Selected track actions')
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
export function CollectionHeader({
  item,
  feed,
  en,
  count,
  more,
  songs
}: {
  item: PersonalItem
  feed: PersonalFeed
  en: boolean
  count?: number
  more?: boolean
  songs: PersonalItem[]
}) {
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
            count === undefined
              ? ''
              : (more ? (en ? 'Loaded ' : '已加载 ') : '') + count + (en ? ' tracks' : ' 首'),
            seconds ? duration(seconds) : ''
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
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
  link: (target: PersonalLink) => void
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
          <h2>{item.title}</h2>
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
        {artist && (
          <div>
            <dt>{cn('歌手', 'Artist')}</dt>
            <dd>
              <button type="button" disabled={busy} onClick={() => link('artist')}>
                {artist}
                <ChevronRight size={15} />
              </button>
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
