import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../ui/Controls'
import { FieldClear } from '../../ui/Inputs'
import { UserAvatar } from '../../ui/UserAvatar'
import type { AccountView } from '../accounts/session'

type Props = {
  en: boolean
  busy: boolean
  viewer: AccountView
  drafts: Map<string, string>
  reply?: { id: string; author: string; close: () => void }
  submit: (content: string) => Promise<boolean>
}

const limit = 140

export function CommentComposer({ en, busy, viewer, drafts, reply, submit }: Props) {
  // A collapsed reply can unmount. Keep its draft only for this resource and account.
  const key = reply?.id ?? ''
  const [draft, edit] = useState(() => drafts.get(key) ?? '')
  const [sending, send] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const cn = (zh: string, english: string) => en ? english : zh
  const name = viewer.name || cn('我', 'Me')
  const label = reply ? cn('回复 @', 'Reply to @') + reply.author : cn('评论内容', 'Comment')
  const shortcut = navigator.platform.startsWith('Mac') ? '⌘ Enter' : 'Ctrl + Enter'
  useLayoutEffect(() => {
    if (key) input.current?.focus({ preventScroll: true })
  }, [key])
  function change(text: string) {
    edit(text)
    if (text) drafts.set(key, text)
    else drafts.delete(key)
  }
  async function publish() {
    if (busy || sending || !draft.trim()) return
    send(true)
    try {
      if (await submit(draft.trim())) change('')
    } finally {
      send(false)
    }
  }
  return (
    <div
      className="comment-composer"
      role="group"
      aria-label={reply ? cn('回复评论', 'Reply to comment') : cn('发表评论', 'Post a comment')}
      aria-busy={sending}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) {
          e.stopPropagation()
          return
        }
        if (e.key === 'Escape' && reply) {
          e.preventDefault()
          e.stopPropagation()
          if (!sending) reply.close()
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target === input.current) {
          e.preventDefault()
          e.stopPropagation()
          void publish()
        }
      }}
    >
      <div className="comment-writing">
        <textarea
          ref={input}
          rows={1}
          maxLength={limit}
          readOnly={sending}
          value={draft}
          placeholder={reply ? cn('写下你的回复…', 'Write a reply…') : cn('写下你的评论…', 'Write a comment…')}
          aria-label={label}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          onChange={(e) => change(e.currentTarget.value)}
        />
        <FieldClear
          visible={!!draft && !sending}
          label={reply ? cn('清空回复', 'Clear reply') : cn('清空评论', 'Clear comment')}
          onClear={() => {
            change('')
            input.current?.focus({ preventScroll: true })
          }}
        />
      </div>
      <div className="comment-compose-bar">
        {reply ? <Icon name="commentReply" size={15} /> :
          <UserAvatar className="comment-viewer" name={name} src={viewer.avatar} en={en} />}
        <span className="comment-identity" data-tip={reply ? label : name}>{reply ? label : name}</span>
        <span className="comment-limit" data-full={draft.length === limit || undefined}>{draft.length}/{limit}</span>
        {reply && (
          <button type="button" className="comment-tool" disabled={sending} onClick={reply.close}
            aria-label={cn('取消回复', 'Cancel reply')}>
            {cn('取消', 'Cancel')}
          </button>
        )}
        <button
          type="button"
          className="pill primary comment-send"
          disabled={busy || sending || !draft.trim()}
          data-tip={cn('发送', 'Send') + ' · ' + shortcut}
          onClick={() => void publish()}
        >
          <Icon name="commentSend" size={16} />
          {sending ? cn('发送中', 'Sending') : reply ? cn('发送', 'Send') : cn('发布', 'Post')}
        </button>
      </div>
    </div>
  )
}
