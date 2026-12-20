import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { tileCover } from '../../../../shared/picture'
import { imageAction } from '../../ui/ResourceTools'
import { batchWindow } from '../../../../core/batches'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { appendPage } from '../../../../core/appendPage'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Heart, MapPin, MessageSquareText } from 'lucide-react'
import {
  commentAuthor,
  type CommentAuthor,
  commentTerm,
  commentTimeFormatter,
  commentSource,
  canSortComments,
  commentKind,
  type CommentEntry,
  type CommentPage,
  type CommentRun,
  type CommentTarget
} from '../../../../shared/comments'
import { entityKey } from '../../../../shared/model'
import { coverPosition, type CoverPosition } from '../../lib/entityMotion'
import { sourceName } from '../../../../shared/catalogue'
import { api } from '../../audio/audio'
import { Btn } from '../../App'
import { Segments } from '../../ui/Controls'
import { AvatarViewer, type Avatar } from '../catalogue/Gallery'
import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import { useDialogFocus } from '../../ui/Popups'
import { Disclosure, DisclosureLabel } from '../../ui/Disclosure'
import fallback from '../../../../../resources/icon/brand/cover.svg'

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
      <div ref={ref} className={'comment-text foldable-text' + (expanded ? ' expanded' : ' folded')}>
        {runs
          ? runs.map((run, i) => (
              <span key={i} className={run.marks?.map((m) => 'rich-' + m).join(' ')}>
                {run.link ? (
                  <span className="comment-link">
                    {run.text}
                    {run.text !== run.link && <span> ({run.link})</span>}
                  </span>
                ) : run.emoji ? (
                  <span className="comment-emoji" aria-label={run.text} role="img" data-tip={run.text}>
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
          <DisclosureLabel
            expanded={expanded}
            more={en ? 'Read more' : '展开全文'}
            less={en ? 'Show less' : '收起'}
          />
          <ChevronDown aria-hidden />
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

export type OpenAuthor = (author: CommentAuthor, origin?: CoverPosition) => void
type ViewAvatar = (avatar: Avatar) => void

function CommentAvatar({
  src,
  name,
  en,
  view
}: {
  src?: string
  name: string
  en: boolean
  view: ViewAvatar
}) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const tone = name.codePointAt(0)! % 4
  if (!src || status === 'failed')
    return (
      <div className="comment-avatar" aria-hidden="true" data-tone={tone}>
        {Array.from(name)[0]}
      </div>
    )
  return (
    <button
      type="button"
      className="comment-avatar"
      data-tone={tone}
      disabled={status !== 'ready'}
      aria-label={en ? 'View avatar · ' + name : '查看头像 · ' + name}
      aria-haspopup="dialog"
      onClick={() => view({ src, name })}
    >
      {status === 'loading' && Array.from(name)[0]}
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        onLoad={() => setStatus('ready')}
        onError={() => setStatus('failed')}
      />
    </button>
  )
}

type RowProps = {
  term?: string
  item: CommentEntry
  en: boolean
  dates: Dates
  view: ViewAvatar
  source: string
  onAuthor: OpenAuthor
}
function Floor({ term, item, ...props }: RowProps & { term: string }) {
  const [page, request] = useState(1)
  const [attempt, retry] = useState(0)
  const [rows, set] = useState<CommentEntry[]>([])
  const [status, update] = useState<'loading' | 'more' | 'done' | 'failed'>('loading')
  const cursor = useRef('')
  useEffect(() => {
    let live = true
    const suffix = cursor.current ? '.' + cursor.current : ''
    api.discover('comments', term + '.floor.' + item.id + suffix, page, 'NC').then(data => {
      if (!live) return
      const previous = new Set([...item.replies, ...rows].map(r => r.id))
      const added = (data.threads || []).filter(r => !previous.has(r.id))
      set(old => [...old, ...added])
      update(data.more && data.cursor && cursor.current !== data.cursor && (added.length || page === 1) ? 'more' : 'done')
      cursor.current = data.cursor || ''
    }).catch(() => { if (live) update('failed') })
    return () => { live = false }
  }, [term, item, page, attempt])
  return <>
    {rows.map(r => <CommentRow key={r.id} {...props} item={r} />)}
    {status === 'loading' && <span role="status"><BusyIcon />{props.en ? 'Loading replies…' : '正在获取回复…'}</span>}
    {status === 'done' && !rows.length && !item.replies.length && <span>{props.en ? 'No replies available' : '暂无可用回复'}</span>}
    {(status === 'more' || status === 'failed') && <button type="button" onClick={() => {
      update('loading')
      if (status === 'more') request(n => n + 1)
      else retry(n => n + 1)
    }}>{status === 'more' ? (props.en ? 'More replies' : '更多回复') : (props.en ? 'Retry' : '重试')}</button>}
  </>
}

const CommentRow = memo(function Row({ item, en, dates, view, source, onAuthor, term }: RowProps) {
  const menu = useItemMenu()
  const ncFloor = source === 'NC' && term && item.id && !!item.replyCount
  const author = commentAuthor(source, item)
  const name = item.author || (en ? 'Anonymous' : '匿名')
  const [opened, toggle] = useState(false)
  const [floor, updateFloor] = useState({
    rows: item.replies,
    page: 0,
    busy: false,
    failed: false,
    more: !!item.floor
  })
  async function moreReplies() {
    if (source !== 'KG' || !item.floor || floor.busy || !floor.more) return
    updateFloor({ ...floor, busy: true, failed: false })
    try {
      const next = await api.discover('comments', item.floor.term, floor.page + 1, source)
      const rows = appendPage(
        floor.rows,
        next.threads || [],
        (r) => r.id || JSON.stringify([r.author, r.timestamp, r.text])
      )
      updateFloor({
        rows,
        page: floor.page + 1,
        busy: false,
        failed: false,
        more: !!next.more && (floor.page === 0 || rows !== floor.rows)
      })
    } catch {
      updateFloor({ ...floor, busy: false, failed: true })
    }
  }
  function visit(row: Element) {
    if (!author) return
    const avatar = row.querySelector<HTMLElement>(':scope > button.comment-avatar:enabled')
    const key = entityKey({ source: author.source, kind: 'user', id: author.id })
    onAuthor(author, avatar ? coverPosition(avatar, key) : undefined)
  }
  const key = item.id || JSON.stringify([item.author, item.timestamp, item.text])
  const replies = !!item.replies.length || !!item.floor || !!ncFloor
  return (
    <article className="comment-row" {...((author || item.avatar || replies) && menu.bind(key))}>
      {menu.render(key, name, (row) => (
        <>
          {author && <Choice icon="users" click={() => visit(row)}>{en ? 'View user' : '查看用户'}</Choice>}
          {item.avatar && (
            <Choice icon="coverView" disabled={!row.querySelector(':scope > button.comment-avatar:enabled')}
              click={() => view({ src: item.avatar!, name })}>
              {en ? 'View avatar' : '查看头像'}
            </Choice>
          )}
          {replies && <Choice icon="comment" click={() => {
            const thread = row.querySelector<HTMLDetailsElement>(':scope > .comment-content > .comment-thread')
            if (thread) thread.open = !thread.open
          }}>
            {opened ? (en ? 'Hide replies' : '收起回复') : (en ? 'Show replies' : '展开回复')}
          </Choice>}
        </>
      ))}
      <CommentAvatar key={item.avatar} src={item.avatar} name={name} en={en} view={view} />
      <div className="comment-content">
        <div className="comment-meta">
          {author ? (
            <button
              type="button"
              className="comment-author"
              data-tip={(en ? 'View user · ' : '查看用户 · ') + name}
              onMouseDown={selectLinkText}
              onClick={(e) => {
                if (selectedTextIn(e)) return
                visit(e.currentTarget.closest('.comment-row')!)
              }}
            >
              {name}
            </button>
          ) : (
            <strong>{name}</strong>
          )}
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
        {replies && (
          <details className="comment-thread" onToggle={(e) => toggle(e.currentTarget.open)}>
            <summary>
              <MessageSquareText size={14} />
              {en ? 'Replies and quotes' : '回复与引用'} · {item.floor?.count ?? Math.max(item.replyCount || 0, item.replies.length)}
              <ChevronDown size={14} />
            </summary>
            <Disclosure>
              {opened && (
                <div className="comment-replies">
                  {floor.rows.map((r, i) => (
                    <Row
                      key={i}
                      source={source}
                      onAuthor={onAuthor}
                      item={r}
                      en={en}
                      dates={dates}
                      view={view}
                    />
                  ))}
                  {floor.more && (
                    <button
                      className="pill"
                      type="button"
                      disabled={floor.busy}
                      onClick={() => void moreReplies()}
                    >
                      {floor.busy && <BusyIcon />}
                      {floor.busy
                        ? en
                          ? 'Loading…'
                          : '加载中…'
                        : floor.failed
                          ? en
                            ? 'Retry replies'
                            : '重试加载回复'
                          : en
                            ? 'Load replies'
                            : '加载回复'}
                    </button>
                  )}
                  {!floor.more && !floor.rows.length && (
                    <small>{en ? 'No public replies' : '暂无公开回复'}</small>
                  )}
                  {ncFloor && <Floor term={term} item={item} source={source} en={en} dates={dates} view={view} onAuthor={onAuthor} />}
                </div>
              )}
            </Disclosure>
          </details>
        )}
      </div>
    </article>
  )
})

type Props = {
  onAuthor: OpenAuthor
  pageSize: number
  track: CommentTarget
  en: boolean
  close: () => void
}
export function Comments(props: Props) {
  return <ThreadList key={commentSource(props.track) + ':' + commentTerm(props.track, false)} {...props} />
}

function ThreadList({ track, en, close, pageSize, onAuthor }: Props) {
  const [avatar, view] = useState<Avatar>()
  const [page, move] = useState(1),
    [hot, sort] = useState(false),
    [retry, refresh] = useState(0)
  const [data, set] = useState<CommentPage>(),
    [failed, fail] = useState(false)
  const source = commentSource(track),
    term = commentTerm(track, hot)
  const [batches, reveal] = useState(1)
  const batch = batchWindow(pageSize, batches, data?.threads?.length || data?.notes?.length || 0)
  const epoch = useRef(0)
  async function moreComments() {
    if (!data) return
    if (batch.pending) {
      reveal(batch.next)
      return
    }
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
      topics: data.topics,
      classifications: data.classifications,
      threads,
      notes,
      total: next.total ?? data.total,
      more:
        !!next.more &&
        (threads !== prev || notes !== before) &&
        (!next.cursor || next.cursor !== data.cursor)
    })
    reveal(batch.next)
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
    reveal(1)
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
        if (avatar) view(undefined)
        else if (!e.repeat) close()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [avatar, close])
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
            {...imageAction(cover,title,en)}
            src={tileCover(cover) || fallback}
            onError={(e) => {
              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
            }}
          />
          <div className="grow">
            <h2 data-tip={title}>{title}</h2>
            <p>
              {[by, sourceName(source), data?.commentSource && sourceName(data.commentSource)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <Btn title={cn('关闭', 'Close')} click={close}>
            <Icon name="close" />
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
          {!!data?.topics?.length && (
            <details className="comment-thread">
              <summary>
                {cn('评论热词', 'Popular words')} · {data.classifications?.join(' / ')}
              </summary>
              <p>{data.topics.join(' · ')}</p>
            </details>
          )}
          {failed ? (
            <div className="comment-state">
              {cn('评论暂时无法加载', 'Comments unavailable')}
              <button className="pill" onClick={() => refresh((i) => i + 1)}>
                <Icon name="refresh" size={15} />
                {cn('重试', 'Retry')}
              </button>
            </div>
          ) : !data ? (
            <div className="comment-state" role="status"><BusyIcon />{cn('正在加载评论…', 'Loading comments…')}</div>
          ) : data.threads?.length ? (
            data.threads
              .slice(0, batch.limit)
              .map((r, i) => (
                <CommentRow
                  key={i}
                  term={term}
                  source={data.commentSource || source}
                  onAuthor={onAuthor}
                  item={r}
                  en={en}
                  dates={dates}
                  view={view}
                />
              ))
          ) : data.notes?.length ? (
            data.notes.slice(0, batch.limit).map((n, i) => <RichText key={i} text={n} en={en} />)
          ) : (
            <div className="comment-state">
              <MessageSquareText size={30} />
              {source === 'BI' && data.total ? cn('暂未取得评论列表', 'Comments temporarily unavailable') : cn('暂无评论', 'No comments yet')}
            </div>
          )}
          {batch.pending || (data?.more && page < 500) ? (
            <LazyTail key={page + ':' + batches} fill={batch.short} en={en} load={moreComments} />
          ) : !failed && !data?.more && (data?.threads?.length || data?.notes?.length) ? (
            <ListEnd en={en} kind="comments" />
          ) : null}
        </div>
      </section>
      <AvatarViewer avatar={avatar} en={en} close={() => view(undefined)} />
    </div>
  )
}
