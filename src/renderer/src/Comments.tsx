import { LazyTail } from './LazyTail'
import { appendPage } from '../../core/appendPage'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Heart, Link2, MapPin, MessageSquareText, RefreshCw, X } from 'lucide-react'
import {
  commentTerm,
  commentTimeFormatter,
  commentSource,
  canSortComments,
  commentKind,
  type CommentEntry,
  type CommentPage,
  type CommentRun,
  type CommentTarget
} from '../../shared/comments'
import { entityKey } from '../../shared/model'
import { sourceName } from '../../shared/catalogue'
import { api } from './audio'
import { Btn } from './App'
import { Segments } from './Controls'
import { useDialogFocus } from './Popups'
import fallback from '../../../resources/icon/brand/cover.svg'

function CommentLink({ url, text, en }: { url: string; text: string; en: boolean }) {
  const [status, message] = useState('')
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => message(''), 1600)
    return () => clearTimeout(timer)
  }, [status])
  return (
    <button
      className="comment-link-copy"
      title={(en ? 'Copy link' : '复制链接') + ' · ' + url}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url)
          message(en ? 'Copied' : '已复制')
        } catch {
          message(en ? 'Copy failed' : '复制失败')
        }
      }}
    >
      {status === (en ? 'Copied' : '已复制') ? <Check size={13} /> : <Link2 size={13} />}
      {text}
      {status && <small role="status"> {status}</small>}
    </button>
  )
}

function RichText({ text, runs, en }: { text: string; runs?: CommentRun[]; en: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [long, canExpand] = useState(false)
  const [expanded, expand] = useState(false)
  useEffect(() => {
    const el = ref.current!
    const resize = new ResizeObserver(() => {
      canExpand(el.scrollHeight > parseFloat(getComputedStyle(el).lineHeight) * 5 + 2)
    })
    resize.observe(el)
    return () => resize.disconnect()
  }, [text])
  return (
    <>
      <div
        ref={ref}
        className={'comment-text' + (expanded ? ' expanded' : '')}
        onFocusCapture={(e) => {
          if (e.target.getBoundingClientRect().bottom > e.currentTarget.getBoundingClientRect().bottom)
            expand(true)
        }}
      >
        {runs
          ? runs.map((run, i) => (
              <span key={i} className={run.marks?.map((m) => 'rich-' + m).join(' ')}>
                {run.link ? (
                  <CommentLink text={run.text} url={run.link} en={en} />
                ) : run.emoji ? (
                  <span className="comment-emoji" aria-label={run.text} role="img" title={run.text}>
                    {run.emoji}
                  </span>
                ) : (
                  run.text
                )}
              </span>
            ))
          : text}
      </div>
      {long && (
        <button className="comment-expand" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? (en ? 'Show less' : '收起') : en ? 'Read more' : '展开全文'}
          <ChevronDown />
        </button>
      )}
    </>
  )
}

type Dates = ReturnType<typeof commentTimeFormatter>

function CommentTime({ timestamp, dates }: { timestamp: number; dates: Dates }) {
  const [now, setNow] = useState(Date.now)
  const { label, exact, next } = dates(timestamp, now)
  useEffect(() => {
    if (!next) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()))
    return () => window.clearTimeout(timer)
  }, [next, now])
  return (
    <time
      dateTime={new Date(timestamp).toISOString()}
      data-tip={exact}
      aria-description={exact}
      aria-live="off"
    >
      {label}
    </time>
  )
}

type RowProps = { item: CommentEntry; en: boolean; dates: Dates }
const CommentRow = memo(function Row({ item, en, dates }: RowProps) {
  const name = item.author || (en ? 'Anonymous' : '匿名')
  const [opened, toggle] = useState(false)
  return (
    <article className="comment-row">
      <div className="comment-avatar" aria-hidden="true" data-tone={name.codePointAt(0)! % 4}>
        {Array.from(name)[0]}
        {item.avatar && (
          <img
            src={item.avatar}
            alt=""
            loading="lazy"
            onError={(e) => {
              e.currentTarget.hidden = true
            }}
          />
        )}
      </div>
      <div className="comment-content">
        <div className="comment-meta">
          <strong>{name}</strong>
          {item.timestamp ? (
            <CommentTime timestamp={item.timestamp} dates={dates} />
          ) : (
            item.timeLabel && <time>{item.timeLabel}</time>
          )}
          {item.location && (
            <span className="comment-place">
              <MapPin size={12} />
              {item.location}
            </span>
          )}
          {item.score != null && <span className="comment-place">{item.score} / 10</span>}
          {item.likes > 0 && (
            <span
              className="comment-likes"
              aria-label={en ? item.likes + ' likes' : item.likes + ' 人赞同'}
            >
              <Heart size={14} />
              {item.likes.toLocaleString(en ? 'en' : 'zh-CN')}
            </span>
          )}
        </div>
        <RichText text={item.text} runs={item.runs} en={en} />
        {!!item.replies.length && (
          <details onToggle={(e) => toggle(e.currentTarget.open)}>
            <summary>
              <MessageSquareText size={14} />
              {en ? 'Replies and quotes' : '回复与引用'} · {item.replies.length}
              <ChevronDown size={14} />
            </summary>
            {opened && (
              <div className="comment-replies">
                {item.replies.map((r, i) => (
                  <Row key={i} item={r} en={en} dates={dates} />
                ))}
              </div>
            )}
          </details>
        )}
      </div>
    </article>
  )
})

