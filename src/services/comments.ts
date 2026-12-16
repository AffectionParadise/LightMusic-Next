import { canSortComments, commentKinds, type CommentEntry } from '../shared/comments'
import { body, field, obj, rowsOf, clean } from './remote'
import { get, picture, qqRequest, type Results, type Row } from './catalogue'
import { miguInfo } from './mediaSources'
import { richComment } from './richComment'

type Parts = [unknown, unknown, unknown?, unknown?]
function timestamp(value: unknown) {
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d/.test(value)) value = Date.parse(value)
  const n = Number(value)
  if (Number.isFinite(n) && n > 0 && n < 100000000000000) return n < 1e11 ? n * 1000 : n
}
function totalCount(value: unknown) {
  return /^\d{1,15}$/.test(String(value)) ? Number(value) : undefined
}
function entry(
  [name, content, likes, replies]: Parts,
  data: Row,
  depth = 0,
  budget = { left: 100 }
): CommentEntry | undefined {
  if (budget.left <= 0 || typeof content !== 'string') return
  const msg = richComment(content)
  if (!msg.text) return
  budget.left--
  const user = obj(data.user)
  const result: CommentEntry = {
    author: clean(name),
    avatar: picture(
      user.avatarUrl ||
        user.avatar ||
        obj(data.member).avatar ||
        data.avatarurl ||
        data.user_pic ||
        data.headurl ||
        data.u_pic
    ),
    ...msg,
    likes: totalCount(likes) ?? 0,
    replies: [],
    timestamp: timestamp(
      data.time ?? data.ctime ?? data.create_time ?? data.createTime ?? data.createdAt ?? data.addtime
    ),
    location: clean(obj(data.ipLocation).location || data.ip_location) || undefined
  }
  if (depth < 5 && Array.isArray(replies)) {
    for (const raw of replies.slice(0, 100)) {
      if (!budget.left) break
      const r = obj(raw),
        user = obj(r.user)
      const child = entry(
        [
          obj(r.member).uname ||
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
          r.likedCount ?? r.like ?? r.like_num ?? r.like_count ?? r.praisenum ?? obj(r.opNumItem).thumbNum,
          r.replies || r.subcomments || r.reply_list || r.replyComments || r.beReplied || r.replys
        ],
        r,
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
export async function comments(
  source: string,
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  const match =
    /^(?:(hot|new)\.(song|playlist|rank|album|video|radio|program)\.)?([\w-]{1,120})(?:~([a-f0-9]{32}))?(?:\.(\d{1,24}))?$/i.exec(
      term
    )
  if (!match) throw Error('id')
  const [, order, kind = 'song', id, hash, cursor] = match,
    hot = order === 'hot'
  if (
    (cursor && (source !== 'NC' || hot || page === 1)) ||
    (hash && source !== 'KG') ||
    !Object.hasOwn(commentKinds, source) ||
    !commentKinds[source].includes(kind) ||
    (hot && !canSortComments(source, kind))
  )
    throw Error('source')
  const size = source === 'QQ' ? 25 : ['XM', 'BI', 'DB'].includes(source) ? 20 : 30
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
    const total = totalCount(count)
    const threads = rowsOf(list.slice(0, 100))
      .map((r) => entry(fn(r), r))
      .filter((x): x is CommentEntry => !!x)
    return finish(
      threads,
      more ?? (total !== undefined ? page * size < total : list.length >= size),
      total,
      next
    )
  }
  switch (source) {
    case 'NC': {
      const prefix: Record<string, string> = {
        video: 'R_MV_5_',
        album: 'R_AL_3_',
        song: 'R_SO_4_',
        radio: 'A_DR_14_',
        program: 'A_DJ_1_',
        playlist: 'A_PL_0_',
        rank: 'A_PL_0_'
      }
      const thread = prefix[kind] + numberId(id)
      const fields = (t: Row): Parts => [
        obj(t.user).nickname,
        t.content,
        t.likedCount,
        [
          ...rowsOf(t.beReplied),
          ...rowsOf(obj(t.showFloorComment).comments).map((c) => ({
            ...c,
            beReplied: rowsOf(c.beReplied).filter(
              (v) => !t.commentId || v.beRepliedCommentId !== t.commentId
            )
          }))
        ]
      ]
      // v2 uses an offset cursor for top comments and a timestamp for the latest list.
      if (hot || page === 1 || cursor) {
        const params = new URLSearchParams({
          threadId: thread,
          showInner: 'true',
          pageNo: String(page),
          pageSize: String(size),
          sortType: hot ? '2' : '3',
          cursor: hot ? 'normalHot#' + offset : cursor || '0'
        })
        const r = await query('https://music.163.com/api/v2/resource/comments?' + params)
        if (r.code !== 200) throw Error('restricted')
        const data = obj(r.data)
        if (Array.isArray(data.comments)) {
          const next = !hot && /^\d{1,24}$/.test(String(data.cursor)) ? String(data.cursor) : undefined
          const more =
            next && next === cursor ? false : typeof data.hasMore === 'boolean' ? data.hasMore : undefined
          return result(data.comments, fields, more, data.totalCount, next)
        }
        if (cursor) throw Error('schema')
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
      const r = await query(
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
      )
      return result(r.rows, (t) => [t.u_name, t.msg, t.like_num, [t.reply]], undefined, r.total)
    }
    case 'KG': {
      const ext = hash || id
      if (!/^[a-f0-9]{32}$/i.test(ext)) throw Error('id')
      const r = await query(
        'https://m.comment.service.kugou.com/r/v1/rank/' +
          (hot ? 'topliked' : 'newest') +
          '?clienttoken=0&code=fc4be23b4e972707f36b8a828a93ba8a&kugouid=0&extdata=' +
          ext +
          '&mixsongid=' +
          (/^\d+$/.test(id) ? id : 0) +
          '&p=' +
          page +
          '&pagesize=' +
          size +
          '&uuid=0&ver=10'
      )
      return result(r.list, (t) => [t.user_name, t.content, obj(t.like).likenum])
    }
    case 'QQ': {
      const type = kind === 'song' ? 1 : kind === 'playlist' ? 3 : kind === 'video' ? 5 : 4
      const key =
        kind === 'song' && !/^\d+$/.test(id)
          ? numberId(
              field(
                await qqRequest(
                  'music.pf_song_detail_svr',
                  'get_song_detail_yqq',
                  { song_mid: id },
                  signal
                ),
                'track_info',
                'id'
              )
            )
          : id
      const r = await query(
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
      const data = obj(r.comment)
      return result(
        data.commentlist,
        (t) => [
          t.nick,
          rowsOf(t.middlecommentcontent)[0]?.subcommentcontent || t.rootcommentcontent,
          t.praisenum,
          rowsOf(t.middlecommentcontent).length
            ? [
                { nick: clean(t.rootcommentnick).replace(/^@/, ''), content: t.rootcommentcontent },
                ...rowsOf(t.middlecommentcontent).slice(1)
              ]
            : []
        ],
        undefined,
        data.commenttotal
      )
    }
    case 'BI': {
      const video = kind === 'video'
      const aid =
        video && /^BV\w+$/.test(id)
          ? field(await query('https://api.bilibili.com/x/web-interface/view?bvid=' + id), 'data', 'aid')
          : id
      const r = await query(
        'https://api.bilibili.com/x/v2/reply?type=' +
          (video ? 1 : 14) +
          '&oid=' +
          numberId(aid) +
          '&sort=' +
          (hot ? 1 : 0) +
          '&pn=' +
          page +
          '&ps=' +
          size
      )
      if (r.code !== 0) throw Error('restricted')
      return result(
        field(r, 'data', 'replies') ?? [],
        (t) => [obj(t.member).uname, obj(t.content).message, t.like, t.replies],
        undefined,
        field(r, 'data', 'page', 'count')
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
          '&child_rn=10'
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
      return result(radio ? obj(data).list : data, (t) => [t.nickname, t.content, t.likes, t.replies])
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
      return result(r.comments, (t) => [obj(t.user).nickname, t.content, t.digg_count])
    }
    case 'MG': {
      const song = await miguInfo(id, signal)
      const r = await query(
        'https://app.c.nf.migu.cn/MIGUM3.0/user/comment/stack/v1.0?queryType=1&resourceId=' +
          numberId(song.songId) +
          '&resourceType=2&pageSize=' +
          size
      )
      return result(
        field(r, 'data', hot ? 'hotComments' : 'comments'),
        (t) => [obj(t.user).nickName, t.commentInfo, obj(t.opNumItem).thumbNum, t.replyComments],
        false
      )
    }
    case 'FS': {
      const video = kind === 'video'
      const path = kind === 'playlist' ? ['dynamicSongList', id] : id.split('_')
      const url = video
        ? 'mv/CommentList?mvId=' + numberId(id)
        : path[0] + '/comments/list1?rootId=' + numberId(path[1]) + '&limit=' + size
      const r = await query('https://service.5sing.kugou.com/' + url + '&page=' + page)
      return result(field(r, 'data', hot ? 'hotList' : 'comments'), (t) => [
        obj(t.user).NN || obj(t.user).nickname,
        t.content,
        t.likeCount,
        t.replys
      ])
    }
    case 'DB':
    case 'GG':
    case 'HF': {
      numberId(id)
      const db = source === 'DB'
      const url = db
        ? 'https://' +
          (kind === 'album' ? 'music' : 'movie') +
          '.douban.com/subject/' +
          id +
          '/comments/?start=' +
          offset +
          '&limit=20&sort=' +
          (hot ? 'new_score' : 'time')
        : 'https://www.' +
          (source === 'GG' ? 'gggmusic.com' : 'hifiti.net') +
          '/thread-' +
          id +
          '-' +
          page +
          '.htm?sort=desc'
      const { load } = await import('cheerio')
      const $ = load(await body(url, signal))
      const posts = $(db ? '.comment-item' : 'li.post')
      if (!posts.length && !$('#comments,#postlist').length) throw Error('restricted')
      const threads = posts
        .toArray()
        .slice(0, 100)
        .map((n) => {
          const msg = $(n)
            .find(db ? '.short' : '.message:not([isfirst="1"])')
            .first()
          return entry(
            [
              $(n)
                .find(db ? '.comment-info a' : '.username')
                .first()
                .text(),
              msg.html()
            ],
            {}
          )
        })
        .filter((v): v is CommentEntry => !!v)
      return finish(threads, !!$('a.next,.next a,.pagination .active + li a').length)
    }
    default:
      throw Error('source')
  }
}
