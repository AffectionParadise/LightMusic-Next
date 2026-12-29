import { AvatarViewer, type Avatar } from './Gallery'
import type { CommentAuthor } from '../../../../shared/comments'
import { useState } from 'react'
import { entityKey } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
import { sourceIcon } from '../tracks/TrackBadges'
import fallback from '../../../../../resources/icon/brand/cover.svg'

export function ProfileAvatar({
  artKey,
  src,
  backup,
  name,
  en
}: {
  artKey?: string
  src?: string
  backup?: string
  name: string
  en: boolean
}) {
  const [failed, fail] = useState<string[]>([])
  const [avatar, view] = useState<Avatar>()
  const image = src && !failed.includes(src) ? src : backup && !failed.includes(backup) ? backup : undefined
  const open = () => {
    if (image) view({ src: image, name })
  }
  return (
    <>
      <img
        className="playlist-cover"
        data-entity-kind="user"
        data-entity-key={artKey}
        src={image || fallback}
        alt=""
        role={image ? 'button' : undefined}
        tabIndex={image ? 0 : undefined}
        aria-label={image ? (en ? 'View avatar · ' : '查看头像 · ') + name : undefined}
        aria-haspopup={image ? 'dialog' : undefined}
        draggable={false}
        onError={() => {
          if (image) fail((list) => [...list, image])
        }}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            open()
          }
        }}
      />
      <AvatarViewer avatar={avatar} en={en} close={() => view(undefined)} />
    </>
  )
}

export function CommentProfile({ author, en }: { author: CommentAuthor; en: boolean }) {
  const { source, name, avatar, local } = author
  if (!local) return null
  const when = local.timestamp
    ? new Date(local.timestamp).toLocaleString(en ? 'en-US' : 'zh-CN')
    : local.timeLabel
  return (
    <section className="playlist-summary artist-summary" aria-label={en ? 'User details' : '用户资料'}>
      <div className="playlist-data">
        <ProfileAvatar artKey={entityKey({ source, kind: 'user', id: author.id })} src={avatar} name={name} en={en} />
        <div className="playlist-caption">
          <span className="playlist-kind">{en ? 'User' : '用户'}</span>
          <span className="playlist-origin" style={sourceIcon(source)}>
            {sourceName(source)}
          </span>
          <span className="playlist-id">ID {author.id}</span>
        </div>
        <div className="playlist-name">
          <h2 data-tip={name}>{name}</h2>
        </div>
        <div className="playlist-meta">
          {local.playlist
            ? en ? 'Public creator details from this playlist.' : '仅展示这张歌单提供的创建者公开资料。'
            : en ? 'Only public information from this comment is available.' : '仅展示本条评论提供的公开资料。'}
        </div>
        {author.labels?.length ? (
          <div className="playlist-tags">
            {author.labels.map((label) => <span key={label}>{label}</span>)}
          </div>
        ) : null}
      </div>
      <article className="profile-comment">
        <h3>{local.playlist ? (en ? 'Public playlist' : '公开歌单') : (en ? 'Comment' : '评论')}</h3>
        {!local.playlist && (
          <span>
            {[when, local.location, local.likes ? local.likes + (en ? ' likes' : ' 人赞同') : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
        <p dir="auto">{local.text}</p>
      </article>
    </section>
  )
}
