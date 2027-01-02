import { ListViewport } from '../../ui/ListViewport'
import type { CommentOperation } from '../../../../shared/sourceAccounts'
import { useCommentActions } from './CommentActions'
import { BusyIcon } from '../../ui/BusyIcon'
import { useOverflowHint } from '../../ui/Tooltip'
import { Icon } from '../../ui/Controls'
import { tileCover } from '../../../../shared/picture'
import { imageAction } from '../../ui/ResourceTools'
import { mediaTitle } from '../tracks/mediaTitle'
import { batchWindow } from '../../../../core/batches'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { appendPage } from '../../../../core/appendPage'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Clock3, Flame, ListFilter, MessageSquareText } from 'lucide-react'
import {
  commentTerm,
  commentTimeFormatter,
  commentSource,
  canSortComments,
  commentKind,
  ncCommentTarget,
  qqCommentTarget,
  kgCommentTarget,
  biliCommentTarget,
  type CommentEntry,
  type CommentPage,
  type CommentTarget
} from '../../../../shared/comments'
import { entityKey } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
import { api } from '../../audio/audio'
import { Btn } from '../../ui/Btn'
import { Segments } from '../../ui/Controls'
import { AvatarViewer, type Avatar } from '../catalogue/Gallery'
import { Choice, MenuButton, useDialogFocus } from '../../ui/Popups'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { type OpenAuthor, commentKey, CommentRow, RichText } from './CommentRow'
export { type OpenAuthor } from './CommentRow'

export type CommentOptions = Pick<import('../../../../shared/model').Prefs,
  'autoLoadNetworkPages' | 'commentInitialOrder' | 'commentPageSize'>
type Props = {
  onAuthor: OpenAuthor
  commentOptions: CommentOptions
  track: CommentTarget
  en: boolean
  close: () => void
  embeddedIn?: RefObject<HTMLElement | null>
}
export function Comments(props: Props) {
  return <ThreadList key={commentSource(props.track) + ':' + commentTerm(props.track, false)} {...props} />
}

function ThreadList({ track, en, close, commentOptions, onAuthor, embeddedIn }: Props) {
  const { commentPageSize: pageSize, autoLoadNetworkPages } = commentOptions
  const embedded = !!embeddedIn
  const [avatar, view] = useState<Avatar>()
  const sortable = canSortComments(commentSource(track), commentKind(track))
  // 仅在新讨论挂载时使用偏好，登录刷新、翻页和回复保留当时的排序。
  const [hot, sort] = useState(() => sortable && commentOptions.commentInitialOrder === 'hot'),
    [retry, refresh] = useState(0)
  // 页码与对应行一起提交。登录刷新可能与较短首页已发起的续载并发。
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
          : source === 'BI'
            ? biliCommentTarget(term)
            : undefined,
    en,
    () => refresh(n => n + 1),
    changed,
    term,
    source === 'QQ' || source === 'KG' || source === 'BI' ? source : 'NC'
  )
  const [batches, reveal] = useState(1)
  const batch = batchWindow(pageSize, batches, data?.threads?.length || data?.notes?.length || 0)
  const epoch = useRef(0)
  // 记录讨论所属页，回复后保留当前页和其他已展开的讨论。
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
        // 发布已成功，回读失败时不能引导重复提交。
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
  const byline = [by, sourceName(source), data?.commentSource && sourceName(data.commentSource)]
    .filter(Boolean).join(' · ')
  const titleHint = useOverflowHint(title)
  const bylineHint = useOverflowHint(byline)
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
            <h2 ref={titleHint}>{title}</h2>
            <p ref={bylineHint}>{byline}</p>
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
          {sortable && (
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
          {sortable && (
            <MenuButton title={cn('评论初始排序', 'Default comment order')}
              hint={cn('评论初始排序 · 下次打开讨论时生效', 'Default order for the next discussion')}
              content={(['latest', 'hot'] as const).map(order =>
                <Choice key={order} icon={order === 'latest' ? Clock3 : Flame} active={commentOptions.commentInitialOrder === order}
                  click={() => void api.send({type: 'settings', patch: {commentInitialOrder: order}})}>
                  {order === 'latest' ? cn('默认最新', 'Latest by default') : cn('默认热门', 'Top by default')}
                </Choice>)}>
              <ListFilter size={17} />
            </MenuButton>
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
                : data?.commentUnavailable === 'missingPage'
                  ? cn('来源未提供此条目的评论页，暂时无法读取评论和数量。',
                      'The provider has no comment page for this item. Comments and their count are unavailable.')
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
            <LazyTail scrollRoot={embeddedIn ?? dialog} key={retry + ':' + page + ':' + batches} fill={batch.short}
              auto={batch.pending || autoLoadNetworkPages} en={en} load={moreComments} />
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
