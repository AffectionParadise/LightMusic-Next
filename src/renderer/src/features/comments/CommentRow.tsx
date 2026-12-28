import { Choice } from '../../ui/Popups'
import { useCommentActions } from './CommentActions'
import { useItemMenu } from '../../ui/useItemMenu'
import { UserAvatar } from '../../ui/UserAvatar'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, MapPin } from 'lucide-react'
import {
  commentAuthor,
  type CommentAuthor,
  commentTimeFormatter,
  type CommentEntry,
  type CommentRun
} from '../../../../shared/comments'
import { entityKey } from '../../../../shared/model'
import { coverPosition, type CoverPosition } from '../../lib/entityMotion'
import { api } from '../../audio/audio'
import { type Avatar } from '../catalogue/Gallery'
import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import { Disclosure, DisclosureLabel } from '../../ui/Disclosure'

export function RichText({ text, runs, en }: { text: string; runs?: CommentRun[]; en: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [long, canExpand] = useState(false)
  const [expanded, expand] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      canExpand(el.scrollHeight > parseFloat(getComputedStyle(el).lineHeight) * 5 + 2)
    }
    // 首次绘制前给展开按钮留位，追加评论时不推走已定位的行。
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    return () => resize.disconnect()
  }, [text, runs])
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
export function commentKey(row: CommentEntry) {
  return row.id || JSON.stringify([row.author, row.timestamp, row.text])
}

type ReplyPage = {
  rows: CommentEntry[]
  page: number
  cursor?: string
  status: 'idle' | 'loading' | 'more' | 'failed' | 'done'
}

// 分页状态归父级，收起动画子树不丢弃已加载页，也不重复发起未完成请求。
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
      // 预览可能已覆盖整个首页，续页重复或游标停滞时移除更多入口。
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

export const CommentRow = memo(function Row({ item, en, dates, view, source, onAuthor, actions }: RowProps) {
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
