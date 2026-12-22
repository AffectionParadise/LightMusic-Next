import { useEffect, useRef, useState } from 'react'
import { qqCommentId, type CommentEntry, type NcCommentKind } from '../../../../shared/comments'
import type { CommentOperation, SourceAccount } from '../../../../shared/sourceAccounts'
import { ClearField } from '../../ui/Inputs'
import { askUser } from '../../ui/DecisionDialog'
import { AccountQr, accountError } from '../settings/SourceAccounts'

export function useCommentActions(
  targetResource: { kind: NcCommentKind; id: string } | undefined,
  en: boolean,
  reload: () => void,
  platform: 'NC' | 'QQ' | 'KG'
) {
  const song = targetResource?.id,
    kind = targetResource?.kind
  const [viewer, update] = useState<SourceAccount>()
  const [draft, edit] = useState(''),
    [message, show] = useState(''),
    [busy, wait] = useState(false)
  const [qr, setQr] = useState<string>()
  const [target, reply] = useState<CommentEntry>()
  const [liked, mark] = useState<boolean>()
  const input = useRef<HTMLDivElement>(null)
  const cn = (zh: string, english: string) => (en ? english : zh)
  useEffect(() => {
    edit('')
    reply(undefined)
    show('')
    mark(undefined)
    setQr(undefined)
    update(undefined)
    if (!song) return
    let current = true
    window.light
      .sourceAccount({ op: 'status' })
      .then((r) => {
        if (current) update(r.accounts.find((a) => a.source === platform && a.comments))
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [song, kind, platform])
  useEffect(() => {
    if (viewer?.phase !== 'pending') return
    let current = true
    const timer = setTimeout(() => {
      window.light
        .sourceAccount({ op: 'check', source: viewer.source, revision: viewer.revision })
        .then((r) => {
          if (!current) return
          const next = r.accounts.find((a) => a.source === viewer.source)
          if (next?.phase !== 'pending') setQr(undefined)
          update(next)
          show(accountError(r.error, en))
          if (next?.phase === 'active') reload()
        })
        .catch(() => {
          if (current) show(accountError('network', en))
        })
    }, 4500)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [viewer, en])
  useEffect(() => {
    if (!song || kind !== 'song' || viewer?.phase !== 'active' || !viewer.sync) return
    let active = true
    window.light
      .sourceAccount({ op: 'trackLike', song, source: viewer.source, revision: viewer.revision })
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
  async function connect() {
    wait(true)
    try {
      const result = await window.light.sourceAccount({
        op: viewer?.phase === 'pending' ? 'disconnect' : 'login',
        source,
        revision
      })
      setQr(result.qr)
      update(result.accounts.find((a) => a.source === source))
      show(accountError(result.error, en))
    } catch {
      show(accountError('network', en))
    } finally {
      wait(false)
    }
  }
  if (viewer.phase !== 'active')
    return {
      login: (
        <button type="button" className="pill" disabled={busy} onClick={() => void connect()}>
          {viewer.phase === 'pending'
            ? cn('取消登录', 'Cancel sign-in')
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
        qr && viewer.phase === 'pending' ? (
          <AccountQr qr={qr} en={en} />
        ) : (
          message && (
            <small className="comment-editor" role="status">
              {message}
            </small>
          )
        )
    }
  async function submit(action: CommentOperation, item?: CommentEntry) {
    if (busy || !song) return
    const posting = action === 'post' || action === 'reply'
    const content = posting ? draft.trim() : undefined
    if (posting && !content) return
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
      return
    wait(true)
    try {
      const result = await window.light.sourceAccount({
        op: 'comment',
        kind,
        source,
        revision,
        song,
        action,
        comment: item?.id,
        content
      })
      const fresh = result.accounts.find((a) => a.source === source)
      update(fresh)
      if (fresh?.revision !== revision) {
        edit('')
        reply(undefined)
      }
      if (result.error) {
        show(accountError(result.error, en))
        if (action === 'like' || action === 'unlike') reload()
        return
      }
      if (posting) {
        edit('')
        reply(undefined)
      }
      show(
        posting ? cn('已提交，请以平台审核结果为准', 'Submitted for review') : cn('操作已提交', 'Submitted')
      )
      reload()
    } catch {
      show(accountError('uncertain', en))
    } finally {
      wait(false)
    }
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
      const result = await window.light.sourceAccount({
        op: 'trackLike',
        song,
        source,
        revision,
        value: !liked
      })
      update(result.accounts.find((a) => a.source === source))
      if (result.liked !== undefined) mark(result.liked)
      show(accountError(result.error, en) || cn('已回读确认', 'Verified'))
    } catch {
      show(accountError('uncertain', en))
    } finally {
      wait(false)
    }
  }
  const send = () => void submit(target ? 'reply' : 'post', target)
  const editor = (
    <div className="comment-editor" ref={input}>
      <small>
        {viewer.name}
        {target && ' · ' + cn('回复 ', 'Replying to ') + target.author}
      </small>
      {liked !== undefined && (
        <button
          className="pill"
          type="button"
          disabled={busy}
          aria-pressed={liked}
          onClick={() => void toggle()}
        >
          {liked ? cn('取消云端喜欢', 'Unlike') : cn('云端喜欢', 'Like')}
        </button>
      )}
      {target && (
        <button type="button" className="pill" onClick={() => reply(undefined)}>
          {cn('取消回复', 'Cancel reply')}
        </button>
      )}
      <ClearField
        value={draft}
        maxLength={140}
        disabled={busy}
        change={edit}
        aria-label={cn('评论内容', 'Comment')}
        placeholder={cn('写评论…', 'Write a comment…')}
        clearLabel={cn('清空评论', 'Clear comment')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          }
        }}
      />
      <button type="button" className="pill primary" disabled={busy || !draft.trim()} onClick={send}>
        {cn('发布', 'Post')}
      </button>
      {message && <small role="status">{message}</small>}
    </div>
  )
  const actions = (item: CommentEntry) => {
    if (!item.id || !(source === 'QQ' ? qqCommentId : /^\d+$/).test(item.id)) return null
    const liked = item.likedByMe === true
    return (
      <div className="comment-actions">
        <button
          type="button"
          className="pill"
          disabled={busy}
          onClick={() => {
            reply(item)
            input.current?.querySelector('input')?.focus()
          }}
        >
          {cn('回复', 'Reply')}
        </button>
        {source !== 'KG' ? (
          <button
            type="button"
            className="pill"
            disabled={busy || (source === 'QQ' && item.likedByMe === undefined)}
            aria-pressed={liked}
            onClick={() => void submit(liked ? 'unlike' : 'like', item)}
          >
            {liked ? cn('取消赞', 'Unlike') : cn('赞', 'Like')}
          </button>
        ) : liked ? (
          <small>{cn('已赞', 'Liked')}</small>
        ) : null}
        {item.mine && (
          <button
            type="button"
            className="pill"
            disabled={busy}
            onClick={() => void submit('delete', item)}
          >
            {cn('删除', 'Delete')}
          </button>
        )}
      </div>
    )
  }
  return { editor, actions }
}
