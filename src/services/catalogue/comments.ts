import { canSortComments, commentKinds, ncCommentPrefixes, type CommentEntry } from '../../shared/comments'
import { parseForum } from './forum'
import { MissingKugouCommentId } from './kgCollections'
import { kgCommentFloor, kgCommentThreads } from './kgCommentThreads'
import { qqCommentThreads } from './qqCommentThreads'
import { entry, note, numberId, totalCount, type Parts, type CommentList } from './commentEntries'
import { fiveSingComments } from '../integrations/fiveSingApi'
import { ncEapi, ncWeapi } from '../integrations/neteaseApi'
import type { AccountClient } from '../integrations/sourceAccount'
import { body, field, obj, rowsOf, clean, responseBytes, json } from '../media/remote'
import { get, type Results, type Row } from './catalogue'
import { miguInfo } from './miguInfo'
import { biliComments } from './biliComments'

export { qqCommentPage } from './qqCommentThreads'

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
  const floor = source === 'KG' && /^floor\.([1-9]\d{0,19})\.([1-9]\d{0,19})\.([1-9]\d{0,15})$/.exec(term)
  if (floor) return kgCommentFloor(floor[1], floor[2], floor[3], page, signal)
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
  const result: CommentList = (list, fn, more, count, next) => {
    if (!Array.isArray(list)) throw Error('schema')
    const reported = totalCount(count)
    // 部分来源返回真实评论时仍用零占位。
    const total = reported === 0 && (list.length > 0 || more) ? undefined : reported
    const threads = rowsOf(list.slice(0, 100))
      .map((r) => entry(fn(r), r, source))
      .filter((x): x is CommentEntry => !!x)
    // 楼层绑定实际网易云资源，内嵌播放器也不沿用外层列表的分页游标。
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
      // 空响应缺少计数时无法确认评论数为零。
      if ('data' in r || (r.rows == null && Number(r.total) === 0)) return finish([], false, totalCount(r.total))
      return result(r.rows, (t) => [t.u_name, t.msg, t.like_num, [t.reply]], undefined, r.total)
    }
    case 'KG':
      return kgCommentThreads({ id, kind, hot, hash, page, size, offset, signal, client }, result)
    case 'QQ':
      return qqCommentThreads({ id, kind, hot, page, size, signal, cursor, client }, result)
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
