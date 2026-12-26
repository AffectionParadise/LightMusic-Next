import { canSortComments, commentKinds, ncCommentPrefixes, type CommentEntry } from '../../shared/comments'
import { parseForum } from './forum'
import { kgCommentPage } from '../integrations/kgComments'
import { kugouSession } from '../integrations/kgSession'
import { kgCatalogue } from './kgCatalogue'
import { commentPlaylistId, MissingKugouCommentId, playlistCommentCode, verifyPlaylistComments } from './kgCollections'
import { fiveSingComments } from '../integrations/fiveSingApi'
import { ncEapi, ncWeapi } from '../integrations/neteaseApi'
import type { AccountClient } from '../integrations/sourceAccount'
import { body, field, obj, rowsOf, clean, responseBytes, json } from '../media/remote'
import { avatarPicture } from '../../shared/picture'
import { get, qqRequest, type Results, type Row } from './catalogue'
import { musicRpc, rememberComment } from '../integrations/qqAccount'
import { qqDetail } from './qqTracks'
import { miguCommentAuthor } from './miguAuthor'
import { miguInfo } from '../media/mediaSources'
import { richComment } from './richComment'
import { biliComments } from './biliComments'

type Parts = [unknown, unknown, unknown?, unknown?]
function timestamp(value: unknown) {
  if (typeof value === 'string' && /^\d{4}-\d{1,2}-\d{1,2}(?:[ T]\d\d:\d\d|$)/.test(value))
    value = Date.parse(value)
  const n = Number(value)
  if (Number.isFinite(n) && n > 0 && n < 100000000000000) return n < 1e11 ? n * 1000 : n
}
function totalCount(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return
  return /^\d{1,15}$/.test(String(value)) ? Number(value) : undefined
}
function entry(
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
      // The retired Kuwo CDN on port 81 has no valid HTTPS certificate.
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
    ...((source === 'NC' || source === 'QQ') && typeof data.liked === 'boolean' ? { likedByMe: data.liked } : {}),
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
function note(c: CommentEntry): string {
  return (
    (c.author ? c.author + ' · ' : '') +
    c.text +
    (c.likes ? '  ♡ ' + c.likes : '') +
    c.replies.map((r) => '\n↳ ' + note(r)).join('')
  )
}
const numberId = (id: unknown) => {
  if (!/^\d{1,120}$/.test(String(id))) throw Error('id')
  return String(id)
}
// Use a separate cursor for a QQ session that started on the RPC fallback.
// Never merge a page or a count from the H5 feed into that session.
export async function qqCommentPage(
  id: string,
  page: number,
  hot: boolean,
  signal: AbortSignal,
  cursor?: string,
  client?: AccountClient
) {
  numberId(id)
  const request = client
    ? (module: string, method: string, param: Row) => musicRpc(client, module, method, param, signal)
    : qqRequest
  const data = await request(
    'music.globalComment.CommentRead',
    hot ? 'GetHotCommentList' : 'GetNewCommentList',
    {
      BizType: 1,
      BizId: id,
      PageSize: 15,
      PageNum: page - 1,
      LastCommentSeqNo: cursor?.slice(3) || '',
      PicEnable: 1,
      ...(hot ? { HotType: 1, WithAirborne: 0 } : { HashTagID: '', SelfSeeEnable: 1, AudioEnable: 1 })
    },
    signal
  )
  if (Number(data.SubCode) || Number(data.NoCopyRight) || Number(data.IsBlacked)) throw Error('restricted')
  const list = obj(data.CommentList)
  if (!Array.isArray(list.Comments)) throw Error('schema')
  const seen = new Set<string>()
  const rows = rowsOf(list.Comments).slice(0, 30)
  const threads = rows.flatMap((row) => {
    const key = clean(row.CmId)
    if (!key || seen.has(key) || Number(row.IsBlocked)) return []
    seen.add(key)
    if (client) rememberComment(client, key, { id, page, hot, cursor })
    return (
      entry([row.Nick, row.Content, row.PraiseNum], {
        commentId: key,
        avatar: row.Avatar,
        encrypt_uin: row.EncryptUin,
        time: row.PubTime,
        mine: !!client && Number(row.IsSelf) === 1,
        liked: client && [0, 1, false, true].includes(row.IsPraised as number) ? !!row.IsPraised : undefined
      }, 'QQ') || []
    )
  })
  const seq = clean(rows.at(-1)?.SeqNo)
  const more =
    Number(list.HasMore) === 1 &&
    threads.length > 0 &&
    page < 500 &&
    (!Number(data.MaxShowPageNum) || page < Number(data.MaxShowPageNum)) &&
    /^\d{0,21}$/.test(seq) &&
    (!seq || seq !== cursor?.slice(3))
  return {
    items: [],
    songs: [],
    threads,
    notes: threads.map(note),
    more,
    cursor: more ? String(page + 1).padStart(3, '0') + seq : undefined,
    total: totalCount(list.Total)
  }
}
export async function comments(
  source: string,
  term: string,
  page: number,
  signal: AbortSignal,
  client?: AccountClient
): Promise<Results> {
  try {
    return await readComments(source, term, page, signal, client)
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof MissingKugouCommentId)
      return { items: [], songs: [], more: false, commentUnavailable: 'missingPlaylistId' }
    throw error
  }
}
async function readComments(
  source: string,
  term: string,
  page: number,
  signal: AbortSignal,
  client?: AccountClient
): Promise<Results> {
  const pool = 'fc4be23b4e972707f36b8a828a93ba8a'
  const floor = source === 'KG' && /^floor\.([1-9]\d{0,19})\.([1-9]\d{0,19})\.([1-9]\d{0,15})$/.exec(term)
  if (floor) {
    const [, childrenid, tid, mixsongid] = floor
    const data = await kgCatalogue(
      '/mcomment/v1/hot_replylist',
      signal,
      {
        childrenid,
        tid,
        mixsongid,
        code: pool,
        p: String(page),
        pagesize: '20',
        need_show_image: '1',
        show_classify: '1',
        show_hotword_list: '1'
      },
      {}
    )
    if (String(data.tid) !== tid || String(data.childrenid) !== childrenid || !Array.isArray(data.list))
      throw Error('schema id')
    const threads = rowsOf(data.list)
      .slice(0, 20)
      .flatMap((t) => {
        if (
          String(t.tid) !== tid ||
          (t.special_child_id != null && String(t.special_child_id) !== childrenid)
        )
          return []
        const row = entry([t.user_name, t.content, obj(t.like).likenum, t.replys], t)
        return row ? [row] : []
      })
    return {
      threads,
      items: [],
      songs: [],
      more: page < 500 && threads.length > 0 && data.list.length === 20
    }
  }
  const ncFloor = source === 'NC' ? /\.floor\.([1-9]\d{0,23})(?:\.(\d{1,24}))?$/.exec(term) : null
  if (ncFloor) {
    if ((page === 1) === !!ncFloor[2]) throw Error('cursor')
    term = term.slice(0, ncFloor.index)
  }
  const match =
    /^(?:(hot|new)\.(song|playlist|rank|album|video|radio|program)\.)?([\w-]{1,120})(?:~([a-f0-9]{32}))?(?:\.(\d{1,24}))?$/i.exec(
      term
    )
  if (!match) throw Error('id')
  const [, order, kind = 'song', id, hash, cursor] = match,
    hot = order === 'hot'
  if (
    (cursor && !(source === 'QQ' && kind === 'song' && page > 1 && cursor.startsWith(String(page).padStart(3, '0'))) &&
      (page === 1 || (source !== 'BI' && (!['NC', 'MG', 'HF'].includes(source) || hot)))) ||
    (hash && source !== 'KG') ||
    !Object.hasOwn(commentKinds, source) ||
    !commentKinds[source].includes(kind) ||
    (hot && !canSortComments(source, kind))
  )
    throw Error('source')
  const size =
    source === 'QQ' && !hot ? 25 : source === 'BI' ? 20 : source === 'FS' && kind === 'video' ? 10 : 30
  const offset = (page - 1) * size
  const query = (url: string) => get(url, signal)
  const finish = (threads: CommentEntry[], more: boolean, total?: number, cursor?: string): Results => ({
    items: [],
    songs: [],
    threads,
    notes: threads.map(note),
    total,
    more: page < 500 && more && !!threads.length,
    cursor
  })
  const result = (
    list: unknown,
    fn: (item: Row) => Parts,
    more?: boolean,
    count?: unknown,
    next?: string
  ): Results => {
    if (!Array.isArray(list)) throw Error('schema')
    const reported = totalCount(count)
    // Some providers send a placeholder zero alongside actual comments.
    const total = reported === 0 && (list.length > 0 || more) ? undefined : reported
    const threads = rowsOf(list.slice(0, 100))
      .map((r) => entry(fn(r), r, source))
      .filter((x): x is CommentEntry => !!x)
    // Bind the floor to the actual NetEase resource, including embedded
    // players, without inheriting the outer list's pagination cursor.
    if (source === 'NC' && !ncFloor) {
      for (const row of threads) {
        if (row.replyCount && row.id && /^[1-9]\d{0,23}$/.test(row.id)) {
          row.floor = { term: [hot ? 'hot' : 'new', kind, id, 'floor', row.id].join('.'), count: row.replyCount }
        }
      }
    }
    return finish(
      threads,
      more ?? (total !== undefined ? page * size < total : list.length >= size),
      total,
      next
    )
  }
  switch (source) {
    case 'NC': {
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
        // Continuations omit ownerComment. Every such reply must bind to the requested parent.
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
      // v2 uses an offset cursor for top comments and a timestamp for the latest list.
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
      const r = await query(
        'https://music.163.com/api/v1/resource/comments/' + thread + '?limit=' + size + '&offset=' + offset
      )
      if (r.code !== 200) throw Error('restricted')
      return result(
        hot ? r.hotComments : r.comments,
        fields,
        hot ? false : typeof r.more === 'boolean' ? r.more : undefined,
        r.total
      )
    }
    case 'KW': {
      const digest = kind === 'song' ? 15 : kind === 'playlist' ? 8 : kind === 'video' ? 7 : 2
      const referer = { 15: 'play_detail', 7: 'mvplay', 8: 'playlist_detail', 2: 'rankList' }[digest]
      const url =
        'https://comment.kuwo.cn/com.s?digest=' +
        digest +
        '&sid=' +
        numberId(id) +
        '&type=' +
        (hot ? 'get_rec_comment' : 'get_comment') +
        '&f=web&page=' +
        page +
        '&rows=' +
        size +
        '&uid=0&prod=newWeb&httpsStatus=1'
      const response = await fetch(url, {
        signal,
        redirect: 'error',
        credentials: 'omit',
        headers: { Referer: 'https://kuwo.cn/' + referer + '/' + id }
      })
      const r = obj(json((await responseBytes(response)).toString('utf8')))
      // An empty response without a count does not confirm zero comments.
      if ('data' in r || (r.rows == null && Number(r.total) === 0)) return finish([], false, totalCount(r.total))
      return result(r.rows, (t) => [t.u_name, t.msg, t.like_num, [t.reply]], undefined, r.total)
    }
    case 'KG': {
      let r: Row
      const paging = { p: String(page), pagesize: String(size) }
      if (client && !hot && (kind === 'song' || kind === 'album' || kind === 'playlist')) {
        r = await kgCommentPage(client, kind, id, page, signal)
      } else if (kind === 'song') {
        const ext = hash || id
        if (!/^[a-f0-9]{32}$/i.test(ext)) throw Error('id')
        r = await kgCatalogue(hot ? '/r/v1/rank/topliked' : '/r/v1/rank/newest', signal, {
          ...paging,
          clienttoken: '0',
          code: pool,
          kugouid: '0',
          extdata: ext,
          mixsongid: hash ? numberId(id) : '0',
          ver: '10'
        })
      } else {
        const childrenid = kind === 'playlist' ? await commentPlaylistId(id, signal) : numberId(id)
        r = await kgCatalogue('/m.comment.service/v1/cmtlist', signal, {
          ...paging,
          childrenid,
          need_show_image: '1',
          show_classify: '1',
          show_hotword_list: '1',
          ...(kind === 'playlist'
            ? { code: playlistCommentCode, content_type: '0', tag: '5' }
            : { code: '94f1792ced1df89aa68a7939eaf2efca' })
        })
        if (kind === 'playlist') verifyPlaylistComments(r, childrenid)
      }
      const weighted = hot && kind !== 'song'
      const list = weighted ? rowsOf(r.weightList) : r.list
      const out = result(
        weighted ? rowsOf(list).slice(offset, offset + size) : (list ?? []),
        (t) => [t.user_name, t.content, obj(t.like).likenum, t.replys],
        undefined,
        weighted ? rowsOf(list).length : r.count
      )
      if (client && !hot) {
        const session = kugouSession(client)
        const map = new Map(rowsOf(list).map((t) => [String(t.id), t]))
        for (const thread of out.threads ?? []) {
          const row = map.get(thread.id ?? '')
          if (!row) continue
          thread.mine = String(row.user_id) === session.userid
          const liked = obj(row.like).haslike
          if (typeof liked === 'boolean') thread.likedByMe = liked
        }
      }
      if (kind === 'song' && hash && /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id))) {
        const byId = new Map(
          rowsOf(list)
            .slice(0, 100)
            .map((t) => [String(t.id), t])
        )
        for (const thread of out.threads || []) {
          const row = byId.get(thread.id || '')
          const count = totalCount(row?.reply_num)
          if (
            count &&
            count > thread.replies.length &&
            /^[1-9]\d{0,19}$/.test(String(row?.special_child_id)) &&
            /^[1-9]\d{0,19}$/.test(thread.id || '')
          )
            thread.floor = { term: ['floor', row!.special_child_id, thread.id, id].join('.'), count }
        }
        if (hot && page === 1) {
          const detail = await kgCatalogue(
            '/commentmain/v1/cmtlist',
            AbortSignal.any([signal, AbortSignal.timeout(2000)]),
            {
              code: pool,
              mixsongid: id,
              tag: '5',
              p: '1',
              pagesize: '5',
              ver: '10',
              reply_version: '3',
              extdata: hash,
              show_classify: '1',
              is_show_hot_word: '1'
            }
          ).catch(() => undefined)
          signal.throwIfAborted()
          if (detail) {
            out.topics = rowsOf(detail.hot_word_list)
              .map((t) => clean(t.content).slice(0, 50))
              .filter(Boolean)
              .slice(0, 20)
            out.classifications = rowsOf(detail.classify_list)
              .map((t) => clean(t.label).slice(0, 50))
              .filter(Boolean)
              .slice(0, 10)
          }
        }
      }
      return out
    }
    case 'QQ': {
      const type =
        kind === 'song' ? 1 : kind === 'album' ? 2 : kind === 'playlist' ? 3 : kind === 'video' ? 5 : 4
      const key =
        kind === 'album' && !/^\d+$/.test(id)
          ? numberId(
              field(
                await query(
                  'https://c.y.qq.com/v8/fcg-bin/musicmall.fcg?_=1689937314930&cv=4747474&ct=24&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=1&uin=0&g_tk_new_20200303=5381&g_tk=5381&cmd=get_album_buy_page&albummid=' +
                    id +
                    '&albumid=0'
                ),
                'data',
                'album_id'
              )
            )
          : kind === 'song' && !/^\d+$/.test(id)
            ? numberId((await qqDetail(id, signal)).track.id)
            : id
      if (cursor || (client && kind === 'song')) return qqCommentPage(key, page, hot, signal, cursor, client)
      let r: Row
      try {
        r = await query(
          'https://c.y.qq.com/base/fcgi-bin/fcg_global_comment_h5.fcg?format=json&biztype=' +
            type +
            '&topid=' +
            key +
            '&loginUin=0&cmd=' +
            (hot ? (type === 1 || type === 5 ? 6 : 9) : 8) +
            '&pagenum=' +
            (page - 1) +
            '&pagesize=' +
            size
        )
      } catch (error) {
        signal.throwIfAborted()
        if (page === 1 && kind === 'song' && error instanceof Error && /^HTTP 5\d\d$/.test(error.message))
          return qqCommentPage(key, page, hot, signal)
        throw error
      }
      if (Number(r.code) || Number(r.subcode)) throw Error('restricted')
      const data = obj(r.comment)
      // QQ can return multiple full pages with commenttotal=0. In that case
      // its paging flag is independent of the unavailable total.
      const hasMore = totalCount(r.morecomment)
      // Empty QQ playlists can explicitly return null instead of an array.
      // An absent list or an ambiguous response must still fail without a badge.
      const empty = kind === 'playlist' && page === 1 && data.commentlist === null &&
        totalCount(r.code) === 0 && totalCount(r.subcode) === 0 && hasMore === 0 &&
        totalCount(data.commenttotal) === 0
      return result(
        empty ? [] : data.commentlist,
        (t) => [
          t.nick,
          (rowsOf(t.middlecommentcontent).length
            ? rowsOf(t.middlecommentcontent)[0].subcommentcontent
            : t.rootcommentcontent) || '该评论已被删除',
          t.praisenum,
          rowsOf(t.middlecommentcontent).length
            ? [
                {
                  nick: clean(t.rootcommentnick).replace(/^@/, ''),
                  content: t.rootcommentcontent || '该评论已被删除',
                  userId: t.encrypt_rootcommentuin || rowsOf(t.middlecommentcontent)[0]?.encrypt_replyeduin
                }
              ]
            : []
        ],
        hasMore === 0 || hasMore === 1 ? hasMore === 1 : undefined,
        data.commenttotal
      )
    }
    case 'BI': {
      const data = await biliComments(kind, id, hot, page, cursor, signal, client)
      return result(
        data.list,
        (t) => [obj(t.member).uname, obj(t.content).message, t.like, t.replies],
        !!data.cursor,
        data.total,
        data.cursor
      )
    }
    case 'HK': {
      const r = await query(
        'https://haokan.baidu.com/videoui/api/commentget?url_key=' +
          numberId(id) +
          '&pn=' +
          page +
          '&rn=' +
          size +
          '&child_rn=1'
      )
      return result(
        field(r, 'data', 'list'),
        (t) => [t.uname, t.content, t.like_count, t.reply_list],
        undefined,
        field(r, 'data', 'comment_count')
      )
    }
    case 'ME': {
      const r = await query(
        'https://www.missevan.com/site/getcomment?type=' +
          (kind === 'song' ? 1 : 2) +
          '&order=' +
          (hot ? 3 : 1) +
          '&eId=' +
          numberId(id) +
          '&p=' +
          page +
          '&pagesize=' +
          size
      )
      return result(
        field(r, 'info', 'comment', 'Datas'),
        (t) => [t.username, t.comment_content, t.like_num, t.subcomments],
        undefined,
        field(r, 'info', 'comment', 'pagination', 'count')
      )
    }
    case 'XM': {
      const radio = kind === 'radio'
      const r = await query(
        radio
          ? 'https://mobile.ximalaya.com/album-comment-mobile/web/album/comment/list/query/1?albumId=' +
              numberId(id) +
              '&order=' +
              (hot ? 'content-score-desc' : 'time-desc') +
              '&pageId=' +
              page +
              '&pageSize=' +
              size
          : 'https://www.ximalaya.com/revision/comment/queryComments?trackId=' +
              numberId(id) +
              '&page=' +
              page +
              '&pageSize=' +
              size
      )
      const data = field(r, 'data', 'comments')
      const max = radio ? totalCount(obj(data).maxPageId) : undefined
      const actual = radio ? obj(data).pageId : obj(r.data).currentPage
      if (actual != null && Number(actual) !== page) throw Error('schema page')
      const list = radio ? obj(data).list : data
      const seen = new Set<string>()
      const rows = Array.isArray(list) ? list.filter(row => {
        const key = clean(obj(row).commentId ?? obj(row).id)
        if (!key) return true
        if (seen.has(key)) return false
        seen.add(key)
        return true
      }) : list
      return result(
        rows,
        (t) => [t.nickname, t.content, t.likes, t.replies],
        max == null ? undefined : page < max,
        radio ? obj(data).totalCount : obj(r.data).totalComment
      )
    }
    case 'QS': {
      const r = await query(
        'https://api.qishui.com/luna/pc/comments?group_id=' +
          numberId(id) +
          '&cursor=' +
          offset +
          '&count=' +
          size +
          '&group_type=0&image_strategy=2&sort_type=' +
          (hot ? 'hot' : 'time')
      )
      return result(
        r.comments,
        (t) => [obj(t.user).nickname, t.content, t.count_digged ?? t.digg_count],
        undefined,
        r.count
      )
    }
    case 'MG': {
      const song = await miguInfo(id, signal)
      const r = await query(
        'https://app.c.nf.migu.cn/MIGUM3.0/user/comment/stack/v1.0?queryType=1&resourceId=' +
          numberId(song.songId) +
          '&resourceType=2&pageSize=' +
          size +
          (cursor ? '&commentId=' + cursor : '')
      )
      const data = obj(r.data)
      const all = rowsOf(hot ? data.hotComments : data.comments)
      const list = hot ? all.slice(offset, offset + size) : all
      const last = String(list.at(-1)?.commentId ?? '')
      const next = !hot && /^\d{1,24}$/.test(last) && last !== cursor ? last : undefined
      return result(
        list,
        (t) => [obj(t.user).nickName, t.commentInfo, obj(t.opNumItem).thumbNum, t.replyComments],
        !hot && !next ? false : undefined,
        hot ? all.length : data.commentNums,
        next
      )
    }
    case 'FS': {
      const data = obj((await fiveSingComments(kind, id, page, signal)).data)
      const list = hot ? data.hotList : data.comments
      return result(
        list,
        (t) => [obj(t.user).NN || obj(t.user).nickname, t.content, t.like ?? t.likeCount, t.replys],
        hot ? false : undefined,
        hot ? rowsOf(list).length : kind === 'video' ? data.count : obj(data.page).totalCount
      )
    }
    case 'DB': {
      const { load } = await import('cheerio')
      const game = kind === 'radio' && id.startsWith('game_')
      const book = kind === 'radio' && id.startsWith('book_')
      const domain = kind === 'album' ? 'music' : book ? 'book' : 'movie'
      const target = numberId(book || game ? id.slice(5) : id)
      const url = game
        ? 'https://www.douban.com/game/' +
          target +
          '/comments?sort=' +
          (hot ? 'score' : 'time') +
          '&start=' +
          offset
        : 'https://' +
          domain +
          '.douban.com/subject/' +
          target +
          '/comments/?start=' +
          offset +
          '&limit=' +
          size +
          '&status=P&sort=' +
          (hot ? 'new_score' : 'time')
      const $ = load(await body(url, signal))
      const posts = $('.comment-item')
      if (!posts.length && !$('#comments,#comments-list,.comment-list').length) throw Error('restricted')
      const total = totalCount(
        $(game ? '#content h1' : 'li.is-active')
          .text()
          .match(/[（(](\d+)[）)]/)?.[1]
      )
      const threads = posts
        .toArray()
        .slice(0, 100)
        .flatMap((n) => {
          const post = $(n)
          const author = post.find(game ? '.user-info a' : '.comment-info a').first()
          const rating = (
            game ? post.find('.user-info span').eq(2) : post.find('[class*="allstar"]').first()
          )
            .attr('class')
            ?.match(/allstar(\d+)/)?.[1]
          const time = post.find(game ? '.pubtime' : '.comment-time').first()
          const message = post.find(game ? '.short' : 'p.comment-content').first()
          const c = entry(
            [
              author.text(),
              message.length ? message.text() : post.find('.short').text(),
              post
                .find(game ? '.digg span' : '.vote-count')
                .first()
                .text()
                .trim()
            ],
            {
              userId: author.attr('href')?.match(/\/people\/([^/]+)\//)?.[1],
              avatar: post.find('.avatar img').attr('src'),
              timeLabel: time.text().trim().slice(0, 40),
              time: (time.attr('title') || time.text())
                .trim()
                .replace(/[年月]/g, '-')
                .replace('日', ''),
              newAlbumScore: rating ? Math.floor(Number(rating) / 10) * 2 : undefined
            }
          )
          return c ? [c] : []
        })
      return finish(
        threads,
        total != null ? page * size < total : !!$('a.next,.next a, .paginator a.next').length,
        total
      )
    }
    case 'LZ': {
      const { load } = await import('cheerio')
      const root = 'https://www.lizhinb.com/'
      const html = await body(root + (kind === 'video' ? 'live/' : '') + id + '/', signal)
      const post = load(html)('.comments.tabbar').attr('data-post_id')
      if (!post) throw Error('schema')
      const response = await fetch(root + 'wp-admin/admin-ajax.php', {
        signal,
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        body: new URLSearchParams({
          action: 'zaxu_ajax_comment_rc',
          post_id: numberId(post),
          page: String(page)
        })
      })
      const $ = load((await responseBytes(response)).toString('utf8'))
      const threads = $('#comments-list li')
        .toArray()
        .slice(0, 100)
        .flatMap((n) => {
          const post = $(n)
          const c = entry(
            [post.find('.comment-title').first().text(), post.find('.comment-text p').first().text()],
            {
              avatar: post.find('.comment-avatar img').first().attr('srcset')?.split(' ')[0],
              time: post.find('.comment-date').first().text().trim()
            }
          )
          return c ? [c] : []
        })
      return finish(threads, !!$('a.next, .next a').length)
    }
    case 'GG':
    case 'HF': {
      numberId(id)
      const { load } = await import('cheerio')
      const hf = source === 'HF'
      const host = hf ? 'https://www.hifiti.net/' : 'https://www.gggmusic.com/'
      let $ = load('')
      if (hf) {
        const html = await body(host + 'music/' + id, signal)
        $ = load(html)
        if (!$('li.media.post').length) {
          const player = parseForum(html, source).player
          if (player) {
            const suffix = cursor && player.source === 'NC' ? '.' + cursor : ''
            const pageData = await comments(
              player.source,
              (hot ? 'hot' : 'new') + '.song.' + player.id + suffix,
              page,
              signal
            )
            return { ...pageData, commentSource: player.source }
          }
          if ($('.abc-thread-content').length) return finish([], false, 0)
        }
      }
      if (!hf || page > 1 || !$('li.media.post').length)
        $ = load(await body(host + 'thread-' + id + '-' + page + '.htm?sort=desc', signal))
      const posts = $(hf ? 'li.media.post' : 'li.post')
      if (
        !posts.length &&
        !$('#postlist').length &&
        (hf || !$('.thread .message,.message[isfirst="1"]').length)
      )
        throw Error('restricted')
      const threads = posts
        .toArray()
        .slice(0, 100)
        .flatMap((n) => {
          const post = $(n)
          const msg = post.find(hf ? '.message' : '.message:not([isfirst="1"])').first()
          if (!msg.length) return []
          const quote = msg.find('blockquote').first()
          msg.find('blockquote').remove()
          function readPost(row: typeof post, text: string, sub = false) {
            const author = row.find(sub ? 'a[href*="user-"]' : '.username a').first()
            const pic = row.find('img').first().attr('src')
            return entry([author.text() || row.find('.username').text(), text.trim()], {
              userId: author.attr('href')?.match(/user-(\d+)\.htm/)?.[1],
              avatar: pic ? URL.parse(pic, host)?.href : undefined,
              time: row.find('.date').first().text().trim()
            })
          }
          const c = readPost(post, msg.text())
          if (!c) return []
          if (quote.length) {
            const child = readPost(
              quote,
              quote.clone().children().remove().end().text() || quote.find('p,.message').text(),
              true
            )
            if (child) c.replies.push(child)
          }
          return [c]
        })
      const pages = Math.max(
        page,
        ...$('.pagination a')
          .toArray()
          .map((n) => Number($(n).text().trim()) || 0)
      )
      const more = pages > page || !!$('a.next,.next a,.pagination .active + li a').length
      return finish(threads, more, more ? Math.max(pages, page + 1) * size : offset + threads.length)
    }
    default:
      throw Error('source')
  }
}
