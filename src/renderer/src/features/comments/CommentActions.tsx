import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { qqCommentId, type CommentEntry, type NcCommentKind } from '../../../../shared/comments'
import type { CommentOperation } from '../../../../shared/sourceAccounts'
import { Cloud, CloudCheck } from 'lucide-react'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { Disclosure } from '../../ui/Disclosure'
import { CommentComposer } from './CommentComposer'
import { askUser } from '../../ui/DecisionDialog'
import { accountError, currentSession, requestAccount, useAccounts } from '../accounts/session'
import { AccountQr } from '../accounts/AccountQr'

export function useCommentActions(
  targetResource: { kind: NcCommentKind; id: string } | undefined,
  en: boolean,
  reload: () => void,
  changed: (action: CommentOperation, item?: CommentEntry) => void,
  term: string,
  platform: 'NC' | 'QQ' | 'KG'
) {
  const song = targetResource?.id,
    kind = targetResource?.kind
  const viewer = useAccounts(!!song)?.find((a) => a.source === platform && a.comments)
  const qr = viewer?.login?.qr
  const refresh = useEffectEvent(reload)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const loginMessage = viewer?.officialLogin === 'pending'
    ? viewer.source === 'QQ'
      ? cn('请在 QQ 音乐窗口完成登录。', 'Finish signing in on the QQ Music website.')
      : cn('请在网易云窗口完成登录。', 'Finish signing in on the NetEase website.')
    : viewer?.login?.expired
      ? cn('二维码已失效。', 'QR code expired.')
      : accountError(viewer?.login?.error, en) || (viewer?.confirmedQr
        ? cn('手机已确认，等待读取账号。', 'Confirmed on your phone. Waiting for account details.')
        : '')
  const [message, show] = useState(''),
    [busy, wait] = useState(false)
  const writing = useRef(false)
  const signInRequest = useRef(0)
  const [pendingVote, voteFor] = useState<string>()
  const [target, reply] = useState<{ id: string; button: HTMLButtonElement }>()
  const [notice, feedback] = useState<{ id: string; text: string }>()
  const [liked, mark] = useState<boolean>()
  // ThreadList is already keyed by resource. A sort without write support
  // (Kugou Top) must not discard the draft for the writable Latest view.
  const session = viewer ? [platform, viewer.revision, viewer.phase].join(':') : ''
  const drafts = useMemo(() => new Map<string, string>(), [session])
  useEffect(() => {
    reply(undefined)
    feedback(undefined)
  }, [session, term])
  useEffect(() => {
    show('')
    feedback(undefined)
  }, [session, en])
  const previousSession = useRef(session)
  useEffect(() => {
    if (previousSession.current && previousSession.current !== session && song) refresh()
    previousSession.current = session
    mark(undefined)
  }, [session, song])
  useEffect(() => {
    if (!song || kind !== 'song' || viewer?.phase !== 'active' || !viewer.sync) return
    let active = true
    requestAccount({ op: 'trackLike', song, source: viewer.source, revision: viewer.revision })
      .then((result) => {
        if (active) mark(result.liked)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [song, kind, viewer?.source, viewer?.phase, viewer?.revision, viewer?.sync])
  if (!song || !viewer || viewer.source !== platform) return {}
  const { source, revision } = viewer
  const official = viewer.officialLogin === 'offered'
  async function connect(refreshCode = false) {
    const id = ++signInRequest.current
    wait(true)
    try {
      const result = await requestAccount(
        official
          ? { op: 'login', source, revision, official: true }
          : {
              op: refreshCode ? 'refreshQr' : viewer?.phase === 'pending' ? 'disconnect' : 'login',
              source,
              revision
            }
      )
      if (id === signInRequest.current) show(accountError(result.error, en))
    } catch {
      if (id === signInRequest.current) show(accountError('network', en))
    } finally {
      if (id === signInRequest.current) wait(false)
    }
  }
  if (viewer.restoring) {
    const message = viewer.restoreBlocked
      ? cn('请在音源设置中检查登录。', 'Check sign-in in source settings.')
      : viewer.retryAt
        ? cn('暂时无法恢复，将自动重试', 'Could not restore sign-in. Will retry automatically.')
        : cn('正在恢复登录…', 'Restoring sign-in…')
    return { login: <small role="status">{message}</small> }
  }
  if (viewer.phase !== 'active')
    return {
      login: (
        <button type="button" className="pill" disabled={busy && !viewer.issuingQr} onClick={() => void connect()}>
          {viewer.phase === 'pending'
            ? cn('取消登录', 'Cancel sign-in')
            : official
              ? cn('在官网登录', 'Sign in on website')
              : viewer.login?.expired || viewer.login?.error === 'qrInterrupted'
                ? cn('刷新二维码', 'Refresh QR code')
                : cn(
                    source === 'KG'
                      ? '登录酷狗音乐后评论'
                      : source === 'QQ'
                        ? '登录 QQ 音乐后评论'
                        : '登录网易云后评论',
                    'Sign in to comment'
                  )}
        </button>
      ),
      editor:
        (qr || viewer.issuingQr) && viewer.phase === 'pending' ? (
          <AccountQr account={viewer} en={en} busy={busy || !!viewer.issuingQr} refresh={() => void connect(true)} />
        ) : (
          (loginMessage || message) && (
            <small className="comment-editor" role="status">
              {loginMessage || message}
            </small>
          )
        )
    }
  function cancelReply() {
    target?.button.focus({ preventScroll: true })
    reply(undefined)
  }
  async function submit(action: CommentOperation, item?: CommentEntry, content?: string) {
    if (busy || writing.current || !song) return false
    if (
      action === 'delete' &&
      (await askUser({
        kind: 'remove',
        title: cn('删除这条评论？', 'Delete this comment?'),
        description: item?.text.slice(0, 140) || '',
        confirm: cn('删除', 'Delete'),
        danger: true
      })) !== 'confirm'
    )
      return false
    // React can batch two activations before the disabled state is painted.
    writing.current = true
    wait(true)
    if (action === 'like' || action === 'unlike') voteFor(item?.id)
    show('')
    feedback(undefined)
    try {
      const result = await requestAccount({
        op: 'comment',
        kind,
        source,
        revision,
        song,
        action,
        comment: item?.id,
        content
      })
      if (!currentSession({ source, revision })) return false
      if (result.error) {
        report(accountError(result.error, en), item)
        return false
      }
      if (action === 'post' || action === 'reply') {
        report(cn('已提交，请以平台审核结果为准', 'Submitted for review'), item)
        if (item) cancelReply()
        else reply(undefined)
      } else if (action === 'delete') {
        if (target?.id === item?.id) reply(undefined)
        if (item?.id) drafts.delete(item.id)
        show(cn('已删除评论', 'Comment deleted'))
      }
      changed(action, item)
      return true
    } catch {
      if (currentSession({ source, revision })) report(accountError('uncertain', en), item)
      return false
    } finally {
      writing.current = false
      voteFor(undefined)
      wait(false)
    }
  }
  function report(text: string, item?: CommentEntry) {
    if (item?.id) feedback({ id: item.id, text })
    else show(text)
  }
  async function toggle() {
    if (!song || kind !== 'song' || busy || liked === undefined) return
    const label =
      source === 'QQ'
        ? liked
          ? cn('去官网取消喜欢', 'Unlike on QQ Music')
          : cn('去官网喜欢', 'Like on QQ Music')
        : liked
          ? cn('取消云端喜欢', 'Unlike')
          : cn('添加到云端喜欢', 'Like')
    const answer = await askUser({
      kind: 'remove',
      title: label,
      description:
        (source === 'KG'
          ? cn('酷狗音乐 · ', 'Kugou · ')
          : source === 'QQ'
            ? cn('QQ 音乐 · ', 'QQ Music · ')
            : cn('网易云音乐 · ', 'NetEase Music · ')) +
        viewer?.name +
        (source === 'QQ'
          ? cn(
              '。请在官网操作后关闭窗口，轻音将回读确认。',
              ' · Make the change on QQ Music, then close its window to verify.'
            )
          : ''),
      confirm: label
    })
    if (answer !== 'confirm') return
    wait(true)
    try {
      const result = await requestAccount({
        op: 'trackLike',
        song,
        source,
        revision,
        value: !liked
      })
      if (result.liked !== undefined) mark(result.liked)
      show(accountError(result.error, en) || cn('已回读确认', 'Verified'))
    } catch {
      show(accountError('uncertain', en))
    } finally {
      wait(false)
    }
  }
  const cloudLabel = liked ? cn('取消云端喜欢', 'Unlike in cloud') : cn('云端喜欢', 'Like in cloud')
  const cloud = liked !== undefined && (
    <button
      className="pill comment-cloud"
      type="button"
      disabled={busy}
      aria-pressed={liked}
      aria-label={cloudLabel}
      data-tip={cloudLabel + ' · ' + cn('当前歌曲', 'Current song')}
      onClick={() => void toggle()}
    >
      {liked ? <CloudCheck size={17} aria-hidden /> : <Cloud size={17} aria-hidden />}
      <span>{cloudLabel}</span>
    </button>
  )
  const editor = (
    <div className="comment-editor">
      <CommentComposer
        key={session}
        en={en}
        busy={busy}
        drafts={drafts}
        viewer={viewer}
        submit={(content) => submit('post', undefined, content)}
      />
      {message && <small role="status">{message}</small>}
    </div>
  )
  const actions = (item: CommentEntry) => {
    const id = item.id
    if (!id || !(source === 'QQ' ? qqCommentId : /^[1-9]\d{0,22}$/).test(id)) return
    const pressed = item.likedByMe === true
    const readOnly = source === 'KG' || (source === 'QQ' && item.likedByMe === undefined)
    const vote = pressed ? cn('取消点赞', 'Unlike') : cn('点赞', 'Like')
    const count = item.likes.toLocaleString(en ? 'en' : 'zh-CN')
    const hint = source === 'KG'
      ? cn('酷狗音乐仅支持查看点赞状态', 'Likes are read-only on Kugou')
      : readOnly ? cn('QQ 音乐未返回点赞状态', 'Like status unavailable on QQ Music') : vote
    const open = target?.id === id
    const author = item.author || cn('匿名用户', 'Anonymous')
    return {
      tools: (
        <div className="comment-actions">
          {item.mine && (
            <button
              type="button"
              className="comment-tool comment-delete"
              aria-disabled={busy}
              aria-label={cn('删除评论', 'Delete comment')}
              data-tip={cn('删除评论', 'Delete comment')}
              onClick={() => void submit('delete', item)}
            >
              <Icon name="commentDelete" size={17} />
            </button>
          )}
          <button
            type="button"
            className="comment-tool comment-reply"
            aria-disabled={busy}
            aria-expanded={open}
            onClick={(e) => {
              if (busy) return
              feedback(undefined)
              if (open) cancelReply()
              else reply({ id, button: e.currentTarget })
            }}
          >
            <Icon name="commentReply" size={16} />
            {cn('回复', 'Reply')}
          </button>
          <button
            type="button"
            className="comment-tool comment-heart"
            disabled={readOnly}
            aria-disabled={busy || readOnly}
            aria-busy={pendingVote === id}
            data-read-only={readOnly || undefined}
            aria-pressed={readOnly && item.likedByMe === undefined ? undefined : pressed}
            aria-label={(readOnly ? hint : vote) + ' · ' + count + cn(' 人赞同', ' likes')}
            data-tip={hint}
            onClick={() => void submit(pressed ? 'unlike' : 'like', item)}
          >
            {pendingVote === id ? <BusyIcon size={18} inline={false} /> :
              <Icon name={pressed ? 'commentLiked' : 'commentLike'} size={18} />}
            {item.likes > 0 && count}
          </button>
        </div>
      ),
      below: (
        <>
          <Disclosure>
            {open && (
              <CommentComposer
                key={session + ':' + id}
                viewer={viewer}
                en={en}
                busy={busy}
                drafts={drafts}
                reply={{ id, author, close: cancelReply }}
                submit={(content) => submit('reply', item, content)}
              />
            )}
          </Disclosure>
          {notice?.id === id && <small className="comment-notice" role="status">{notice.text}</small>}
        </>
      )
    }
  }
  return { editor, actions, cloud, busy, cancelReply: target && !busy ? cancelReply : undefined }
}