type Props = { track: CommentTarget; en: boolean; close: () => void }
export function Comments(props: Props) {
  return <ThreadList key={commentSource(props.track) + ':' + commentTerm(props.track, false)} {...props} />
}

function ThreadList({ track, en, close }: Props) {
  const [page, move] = useState(1),
    [hot, sort] = useState(false),
    [retry, refresh] = useState(0)
  const [data, set] = useState<CommentPage>(),
    [failed, fail] = useState(false)
  const source = commentSource(track),
    term = commentTerm(track, hot)
  const epoch = useRef(0)
  async function moreComments() {
    if (!data) return
    const key = epoch.current
    const next = await api.discover(
      'comments',
      term + (data.cursor ? '.' + data.cursor : ''),
      page + 1,
      source
    )
    if (key !== epoch.current) return
    const prev = data.threads || []
    const threads = appendPage(
      prev,
      next.threads || [],
      (r) => r.id || JSON.stringify([r.author, r.timestamp, r.text])
    )
    const before = data.notes || [],
      notes = appendPage(before, next.notes || [], (n) => n)
    set({
      ...next,
      threads,
      notes,
      total: next.total ?? data.total,
      more:
        !!next.more &&
        (threads !== prev || notes !== before) &&
        (!next.cursor || next.cursor !== data.cursor)
    })
    move(page + 1)
  }
  const dates = useMemo(() => commentTimeFormatter(en), [en])
  const cn = (a: string, b: string) => (en ? b : a)
  const dialog = useDialogFocus<HTMLElement>('comments')
  const title = 'kind' in track ? track.name : track.title
  const by = 'kind' in track ? track.by : track.artist
  const cover =
    'kind' in track ? (track.image ? 'light://art/tile-' + entityKey(track) : undefined) : track.cover
  useEffect(() => {
    let active = true
    move(1)
    fail(false)
    set(undefined)
    void api
      .discover('comments', term, 1, source)
      .then((r) => {
        if (active) set(r)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
      epoch.current++
    }
  }, [term, source, retry])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close])
  return (
    <div
      className="backdrop comment-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={cn('评论', 'Comments')}
        className="dialog comment-panel"
      >
        <div className="comment-title">
          <img
            alt=""
            src={cover || fallback}
            onError={(e) => {
              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
            }}
          />
          <div className="grow">
            <h2 title={title}>{title}</h2>
            <p>
              {[by, sourceName(source), data?.commentSource && sourceName(data.commentSource)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <Btn title={cn('关闭', 'Close')} click={close}>
            <X />
          </Btn>
        </div>
        <div className="comment-toolbar">
          <strong>{cn('评论', 'Comments')}</strong>
          {typeof data?.total === 'number' && <span>{data.total.toLocaleString(en ? 'en' : 'zh-CN')}</span>}
          <div className="grow" />
          {canSortComments(source, commentKind(track)) && (
            <Segments
              label={cn('评论排序', 'Sort comments')}
              value={Number(hot)}
              items={en ? ['Latest', 'Top'] : ['最新', '热门']}
              change={(i) => {
                if (hot === !!i) return
                set(undefined)
                sort(!!i)
              }}
            />
          )}
        </div>
        <div className="body" key={term} aria-live="polite" aria-busy={!data && !failed}>
          {failed ? (
            <div className="comment-state">
              {cn('评论暂时无法加载', 'Comments unavailable')}
              <button className="pill" onClick={() => refresh((i) => i + 1)}>
                <RefreshCw size={15} />
                {cn('重试', 'Retry')}
              </button>
            </div>
          ) : !data ? (
            <div className="comment-state">{cn('正在加载评论…', 'Loading comments…')}</div>
          ) : data.threads?.length ? (
            data.threads.map((r, i) => <CommentRow key={i} item={r} en={en} dates={dates} />)
          ) : data.notes?.length ? (
            data.notes.map((n, i) => <RichText key={i} text={n} en={en} />)
          ) : (
            <div className="comment-state">
              <MessageSquareText size={30} />
              {cn('暂无评论', 'No comments yet')}
            </div>
          )}
          {data?.more && page < 500 && <LazyTail key={page} en={en} load={moreComments} />}
        </div>
      </section>
    </div>
  )
}
