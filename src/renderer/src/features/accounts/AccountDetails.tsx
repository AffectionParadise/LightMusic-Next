import type {
  PersonalAction,
  PersonalItem,
  PersonalFeed,
  PersonalLink
} from '../../../../shared/sourceAccounts'
import { type ReactNode, Fragment } from 'react'
import { Choice, MenuButton } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import { cardSummary, MediaMark } from './AccountCards'
import { detailDescription } from '../catalogue/detailDescription'
import { localizedCount } from '../../../../shared/playCount'
import { duration } from '../../../../shared/model'
import { ChevronRight } from 'lucide-react'
import { VideoDetailsDialog } from '../catalogue/VideoDetailsDialog'
import { AccountCover } from './AccountPanels'
import { mediaTitle } from '../tracks/mediaTitle'

export { AccountTile, PersonalTrack, cardLayout, MediaMark, accountCountFeed } from './AccountCards'

type Action = (action: PersonalAction, items: PersonalItem[]) => void
type BatchProps = {
  songs: PersonalItem[]
  selected: boolean
  run: Action
  en: boolean
  clear: () => void
  localActions?: (songs: PersonalItem[]) => ReactNode
  invert?: () => void
}
export function TrackBatchItems({ songs, selected, run, en, clear, localActions, invert }: BatchProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const playable = songs.filter(item => !item.unavailable)
  const downloads = songs.filter(item => item.download)
  const count = ' · ' + playable.length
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
          {!!playable.length && <Choice icon={selected ? 'playResults' : 'playAll'} click={() => run('play', playable)}>
            {(selected
              ? cn('播放所选', 'Play selected')
              : video
                ? cn('播放已加载视频', 'Play loaded videos')
                : cn('播放已加载歌曲', 'Play loaded tracks')) + count}
          </Choice>}
          {selected && !!playable.length && (
            <Choice icon="playNext" click={() => run('insert', playable)}>
              {cn('下一首播放', 'Play next') + count}
            </Choice>
          )}
          {!!playable.length && <Choice icon={selected ? 'append' : 'appendVisible'} click={() => run('append', playable)}>
            {(selected
              ? cn('所选歌曲加入队列', 'Queue selected tracks')
              : video
                ? cn('已加载视频加入队列', 'Queue loaded videos')
                : cn('已加载歌曲加入队列', 'Queue loaded tracks')) + count}
          </Choice>}
          {localActions?.(songs)}
          {!!downloads.length && (
            <Choice icon="downloadSelection" click={() => run('download', downloads)}>
              {(selected
                ? cn('下载所选', 'Download selected')
                : video
                  ? cn('下载已加载视频', 'Download loaded videos')
                  : cn('下载已加载歌曲', 'Download loaded tracks')) + ' · ' + downloads.length}
            </Choice>
          )}
        </>
      )}
      {invert && (
        <Choice icon="invertSelection" click={invert}>{cn('反选当前列表', 'Invert selection')}</Choice>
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
  const playable = songs.filter(item => !item.unavailable)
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
          data-tip={playable.length ? play + ' · ' + playable.length : cn('平台未提供此内容', 'Content unavailable')}
          disabled={busy || !playable.length}
          onClick={() => run('play', playable)}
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
type RecordingProps = {
  item: PersonalItem
  en: boolean
  busy: boolean
  run: Action
  link: (target: PersonalLink, artistIndex?: number) => void
  play: () => void
}

export function AccountVideoDetails({
  item, en, busy, run, link, play, source, message, close
}: RecordingProps & { source: string; message: string; close: () => void }) {
  const credit = (name: string, target: PersonalLink, index?: number) => (
    <button type="button" disabled={busy} onClick={() => link(target, index)}>
      {name}<ChevronRight size={15} aria-hidden />
    </button>
  )
  const artist = item.artists?.length
    ? item.artists.map(({ name, linked }, index) => (
        <Fragment key={index}>
          {index > 0 && <span aria-hidden> / </span>}
          {linked ? credit(name, 'artist', index) : name}
        </Fragment>
      ))
    : item.artistLink ? credit(item.artistLink, 'artist')
      : item.entity === 'userId' && item.subtitle ? credit(item.subtitle, 'entity') : item.subtitle
  return (
    <VideoDetailsDialog
      source={source}
      title={item.title}
      en={en}
      busy={busy}
      close={close}
      message={message}
      video={{
        cover: item.cover,
        artist,
        album: item.album && item.albumLink ? credit(item.album, 'album') : item.album !== 'MV' ? item.album : undefined,
        duration: item.duration,
        plays: item.plays,
        playedAt: item.playedAt,
        published: item.published ? new Date(item.published).toLocaleDateString(en ? 'en' : 'zh-CN') : undefined,
        description: item.description,
        ...(item.kind === 'song' && !item.unavailable && {
          play,
          next: () => run('insert', [item]),
          append: () => run('append', [item]),
          download: item.download ? () => run('download', [item]) : undefined
        }),
        comments: item.comments ? () => link('comments') : undefined
      }}
    />
  )
}

export function RecordingPanel({ item, en, busy, run, link, play }: RecordingProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const artist = item.artistLink
  return (
    <section className="account-recording">
      <div className="account-recording-overview">
        <AccountCover cover={item.cover} index={0} />
        <div>
          <small>{cn('歌曲详情', 'Track details')}</small>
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
            <Icon name="download" />
            {cn('下载', 'Download')}
          </button>
        )}
      </div>
    </section>
  )
}
