import type { CommentEntry } from '../../shared/comments'
import { avatarPicture } from '../../shared/picture'
import { clean, obj } from '../media/remote'
import type { Results, Row } from './catalogue'
import { miguCommentAuthor } from './miguAuthor'
import { richComment } from './richComment'

export type Parts = [unknown, unknown, unknown?, unknown?]
export type CommentList = (
  list: unknown,
  fn: (item: Row) => Parts,
  more?: boolean,
  count?: unknown,
  next?: string
) => Results

function timestamp(value: unknown) {
  if (typeof value === 'string' && /^\d{4}-\d{1,2}-\d{1,2}(?:[ T]\d\d:\d\d|$)/.test(value))
    value = Date.parse(value)
  const n = Number(value)
  if (Number.isFinite(n) && n > 0 && n < 100000000000000) return n < 1e11 ? n * 1000 : n
}
export function totalCount(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return
  return /^\d{1,15}$/.test(String(value)) ? Number(value) : undefined
}

// 单条顶层评论和整棵回复树共享数量预算，嵌套回复不能各自重新计数。
export function entry(
  [name, content, likes, replies]: Parts,
  data: Row,
  source?: string,
  depth = 0,
  budget = { left: 100 }
): CommentEntry | undefined {
  if (budget.left <= 0 || typeof content !== 'string') return
  const msg = richComment(content)
  if (!msg.text) return
  budget.left--
  const user = obj(data.user)
  const urls = (value: unknown) => {
    const list = obj(value).urls
    return Array.isArray(list) ? list.slice(0, 5) : []
  }
  const original = [
    ...urls(user.large_avatar_url),
    user.bigIcon,
    data.largeHeader,
    ...urls(user.medium_avatar_url),
    data.middleHeader
  ]
    .map(avatarPicture)
    .find(Boolean)
  const avatar =
    [
      user.avatarUrl,
      user.avatar,
      user.I,
      user.img,
      ...urls(user.thumb_avatar_url),
      data.smallHeader,
      data.icon,
      data.avatar,
      obj(data.member).avatar,
      data.avatarurl,
      data.user_pic,
      data.headurl,
      // 酷我已停用的 81 端口 CDN 缺少有效 HTTPS 证书。
      typeof data.u_pic === 'string'
        ? data.u_pic.replace(/^http:\/\/img1\.kwcdn\.kuwo\.cn:81\//i, 'https://img1.kuwo.cn/')
        : undefined
    ]
      .map(avatarPicture)
      .find(Boolean) || original
  const result: CommentEntry = {
    author: clean(name),
    id: clean(data.commentId ?? data.commentid ?? data.rpid_str ?? data.rpid ?? data.id) || undefined,
    userId:
      clean(
        data.encrypt_uin ??
          data.third_id ??
          user.ID ??
          data.userId ??
          user.userId ??
          user.id ??
          data.uid ??
          data.userid ??
          data.mid_str ??
          data.mid ??
          obj(data.member).mid ??
          user.user_id ??
          data.user_id ??
          data.u_id
      ) || undefined,
    score: totalCount(data.newAlbumScore),
    avatar,
    avatarOriginal: original !== avatar ? original : undefined,
    ...msg,
    likes: totalCount(likes) ?? 0,
    ...(source === 'QQ' && data.mine === true ? { mine: true } : {}),
    ...((source === 'NC' || source === 'QQ') && typeof data.liked === 'boolean'
      ? { likedByMe: data.liked }
      : {}),
    ...(source === 'BI' && (data.action === 0 || data.action === 1)
      ? { likedByMe: Number(data.action) === 1 }
      : {}),
    ...(data.showFloorComment ? { replyCount: totalCount(obj(data.showFloorComment).replyCount) } : {}),
    replies: [],
    timeLabel: clean(data.timeLabel) || undefined,
    timestamp: timestamp(
      data.time ??
        data.ctime ??
        data.time_created ??
        data.commentTime ??
        data.replyTime ??
        data.createAt ??
        data.create_time ??
        data.createTime ??
        data.createdAt ??
        data.addtime
    ),
    location:
      clean(obj(data.ipLocation).location || data.ip_location || data.location || data.ip_label) ||
      undefined
  }
  if (source === 'MG') miguCommentAuthor(result, user)
  if (depth < 5 && Array.isArray(replies)) {
    for (const raw of replies.slice(0, 100)) {
      if (!budget.left) break
      const r = obj(raw),
        user = obj(r.user)
      const child = entry(
        [
          obj(r.member).uname ||
            r.user_name ||
            r.username ||
            r.uname ||
            r.u_name ||
            r.nickname ||
            r.nick ||
            user.nickname ||
            user.nickName ||
            user.NN,
          r.replyInfo ||
            r.comment_content ||
            obj(r.content).message ||
            r.content ||
            r.msg ||
            r.commentInfo ||
            r.subcommentcontent,
          r.likedCount ??
            r.likes ??
            obj(r.like).likenum ??
            r.like ??
            r.like_num ??
            r.like_count ??
            r.praisenum ??
            obj(r.opNumItem).thumbNum,
          r.replies || r.subcomments || r.reply_list || r.replyComments || r.beReplied || r.replys
        ],
        r,
        source,
        depth + 1,
        budget
      )
      if (child) result.replies.push(child)
    }
  }
  return result
}

export function note(c: CommentEntry): string {
  return (
    (c.author ? c.author + ' · ' : '') +
    c.text +
    (c.likes ? '  ♡ ' + c.likes : '') +
    c.replies.map((r) => '\n↳ ' + note(r)).join('')
  )
}

export const numberId = (id: unknown) => {
  if (!/^\d{1,120}$/.test(String(id))) throw Error('id')
  return String(id)
}
