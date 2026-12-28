import { ncCommentPrefixes } from '../../shared/comments'
import { numberId, type Parts, type CommentList } from './commentEntries'
import { ncEapi, ncWeapi } from '../integrations/neteaseApi'
import type { AccountClient } from '../integrations/sourceAccount'
import { obj, rowsOf } from '../media/remote'
import { get, type Row } from './catalogue'
import { type CommentPage } from './commentPage'

export async function ncCommentThreads(
  { id, kind, hot, page, offset, size, signal }: CommentPage,
  result: CommentList,
  ncFloor: RegExpExecArray | null,
  cursor?: string,
  client?: AccountClient
) {
  const prefix: Record<string, string> = ncCommentPrefixes
  const mlog = kind === 'video' && id.startsWith('mlog_')
  const clip = kind === 'video' && !/^\d+$/.test(id)
  const videoId = mlog
    ? String((await ncWeapi('mlog/video/convert/id', { mlogId: id.slice(5) }, signal)).data ?? '')
    : id.replace(/^clip_/, '')
  if (clip && !/^[\w-]{1,120}$/.test(videoId)) throw Error('id')
  const thread = clip ? 'R_VI_62_' + videoId : prefix[kind] + numberId(id)
  const fields = (t: Row): Parts => [
    obj(t.user).nickname,
    t.content,
    t.likedCount,
    [
      ...rowsOf(t.beReplied).filter(
        (v) => !ncFloor || String(v.beRepliedCommentId) !== ncFloor[1]
      ),
      ...rowsOf(obj(t.showFloorComment).comments).map((c) => ({
        ...c,
        beReplied: rowsOf(c.beReplied).filter(
          (v) => !t.commentId || String(v.beRepliedCommentId) !== String(t.commentId)
        )
      }))
    ]
  ]
  if (ncFloor) {
    if (cursor) throw Error('cursor')
    const reply = await ncWeapi('resource/comment/floor/get', {
      threadId: thread, parentCommentId: ncFloor[1], time: ncFloor[2] || -1, limit: 20
    }, signal, client)
    const data = obj(reply.data), parent = obj(data.ownerComment)
    // 续页省略 ownerComment，每条回复须绑定所请求的父评论。
    if ((!ncFloor[2] || data.ownerComment != null) && String(parent.commentId) !== ncFloor[1] ||
        (parent.threadId && parent.threadId !== thread))
      throw Error('mismatch')
    const next = /^\d{1,24}$/.test(String(data.time)) ? String(data.time) : undefined
    const seen = new Set([ncFloor[1]])
    if (!Array.isArray(data.comments)) throw Error('schema')
    const rows = rowsOf(data.comments).filter(row => {
      const key = String(row.commentId)
      if ((data.ownerComment == null || row.parentCommentId != null) && String(row.parentCommentId) !== ncFloor[1]) return false
      if (!/^\d{1,24}$/.test(key) || seen.has(key) || (row.threadId && row.threadId !== thread)) return false
      seen.add(key)
      return true
    })
    return result(rows, fields, !!data.hasMore && !!next && next !== ncFloor[2], data.totalCount, next)
  }
  // v2 的热门评论用偏移量，最新列表用时间戳。
  if (hot || page === 1 || cursor || client) {
    const r = await ncEapi(
      '/api/v2/resource/comments',
      {
        threadId: thread,
        showInner: true,
        pageNo: page,
        pageSize: size,
        cursor: hot ? 'normalHot#' + offset : cursor || '0',
        sortType: hot ? 2 : 3
      },
      signal,
      client?.fetch
    )
    if (r.code !== 200) throw Error('restricted')
    const data = obj(r.data)
    if (Array.isArray(data.comments)) {
      const next = !hot && /^\d{1,24}$/.test(String(data.cursor)) ? String(data.cursor) : undefined
      const more =
        next && next === cursor ? false : typeof data.hasMore === 'boolean' ? data.hasMore : undefined
      return result(data.comments, fields, more, data.totalCount, next)
    }
    if (cursor || client) throw Error('schema')
  }
  const r = await get(
    'https://music.163.com/api/v1/resource/comments/' + thread + '?limit=' + size + '&offset=' + offset,
    signal
  )
  if (r.code !== 200) throw Error('restricted')
  return result(
    hot ? r.hotComments : r.comments,
    fields,
    hot ? false : typeof r.more === 'boolean' ? r.more : undefined,
    r.total
  )
}
