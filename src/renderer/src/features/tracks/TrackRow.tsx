import { Ellipsis, ExternalLink } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { duration, type Prefs, type Track } from '../../../../shared/model'
import type { Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { PlayingMark, TrackBadges } from './TrackBadges'
import { LinkedMv } from './TrackShortcuts'
import { TrackLinks } from './TrackLinks'
import { PlayCount } from './PlayCount'
import './trackRow.css'

export const trackHeight = (compact: boolean) => (compact ? 46 : 64)

export function visiblePlays(t: Track, prefs: Prefs) {
  if (!t.video && 'showSongPlays' in prefs && prefs.showSongPlays === false) return
  return t.plays ?? t.videoPlays
}

type HeadingProps = { en: boolean; showPlays: boolean; extra?: boolean }
export function TrackHeading({ en, showPlays, extra }: HeadingProps) {
  return (
    <div
      className="track track-line titles"
      data-plays={showPlays || undefined}
      data-extra={extra || undefined}
    >
      <span>#</span>
      <span>{en ? 'Track' : '歌曲'}</span>
      <span>{en ? 'Artist' : '歌手'}</span>
      <span>{en ? 'Album' : '专辑'}</span>
      <span />
      <div className="track-numbers">
        {showPlays && <span>{en ? 'Plays' : '播放量'}</span>}
        {en ? 'Time' : '时长'}
      </div>
    </div>
  )
}

type LinkProps = ComponentProps<typeof TrackLinks>
type Props = Pick<Shared, 'en' | 'send' | 's'> & {
  track: Track
  index: number
  deferCover?: boolean
  current: boolean
  selected: boolean
  liked: boolean
  guided?: boolean
  play: () => void
  external?: boolean
  page?: LinkProps['page']
  navigate?: LinkProps['navigate']
  more?: (x: number, y: number) => void
  remove?: () => void
  queueTitle?: ReactNode
  queueStatus?: ReactNode
  queueAction?: ReactNode
  children?: ReactNode
}

// The owning list manages selection, virtualisation, and navigation. All lists
// share the same cells, including the play target and the right-aligned time.
export function TrackCells({
  track: t,
  index,
  s,
  en,
  send,
  current,
  selected,
  deferCover,
  liked,
  play,
  guided,
  external,
  page,
  navigate,
  more,
  queueTitle,queueStatus,queueAction,
  remove,
  children
}: Props) {
  const favorite = liked ? (en ? 'Unlike' : '取消收藏') : en ? 'Favorite' : '收藏'
  const launch = external ? (en ? 'Open source page' : '在来源网站打开') : en ? 'Play' : '播放'
  const guideLabel = t.video ? (en ? 'Play video' : '播放视频') : (en ? 'Play this track' : '播放这首歌')
  const plays = visiblePlays(t, s.prefs)
  return (
    <>
      <button
        className="number"
        aria-label={guided ? guideLabel : launch + ' ' + t.title}
        aria-describedby={guided ? 'qs-row' : undefined}
        data-tip={guided ? undefined : launch}
        onClick={(e) => {
          e.stopPropagation()
          if (e.detail < 2) play()
        }}
      >
        {current ? (
          <PlayingMark playing={s.playing} />
        ) : (
          <span>{selected ? <Icon name="apply" /> : index + 1}</span>
        )}
        {external ? <ExternalLink size={16} className="hoverPlay" /> : <Icon name="play" cls="hoverPlay" />}
      </button>
      <div className="trackTitle">
        <img
          loading="lazy"
          decoding="async"
          draggable={false}
          src={deferCover ? fallback : t.cover || fallback}
          alt=""
          onError={(e) => {
            if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
          }}
        />
        <div>
          <span className="track-name">
            <strong data-tip={t.title}>{queueTitle??t.title}</strong>{queueStatus}
            {t.mvId && !t.video && <LinkedMv key={t.id} track={t} en={en} send={send} />}
          </span>
          <TrackBadges track={t} en={en} quality={current ? s.actualQuality : undefined} />
        </div>
      </div>
      {navigate ? (
        <TrackLinks page={page} track={t} en={en} columns navigate={navigate} />
      ) : (
        <>
          <span className="track-by" data-tip={t.artist}>
            {t.artist || '—'}
          </span>
          <span className="track-record" data-tip={t.album}>
            {t.album || '—'}
          </span>
        </>
      )}
      <div className="track-actions">
        <button
          className="favorite"
          aria-label={favorite}
          aria-pressed={liked}
          data-tip={favorite}
          onClick={(e) => {
            e.stopPropagation()
            send({ type: 'like', ids: [t.id] })
          }}
        >
          <Icon name={liked ? 'favorited' : 'favorite'} cls={liked ? 'on' : ''} />
        </button>
        {queueAction}
        {more && (
          <button
            className={page ? 'search-row-more resource-more' : 'search-row-more'}
            aria-label={en ? 'More actions' : '更多操作'}
            data-tip={en ? 'More actions' : '更多操作'}
            aria-haspopup="menu"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              more(rect.right, rect.bottom)
            }}
          >
            <Ellipsis size={17} />
          </button>
        )}
        {remove && (
          <button
            className="queue-remove"
            aria-label={en ? 'Remove from queue' : '移出队列'}
            data-tip={en ? 'Remove from queue' : '移出队列'}
            onClick={remove}
          >
            <Icon name="listRemove" />
          </button>
        )}
      </div>
      <div className={'track-numbers' + (page ? ' song-stats song-actions' : '')}>
        {plays != null && <PlayCount value={plays} video={t.video} en={en} />}
        <small>{duration(t.duration)}</small>
      </div>
      {children}
    </>
  )
}
