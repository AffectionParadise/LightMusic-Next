import { ListViewport } from '../../ui/ListViewport'
import type { CommentOperation } from '../../../../shared/sourceAccounts'
import { Choice } from '../../ui/Popups'
import { useCommentActions } from './CommentActions'
import { useItemMenu } from '../../ui/useItemMenu'
import { UserAvatar } from '../../ui/UserAvatar'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { tileCover } from '../../../../shared/picture'
import { imageAction } from '../../ui/ResourceTools'
import { mediaTitle } from '../tracks/mediaTitle'
import { batchWindow } from '../../../../core/batches'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { appendPage } from '../../../../core/appendPage'
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from 'react'
import { ChevronDown, MapPin, MessageSquareText } from 'lucide-react'
import {
  commentAuthor,
  type CommentAuthor,
  commentTerm,
  commentTimeFormatter,
  commentSource,
  canSortComments,
  commentKind,
  ncCommentTarget,
  qqCommentTarget,
  kgCommentTarget,
  type CommentEntry,
  type CommentPage,
  type CommentRun,
  type CommentTarget
} from '../../../../shared/comments'
import { entityKey } from '../../../../shared/model'
import { coverPosition, type CoverPosition } from '../../lib/entityMotion'
import { sourceName } from '../../../../shared/catalogue'
import { api } from '../../audio/audio'
import { Btn } from '../../ui/Btn'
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

type RowProps = {
  actions?: ReturnType<typeof useCommentActions>['actions']
  item: CommentEntry
  en: boolean
  dates: Dates
  view: ViewAvatar
  source: string
  onAuthor: OpenAuthor
}
function commentKey(row: CommentEntry) {
  return row.id || JSON.stringify([row.author, row.timestamp, row.text])
}

type ReplyPage = {
  rows: CommentEntry[]
  page: number
  cursor?: string
  status: 'idle' | 'loading' | 'more' | 'failed' | 'done'
}

// Keep the page with its parent, so collapsing the animated subtree never
// discards a completed page or starts a second request while one is pending.
function useReplies(item: CommentEntry, source: string) {
  const [opened, toggle] = useState(false)
  const [floor, update] = useState<ReplyPage>(() => ({
    rows: item.replies,
    page: 0,
    status: item.floor ? 'idle' : 'done'
  }))
  const loading = useRef(0)
  const preview = useRef(item.replies)
  async function load(base = floor) {
    if (!item.floor || base.status === 'done' || base.status === 'loading') return
    const request = ++loading.current
    update({ ...base, status: 'loading' })
    try {
      const page = base.page + 1
      const term = item.floor.term + (base.cursor ? '.' + base.cursor : '')
      const next = await api.discover('comments', term, page, source)
      if (request !== loading.current) return
      const seen = new Set(base.rows.map(commentKey))
      const rows = [...base.rows]
      for (const reply of next.threads || []) {
        const key = commentKey(reply)
        if (seen.has(key) || (reply.id && reply.id === item.id)) continue
        seen.add(key)
        rows.push(reply)
      }
      // A preview may cover the whole first page. A repeated continuation
      // or stationary cursor must not leave a permanent "more" action.
      const more =
        next.more &&
        page < 500 &&
        (rows.length > base.rows.length || (page === 1 && rows.length > 0)) &&
        (source !== 'NC' || (next.cursor && next.cursor !== base.cursor))
      update({ rows, page, cursor: next.cursor, status: more ? 'more' : 'done' })
    } catch {
      if (request === loading.current) update({ ...base, status: 'failed' })
    }
  }
  const reset = useEffectEvent(() => {
    loading.current++
    const fresh: ReplyPage = { rows: item.replies, page: 0, status: item.floor ? 'idle' : 'done' }
    if (opened && item.floor) void load(fresh)
    else update(fresh)
  })
  useEffect(() => {
    if (preview.current === item.replies) return
    preview.current = item.replies
    reset()
  }, [item.replies])
  function change(open: boolean) {
    toggle(open)
    if (open && floor.status === 'idle') void load()
  }
  return { opened, change, floor, load }
}

