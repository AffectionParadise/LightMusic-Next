import { ExternalLink } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { duration, type Prefs, type Track } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { menuTrigger } from '../../ui/useItemMenu'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { PlayingMark, TrackBadges } from './TrackBadges'
import { LinkedMv } from './TrackShortcuts'
import { TrackLinks } from './TrackLinks'
import { highlightKeywords } from '../../ui/searchHighlight'
import { PlayCount } from './PlayCount'
import { mediaTitle } from './mediaTitle'
import './trackRow.css'

export const trackHeight = (compact: boolean) => (compact ? 46 : 64)

export function visiblePlays(t: Track, prefs: Prefs) {
  if (!t.video && 'showSongPlays' in prefs && prefs.showSongPlays === false) return
  return t.plays ?? t.videoPlays
}

type Columns = { first: string; second: string; firstKey?: string; secondKey?: string }
type HeadingProps = { columns?: Columns; en: boolean; showPlays: boolean; extra?: boolean; metric?: string }
export function TrackHeading({ en, showPlays, extra, columns, metric }: HeadingProps) {
  return (
    <div
      className="track track-line titles"
      data-plays={showPlays || undefined}
      data-extra={extra || undefined}
    >
      <span>#</span>
      <span>{en ? 'Track' : '歌曲'}</span>
      <span>{columns?.first??(en ? 'Artist' : '歌手')}</span>
      <span>{columns?.second??(en ? 'Album' : '专辑')}</span>
      <span />
      <div className="track-numbers">
        {showPlays && <span>{metric ?? (en ? 'Plays' : '播放量')}</span>}
        {en ? 'Time' : '时长'}
      </div>
    </div>
  )
}

import { favoritePlayable,type FavoriteRow } from '../../../../core/favorites'
type LinkProps = ComponentProps<typeof TrackLinks>
type Props = Pick<Shared, 'en' | 'send' | 's'> & {
  track: Track
  index: number
  leader?: 1 | 2 | 3
  ranked?: boolean
  deferCover?: boolean
  current: boolean
  selected: boolean
  liked: boolean
  savedRow?: FavoriteRow
  guided?: boolean
  play: () => void
  external?: boolean
  page?: LinkProps['page']
  navigate?: LinkProps['navigate']
  more?: (button: HTMLButtonElement) => void
  closeMore?: () => void
  remove?: () => void
  columns?: Columns
  queueTitle?: ReactNode
  keywords?: readonly string[]
  queueStatus?: ReactNode
  queueAction?: ReactNode
  children?: ReactNode
}

// 私人列表行使用不透明操作键，不提供公共目录曲目编号。
export function TrackNumber({
  index,
  leader,
  selected,
  playing,
  play,
  label,
  tip,
  guided,
  external,
  missing,
  disabled
}: {
  index: number
  leader?: 1 | 2 | 3
  selected: boolean
  playing?: boolean
  play: () => void
  label: string
  tip?: string
  guided?: boolean
  external?: boolean
  missing?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="number"
      aria-label={label}
      aria-describedby={guided ? 'qs-row' : undefined}
      data-tip={tip}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        if (e.detail < 2) play()
      }}
    >
      {playing !== undefined ? (
        <PlayingMark playing={playing} />
      ) : (
        <span className={leader && !selected ? 'chart-place' : undefined}>
          {selected ? <Icon name="apply" /> : leader ? '0' + leader : index + 1}
        </span>
      )}
      {external ? (
        <ExternalLink size={16} className="hoverPlay" />
      ) : (
        <Icon name={missing ? 'checkFiles' : 'playSolid'} cls="hoverPlay" />
      )}
    </button>
  )
}

export function TrackTitle({
  art,
  children,
  badges
}: {
  art: ReactNode
  children: ReactNode
  badges?: ReactNode
}) {
  return (
    <div className="trackTitle">
      {art}
      <div>
        <span className="track-name">{children}</span>
        {badges}
      </div>
    </div>
  )
}

