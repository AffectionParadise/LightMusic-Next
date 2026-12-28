import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { duration } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
import { tileCover } from '../../../../shared/picture'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { useDialogFocus } from '../../ui/Popups'
import { iconHint } from '../../ui/Tooltip'
import { SourceBadge } from '../tracks/TrackBadges'
import { mediaTitle } from '../tracks/mediaTitle'
import { detailDescription } from './detailDescription'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './BiliDetailsWindow.css'

type VideoSummary = {
  cover?: string
  artist?: ReactNode
  album?: ReactNode
  description?: string
  duration?: number
  plays?: number
  replies?: number
  published?: string
  playedAt?: number
  play?: () => void
  next?: () => void
  append?: () => void
  download?: () => void
  comments?: () => void
  commentsOpen?: boolean
  tools?: ReactNode
}

type Props = {
  source: string
  audio?: boolean
  title: string
  en: boolean
  busy: boolean
  close: () => void
  video?: VideoSummary
  scrollRef?: Ref<HTMLDivElement>
  message?: string
  children?: ReactNode
}

// Keep the play commands in the compact preview, with the full title
// available by keyboard even when it is too long for a tooltip.
function MediaHeading({ title, en }: { title: string; en: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [long, setLong] = useState(false)
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => {
    const node = heading.current!
    const measure = () => {
      const line = parseFloat(getComputedStyle(node).lineHeight)
      setLong(Math.round(node.scrollHeight / line) > 2)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return (
    <div className="bili-window-title">
      <h1 ref={heading} className={expanded ? 'foldable-text' : 'foldable-text folded'} dir="auto" data-tip={title}>
        {title}
      </h1>
      {long && (
        <button
          type="button"
          className="btn"
          aria-expanded={expanded}
          {...iconHint(expanded ? (en ? 'Collapse title' : '收起标题') : (en ? 'Expand title' : '展开标题'))}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown size={16} aria-hidden />
        </button>
      )}
    </div>
  )
}

// The source owns the recording and its permissions. A summary without a
// playable recording must remain readable without exposing media commands.
export function VideoDetailsDialog({
  source,
  audio = false,
  title: rawTitle,
  en,
  busy,
  close,
  video,
  scrollRef,
  message,
  children
}: Props) {
  const dialog = useDialogFocus<HTMLElement>('video-details')
  const title = mediaTitle(rawTitle, en, !audio)
  const lastAction = useRef<HTMLButtonElement | null>(null)
  const commentTrigger = useRef<HTMLButtonElement>(null)
  const commentsOpen = video?.commentsOpen
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    const button = commentTrigger.current
    if (wasOpen.current && commentsOpen === false && button && !button.closest('[inert]')) {
      button.focus({ preventScroll: true })
      button.scrollIntoView({ block: 'nearest' })
    }
    wasOpen.current = !!commentsOpen
  }, [commentsOpen])
  useLayoutEffect(() => {
    const panel = dialog.current
    if (!panel || panel.closest('[inert]')) return
    // Disabling the active command can drop Chromium focus onto the document.
    // Keep Escape usable during a request without stealing focus from comments.
    if (busy && (document.activeElement === document.body || document.activeElement?.matches(':disabled')))
      panel.focus({ preventScroll: true })
    if (!busy && document.activeElement === panel && lastAction.current?.isConnected)
      lastAction.current.focus({ preventScroll: true })
  }, [busy, dialog])
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      const panel = dialog.current
      if (
        event.key !== 'Escape' ||
        event.isComposing ||
        event.defaultPrevented ||
        commentsOpen ||
        !panel ||
        panel.closest('[inert]') ||
        document.querySelector('dialog:modal,.popup-menu')
      )
        return
      const owner = event.target instanceof Element && event.target.closest('[role="dialog"]')
      if (owner && owner !== panel) return
      event.preventDefault()
      if (!event.repeat) close()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [close, commentsOpen, dialog])
  const cn = (zh: string, english: string) => (en ? english : zh)
  const locale = en ? 'en-US' : 'zh-CN'
  const label = audio ? cn('音频详情', 'Audio details') : cn('视频详情', 'Video details')
  const image = tileCover(video?.cover) || fallback
  const description = detailDescription(video?.description)
  const play = audio ? cn('播放此音频', 'Play this track') : cn('播放此视频', 'Play this video')
  const poster = (
    <>
      <img
        key={image}
        className="bili-window-cover"
        src={image}
        alt=""
        draggable={false}
        onError={({ currentTarget }) => {
          if (currentTarget.getAttribute('src') !== fallback) currentTarget.src = fallback
        }}
      />
      {!!video?.duration && <span className="bili-window-cover-badge">{duration(video.duration)}</span>}
      {video?.play && (
        <span className="bili-window-cover-play" aria-hidden>
          <Icon name="playSolid" />
        </span>
      )}
    </>
  )
  return (
    <div
      className="backdrop bili-details-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && e.button === 0) close()
      }}
    >
      <section
        className="bili-window bili-details-dialog"
        data-source={source}
        role="dialog"
        aria-modal="true"
        aria-label={label + ' · ' + title}
        aria-busy={busy}
        ref={dialog}
        tabIndex={-1}
        onFocusCapture={(e) => {
          if (e.target instanceof HTMLButtonElement) lastAction.current = e.target
        }}
      >
        <div className="bili-window-bar">
          <div className="bili-window-brand">
            <SourceBadge source={source} en={en} />
            {label}
            <small>{sourceName(source)}</small>
          </div>
          <button
            type="button"
            className="bili-window-icon"
            data-tip={cn('关闭', 'Close')}
            aria-label={cn('关闭', 'Close')}
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        <ListViewport en={en} className="bili-window-scroll" ref={scrollRef}>
          {video && (
            <>
              <section className="bili-window-hero">
                {video.play ? (
                  <button
                    type="button"
                    className="bili-window-cover-wrap"
                    disabled={busy}
                    aria-label={play}
                    data-tip={play}
                    onClick={video.play}
                  >
                    {poster}
                  </button>
                ) : (
                  <div className="bili-window-cover-wrap">{poster}</div>
                )}
                <div className="bili-window-hero-copy">
                  <MediaHeading key={title} title={title} en={en} />
                  {video.artist && <div className="bili-window-byline">{video.artist}</div>}
                  <div className="bili-window-stats">
                    {video.plays != null && (
                      <span>
                        <b>{video.plays.toLocaleString(locale)}</b>
                        {cn('次播放', 'plays')}
                      </span>
                    )}
                    {video.replies != null && (
                      <span>
                        <b>{video.replies.toLocaleString(locale)}</b>
                        {cn('条评论', 'comments')}
                      </span>
                    )}
                    {video.published && <span>{video.published}</span>}
                    {video.album && <span>{video.album}</span>}
                    {!!video.playedAt && (
                      <span>
                        {cn('播放于 ', 'Played ')}
                        {new Date(video.playedAt).toLocaleString(locale)}
                      </span>
                    )}
                  </div>
                  {video.play ? (
                    <div className="bili-window-primary-actions">
                      <button type="button" className="pill primary" disabled={busy} onClick={video.play}>
                        <Icon name="playSolid" />
                        {cn('立即播放', 'Play now')}
                      </button>
                      {video.next && (
                        <button type="button" className="pill" disabled={busy} onClick={video.next}>
                          <Icon name="playNext" />
                          {cn('下一首播放', 'Play next')}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="bili-window-note">
                      {cn('音源暂未提供可播放的视频。', 'No playable video is available from this source.')}
                    </p>
                  )}
                </div>
              </section>
              {description && <p className="bili-window-note">{description}</p>}
              <div
                className="bili-window-toolbar"
                role="group"
                aria-label={audio ? cn('音频操作', 'Audio actions') : cn('视频操作', 'Video actions')}
              >
                {video.append && (
                  <button type="button" className="pill" disabled={busy} onClick={video.append}>
                    <Icon name="append" />
                    {cn('加入播放队列', 'Add to queue')}
                  </button>
                )}
                {video.comments && (
                  <button
                    type="button"
                    className="pill"
                    disabled={busy}
                    onClick={video.comments}
                    ref={commentTrigger}
                    aria-expanded={video.commentsOpen}
                    aria-haspopup={video.commentsOpen === undefined ? 'dialog' : undefined}
                  >
                    <Icon name="comment" />
                    {cn('评论', 'Comments')}
                  </button>
                )}
                {video.download && (
                  <button type="button" className="pill" disabled={busy} onClick={video.download}>
                    <Icon name={audio ? 'download' : 'downloadVideo'} />
                    {cn('下载', 'Download')}
                  </button>
                )}
                {video.tools}
              </div>
              <Reveal>
                {message && (
                  <div className="bili-window-feedback" role="status">
                    {message}
                  </div>
                )}
              </Reveal>
            </>
          )}
          {children}
        </ListViewport>
      </section>
    </div>
  )
}