const CommentRow = memo(function Row({ item, en, dates, view, source, onAuthor, actions }: RowProps) {
  const menu = useItemMenu()
  const interaction = actions?.(item)
  const author = commentAuthor(source, item)
  const name = item.author || (en ? 'Anonymous' : '匿名')
  const { opened, change, floor, load } = useReplies(item, source)
  const count =
    floor.status === 'done' ? floor.rows.length : Math.max(item.floor?.count || 0, floor.rows.length)
  function visit(row: Element) {
    if (!author) return
    const avatar = row.querySelector<HTMLElement>(':scope > button.comment-avatar:enabled')
    const key = entityKey({ source: author.source, kind: 'user', id: author.id })
    onAuthor(author, avatar ? coverPosition(avatar, key) : undefined)
  }
  const key = commentKey(item)
  const replies = !!item.replies.length || !!item.floor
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
          {replies && <Choice icon={opened ? 'hideReplies' : 'showReplies'} click={() => {
            const thread = row.querySelector<HTMLDetailsElement>(':scope > .comment-content > .comment-thread')
            if (thread) thread.open = !thread.open
          }}>
            {opened ? (en ? 'Hide replies' : '收起回复') : (en ? 'Show replies' : '展开回复')}
          </Choice>}
        </>
      ))}
      <UserAvatar className="comment-avatar" src={item.avatar} name={name} en={en} view={view} />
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
          {interaction?.tools ?? (item.likes > 0 && (
            <span
              className="comment-likes"
              aria-label={en ? item.likes + ' likes' : item.likes + ' 人赞同'}
            >
              <Icon name={item.likedByMe ? "commentLiked" : "commentLike"} size={15} />
              {item.likes.toLocaleString(en ? 'en' : 'zh-CN')}
            </span>
          ))}
        </div>
        <RichText text={item.text} runs={item.runs} en={en} />
        {interaction?.below}
        {replies && (
          <details className="comment-thread" onToggle={(e) => change(e.currentTarget.open)}>
            <summary className="reply-toggle">
              <Icon name="showReplies" size={16} />
              {en ? 'Replies and quotes' : '回复与引用'}
              <span className="reply-count">{count.toLocaleString(en ? 'en' : 'zh-CN')}</span>
              <ChevronDown size={14} aria-hidden />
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
                  {floor.status === 'loading' && (
                    <div className="reply-footer" role="status">
                      <BusyIcon inline={false} />
                      {en ? 'Loading replies…' : '正在获取回复…'}
                    </div>
                  )}
                  {floor.status === 'done' && !floor.rows.length && (
                    <div className="reply-footer" role="status">
                      {en ? 'No public replies' : '暂无公开回复'}
                    </div>
                  )}
                  {floor.status === 'failed' && (
                    <div className="reply-footer">
                      <span role="status">{en ? 'Couldn’t load replies' : '回复加载失败'}</span>
                      <button className="pill" type="button" onClick={() => void load()}>
                        <Icon name="refresh" size={16} />
                        {en ? 'Retry' : '重试'}
                      </button>
                    </div>
                  )}
                  {floor.status === 'more' && (
                    <div className="reply-footer">
                      <button className="pill" type="button" onClick={() => void load()}>
                        <Icon name="moreReplies" size={16} />
                        {en ? 'More replies' : '更多回复'}
                      </button>
                    </div>
                  )}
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
  embeddedIn?: RefObject<HTMLElement | null>
}
export function Comments(props: Props) {
  return <ThreadList key={commentSource(props.track) + ':' + commentTerm(props.track, false)} {...props} />
}

function ThreadList({ track, en, close, pageSize, onAuthor, embeddedIn }: Props) {
  const embedded = !!embeddedIn
  const [avatar, view] = useState<Avatar>()
  const [hot, sort] = useState(false),
    [retry, refresh] = useState(0)
  // Commit the server page with its rows. A sign-in refresh can race a
  // short first page that has already started loading its continuation.
  const [loaded, set] = useState<CommentPage & { page: number; retry: number }>(),
    [failed, fail] = useState(false)
  const data = loaded?.retry === retry ? loaded : undefined
  const page = data?.page ?? 1
  const source = commentSource(track),
    term = commentTerm(track, hot)
  const { login, editor, actions, cloud, cancelReply, busy } = useCommentActions(
    data?.commentUnavailable || (data?.commentSource && data.commentSource !== source)
      ? undefined
      : source === 'NC'
        ? ncCommentTarget(term)
        : source === 'QQ'
          ? qqCommentTarget(term)
          : source === 'KG'
            ? kgCommentTarget(term)
            : undefined,
    en,
    () => refresh(n => n + 1),
    changed,
    term,
    source === 'QQ' || source === 'KG' ? source : 'NC'
  )
  const [batches, reveal] = useState(1)
  const batch = batchWindow(pageSize, batches, data?.threads?.length || data?.notes?.length || 0)
  const epoch = useRef(0)
  // Remember which page owns a thread. A reply on page N must not send the
  // listener back to page one or discard the other expanded discussions.
  const locations = useRef(new Map<string, { query: string; page: number }>())
  function changed(action: CommentOperation, item?: CommentEntry) {
    if (!item) {
      refresh(n => n + 1)
      return
    }
    if (action === 'reply') {
      const { query, page } = locations.current.get(commentKey(item)) ?? { query: term, page: 1 }
      const key = epoch.current
      void api.discover('comments', query, page, source, true).then((result) => {
        if (key !== epoch.current || result.commentSource && result.commentSource !== source) return
        const fresh = result.threads?.find(t => t.id === item.id)
        if (!fresh) return
        set(current => current && ({
          ...current,
          threads: current.threads?.map(t => t.id === item.id
            ? { ...t, replies: fresh.replies, floor: fresh.floor, replyCount: fresh.replyCount }
            : t)
        }))
      }).catch(() => {
        // Posting succeeded. A failed read-back must never invite a duplicate submission.
      })
      return
    }
    set(current => {
      if (!current?.threads) return current
      if (action === 'delete') return {
        ...current,
        total: current.total === undefined ? undefined : Math.max(0, current.total - 1),
        threads: current.threads.filter(t => t.id !== item.id)
      }
      const likedByMe = action === 'like'
      return {
        ...current,
        threads: current.threads.map(t => t.id === item.id
          ? { ...t, likedByMe, likes: Math.max(0, t.likes + (likedByMe ? 1 : -1)) }
          : t)
      }
    })
  }
  async function moreComments() {
    if (!data) return
    if (batch.pending) {
      reveal(batch.next)
      return
    }
    const key = epoch.current
    const query = term + (data.cursor ? '.' + data.cursor : '')
    const next = await api.discover('comments', query, page + 1, source)
    if (key !== epoch.current) return
    for (const row of next.threads || []) {
      const id = commentKey(row)
      if (!locations.current.has(id)) locations.current.set(id, { query, page: page + 1 })
    }
    set(current => {
      if (!current || current.retry !== retry || current.page !== page) return current
      const prev = current.threads || []
      const threads = appendPage(prev, next.threads || [], commentKey)
      const before = current.notes || [],
        notes = appendPage(before, next.notes || [], (n) => n)
      return {
        ...next,
        page: page + 1,
        retry,
        topics: current.topics,
        classifications: current.classifications,
        threads,
        notes,
        total: next.total ?? current.total,
        more:
          !!next.more &&
          (threads !== prev || notes !== before) &&
          (!next.cursor || next.cursor !== current.cursor)
      }
    })
    reveal(batch.next)
  }
  const dates = useMemo(() => commentTimeFormatter(en), [en])
  const cn = (a: string, b: string) => (en ? b : a)
  const dialog = useDialogFocus<HTMLElement>('comments')
  const title = 'kind' in track ? track.name : mediaTitle(track.title, en, track.video)
  const by = 'kind' in track ? track.by : track.artist
  const cover =
    'kind' in track ? (track.image ? 'light://art/tile-' + entityKey(track) : undefined) : track.cover
  useEffect(() => {
    let active = true
    locations.current.clear()
    reveal(1)
    fail(false)
    set(undefined)
    void api
      .discover('comments', term, 1, source, retry > 0)
      .then((r) => {
        if (!active) return
        for (const row of r.threads || []) locations.current.set(commentKey(row), { query: term, page: 1 })
        set({ ...r, page: 1, retry })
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
      if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
        e.preventDefault()
        if (avatar) view(undefined)
        else if (cancelReply) cancelReply()
        else if (!e.repeat) close()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [avatar, close, cancelReply])
  const panel = (
      <section
        ref={embedded ? undefined : dialog}
        tabIndex={embedded ? undefined : -1}
        role={embedded ? 'region' : 'dialog'}
        aria-modal={embedded ? undefined : true}
        aria-label={cn('评论', 'Comments')}
        className={'dialog comment-panel' + (embedded ? ' comment-panel-embedded' : '')}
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
          {cloud}
          {!embedded && (
            <Btn title={cn('关闭', 'Close')} click={close}>
              <Icon name="close" />
            </Btn>
          )}
        </div>
        <div className="comment-toolbar">
          <strong>{cn('评论', 'Comments')}</strong>
          {typeof data?.total === 'number' && <span>{data.total.toLocaleString(en ? 'en' : 'zh-CN')}</span>}
          <div className="grow" />
          {login}
          {canSortComments(source, commentKind(track)) && (
            <Segments
              label={cn('评论排序', 'Sort comments')}
              disabled={[!!busy, !!busy]}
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
        {editor}
        <ListViewport en={en} className="body" key={term} aria-live="polite" aria-busy={!data && !failed}>
          {!!data?.topics?.length && (
            <details className="comment-thread">
              <summary>
                {cn('评论热词', 'Popular words')} · {data.classifications?.join(' / ')}
              </summary>
              <p>{data.topics.join(' · ')}</p>
            </details>
          )}
          {failed || data?.commentUnavailable ? (
            <div className="comment-state">
              {data?.commentUnavailable === 'missingPlaylistId'
                ? cn('酷狗未提供可核验的歌单评论编号，暂时无法读取评论和数量。',
                    'Kugou did not provide a verified playlist comment ID. Comments and their count are unavailable.')
                : cn('评论暂时无法加载', 'Comments unavailable')}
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
                  key={r.id || i}
                  actions={actions}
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
            <LazyTail scrollRoot={embeddedIn ?? dialog} key={retry + ':' + page + ':' + batches} fill={batch.short} en={en} load={moreComments} />
          ) : !failed && !data?.more && (data?.threads?.length || data?.notes?.length) ? (
            <ListEnd en={en} kind="comments" />
          ) : null}
        </ListViewport>
      </section>
  )
  return embedded ? (
    <div className="comment-embedded">
      {panel}
      <AvatarViewer avatar={avatar} en={en} close={() => view(undefined)} />
    </div>
  ) : (
    <div
      className="backdrop comment-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      {panel}
      <AvatarViewer avatar={avatar} en={en} close={() => view(undefined)} />
    </div>
  )
}