// 所属列表管理选择、虚拟化和导航。所有列表共用单元格，包括播放目标与右对齐的时间。
export function TrackCells({
  track: t,
  index,
  leader,
  ranked,
  s,
  en,
  send,
  current,
  selected,
  deferCover,
  liked,
  savedRow,
  play,
  guided,
  external,
  page,
  navigate,
  more,
  closeMore,
  queueTitle,queueStatus,queueAction,
  keywords,
  remove,
  columns,
  children
}: Props) {
  const favorite = liked ? (en ? 'Unlike' : '取消收藏') : en ? 'Favorite' : '收藏'
  const launch = savedRow&&t.missing?(en?'Check local files':'检查本地文件'):external ? (en ? 'Open source page' : '在来源网站打开') : en ? 'Play' : '播放'
  const guideLabel = t.video ? (en ? 'Play video' : '播放视频') : (en ? 'Play this track' : '播放这首歌')
  const rankLabel = ranked && leader ? (en ? ' · Rank ' + leader : ' · 第 ' + leader + ' 名') : ''
  const plays = visiblePlays(t, s.prefs)
  const title = mediaTitle(t.title, en, t.video)
  const blocked = savedRow && !favoritePlayable(t)
    ? t.missing ? (en ? 'Missing' : '文件缺失')
      : t.restrictionHint === 'login' ? (en ? 'Sign in' : '需登录') : (en ? 'Unavailable' : '暂不可用')
    : ''
  const recent = savedRow && s.favoriteViews?.song === 'recent'
  const date = recent && savedRow.at ? new Date(savedRow.at).toLocaleDateString(en ? 'en-US' : 'zh-CN') : ''
  const stamp = recent ? date || (en ? 'Undated' : '日期未知') : ''
  const saved = recent ? (date ? (en ? 'Saved ' : '收藏于 ') + date : en ? 'Earlier · date unknown' : '更早收藏 · 时间未知') : ''
  const description = savedRow ? [title, blocked, saved].filter(Boolean).join(' · ') : title
  return (
    <>
      <TrackNumber
        index={index}
        leader={leader}
        selected={selected}
        playing={current ? s.playing : undefined}
        play={play}
        label={guided ? guideLabel : launch + ' ' + description + rankLabel}
        tip={guided ? undefined : saved || blocked ? launch + ' · ' + description : launch}
        guided={guided}
        external={external}
        missing={!!savedRow && t.missing}
      />
      <TrackTitle
        badges={<TrackBadges track={t} en={en} quality={current ? s.actualQuality : undefined} />}
        art={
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
        }
      >
        {savedRow?.pinned && <Icon name="pinned" size={13} label={en ? 'Pinned' : '已置顶'} cls="fav-mark" />}
        <strong data-tip={description}>
          {title === t.title && queueTitle != null ? queueTitle : highlightKeywords(title, keywords)}
        </strong>{queueStatus}
        {blocked && <small className="fav-blocked">{blocked}</small>}
        {stamp && <small className="fav-stamp" data-tip={saved}>{stamp}</small>}
        {t.mvId && !t.video && <LinkedMv key={t.id} track={t} en={en} send={send} />}
      </TrackTitle>
      {navigate && !columns ? (
        <TrackLinks page={page} track={t} en={en} columns navigate={navigate} keywords={keywords} />
      ) : (
        <>
          {(['first', 'second'] as const).map((key) => {
            const field = key === 'first' ? columns?.firstKey : columns?.secondKey
            const value = columns?.[key] ?? ((key === 'first' ? t.artist : t.album) || '—')
            const cls = key === 'first' ? 'track-by' : 'track-record'
            return navigate && (field === 'artist' || field === 'album') && t[field] ? (
              <span key={key} className={cls + ' credit-line'}>
                <TrackLinks track={t} en={en} only={field === 'artist' ? 'artists' : 'album'} compact navigate={navigate} />
              </span>
            ) : <span key={key} className={cls} data-tip={value}>{value}</span>
          })}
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
            {...menuTrigger(!!closeMore, more, closeMore)}
          >
            <Icon name="more" size={17} />
          </button>
        )}
        {remove && (
          <button
            className="queue-remove"
            aria-label={en ? 'Remove from queue' : '移出队列'}
            data-tip={en ? 'Remove from queue' : '移出队列'}
            onClick={remove}
          >
            <Icon name="queueRemove" />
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
