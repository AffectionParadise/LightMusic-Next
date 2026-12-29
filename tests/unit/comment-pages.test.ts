import { createDecipheriv } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { comments } from '../../src/services/catalogue/comments'
import { canComment, commentTerm, commentTimeFormatter } from '../../src/shared/comments'
import { discover } from '../../src/services/catalogue/discover'
function commentPayload([url, init]: unknown[]) {
  expect(url).toBe('https://music.163.com/eapi/v2/resource/comments')
  const options = init as RequestInit
  expect(options.method).toBe('POST')
  expect(new Headers(options.headers).get('Cookie')).toContain('os=pc')
  const decipher = createDecipheriv('aes-128-ecb', 'e82ckenh8dichen8', null)
  const data = Buffer.from(new URLSearchParams(String(options.body)).get('params')!, 'hex')
  const wire = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  return JSON.parse(wire.split('-36cd479b6b5-')[1])
}
const signal = () => AbortSignal.timeout(5000)
afterEach(() => vi.unstubAllGlobals())
it('changes comment labels at minute, hour, day and week boundaries', () => {
  const format = commentTimeFormatter(false)
  const posted = Date.UTC(2025, 4, 10, 8, 30)
  const minute = 60_000,
    hour = 60 * minute,
    day = 24 * hour
  const at = (age: number) => format(posted, posted + age)
  expect(at(-1000).label).toBe('刚刚')
  expect(at(0).next).toBe(posted + minute)
  expect(at(minute - 1).label).toBe('刚刚')
  expect(at(minute).label).toBe('1分钟前')
  expect(at(hour - 1)).toMatchObject({ label: '59分钟前', next: posted + hour })
  expect(at(hour).label).toBe('1小时前')
  expect(at(day - 1)).toMatchObject({ label: '23小时前', next: posted + day })
  expect(at(day).label).toBe('1天前')
  expect(at(7 * day - 1).label).toBe('6天前')
  const older = at(7 * day)
  expect(older.label).toBe(new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(posted))
  expect(older.next).toBeUndefined()
  expect(older.exact).toBe(at(0).exact)
  expect(at(-hour).label).toBe(older.exact)
  const en = commentTimeFormatter(true)
  expect(en(posted, posted).label).toBe('Just now')
  expect(en(posted, posted + minute).label).toBe('1 minute ago')
  expect(en(posted, posted + 3 * hour).label).toBe('3 hours ago')
})
it('keeps the exact newest cursor and the program ID separately from its playable song', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        code: 200,
        programs: [{ id: 81, name: '节目', mainSong: { id: 9, duration: 3000 } }]
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        code: 200,
        data: {
          hasMore: true,
          totalCount: '35',
          cursor: '1700000000123',
          comments: [
            {
              commentId: 8,
              content: 'hello',
              likedCount: 18,
              time: 1700000000000,
              user: { nickname: 'one' },
              ipLocation: { location: '北京' },
              showFloorComment: {
                comments: [{ content: 'two', beReplied: [{ content: 'hello', beRepliedCommentId: 8 }] }]
              }
            }
          ]
        }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        code: 200,
        data: { hasMore: true, cursor: '1700000000123', comments: [{ content: 'again' }] }
      })
    )
  vi.stubGlobal('fetch', request)
  const song = (await discover('program', '', 1, signal(), 'NC')).songs[0]
  const target = { ...song, resourceId: String(song.remote?.id), programId: String(song.remote?.programId) }
  expect(target.resourceId).toBe('9')
  expect(canComment(target)).toBe(true)
  const term = commentTerm(target, false)
  expect(term).toBe('new.program.81')
  const first = await comments('NC', term, 1, signal())
  expect(first.total).toBe(35)
  expect(first.threads?.[0]).toMatchObject({
    timestamp: 1700000000000,
    likes: 18,
    location: '北京',
    replies: [{ text: 'two', replies: [] }]
  })
  expect(first.more).toBe(true)
  const second = await comments('NC', term + '.' + first.cursor, 2, signal())
  expect(commentPayload(request.mock.calls[2])).toMatchObject({
    threadId: 'A_DJ_1_81',
    pageNo: 2,
    cursor: '1700000000123',
    sortType: 3
  })
  expect(second.more).toBe(false)
})
it('paginates hot radio comments and retains nested replies beyond three', async () => {
  const request = vi.fn().mockResolvedValueOnce(
    Response.json({
      code: 200,
      data: {
        comments: [
          {
            content: 'head',
            beReplied: Array.from({ length: 6 }, (_, i) => ({
              content: 'body ' + i,
              beReplied: [{ content: 'nested' }]
            }))
          }
        ],
        totalCount: 60,
        hasMore: false
      }
    })
  )
  vi.stubGlobal('fetch', request)
  const data = await comments('NC', 'hot.radio.987', 2, signal())
  expect(commentPayload(request.mock.calls[0])).toMatchObject({
    threadId: 'A_DR_14_987',
    sortType: 2,
    cursor: 'normalHot#30'
  })
  expect(data.threads?.[0].replies[5].replies[0].text).toBe('nested')
  expect(data.more).toBe(false)
})
it('does not show a placeholder zero or stop paging when QQ returns comments without a total', async () => {
  const commentlist = [{ nick: 'listener', rootcommentcontent: 'hello' }]
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ morecomment: 1, comment: { commenttotal: 0, commentlist } }))
    .mockResolvedValueOnce(Response.json({ morecomment: '0', comment: { commenttotal: '0', commentlist } }))
    .mockResolvedValueOnce(Response.json({ morecomment: 0, comment: { commenttotal: 0, commentlist: [] } }))
  vi.stubGlobal('fetch', request)
  const first = await comments('QQ', 'new.song.88', 1, signal())
  expect(first.threads).toHaveLength(1)
  expect(first.total).toBeUndefined()
  expect(first.more).toBe(true)
  const end = await comments('QQ', 'new.song.88', 2, signal())
  expect(end.total).toBeUndefined()
  expect(end.more).toBe(false)
  expect((await comments('QQ', 'new.song.89', 1, signal())).total).toBe(0)
})
it.each(['new.playlist.91', 'new.album.91', 'hot.album.91'])('requires a confirmed empty first page for QQ %s', async term => {
  const comment = { commentlist: null, commenttotal: 0 }
  const empty = { code: 0, subcode: 0, morecomment: 0, comment }
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const read = (extra: Record<string, unknown>, page = 1) => {
    request.mockResolvedValueOnce(Response.json({ ...empty, ...extra }))
    return comments('QQ', term, page, signal())
  }
  expect(await read({})).toMatchObject({ total: 0, threads: [], more: false })
  await expect(read({}, 2)).rejects.toThrow()
  for (const extra of [
    { code: 1 }, { subcode: 1 }, { code: undefined }, { subcode: undefined },
    { morecomment: 1 }, { morecomment: undefined }, { comment: { commentlist: null } },
    { comment: { commenttotal: 0 } }, { comment: { ...comment, commenttotal: 5 } }
  ]) await expect(read(extra)).rejects.toThrow()
})
it('preserves QQ reply, original author, time, likes and quoted content', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      comment: {
        commenttotal: 1,
        commentlist: [
          {
            nick: 'Alice',
            time: 1700000000,
            praisenum: 2,
            rootcommentnick: '@Bob',
            rootcommentcontent: 'root',
            middlecommentcontent: [{ subcommentcontent: '<b>reply</b>' }]
          }
        ]
      }
    })
  )
  const data = await comments('QQ', 'new.song.88', 1, signal())
  expect(data.threads?.[0]).toMatchObject({
    author: 'Alice',
    text: 'reply',
    likes: 2,
    timestamp: 1700000000000,
    replies: [{ author: 'Bob', text: 'root' }]
  })
})
it('reads authenticated Bilibili comments through the account transport and maps action state', async () => {
  const key = '0123456789abcdef0123456789abcdef'
  const sub = 'fedcba9876543210fedcba9876543210'
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        code: 0,
        data: { wbi_img: { img_url: 'https://i0.hdslb.com/bfs/wbi/' + key + '.png', sub_url: 'https://i0.hdslb.com/bfs/wbi/' + sub + '.png' } }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        code: 0,
        data: {
          cursor: { all_count: 1, is_end: true },
          replies: [
            {
              oid: 123,
              type: 1,
              rpid: 456,
              member: { uname: 'Bili listener' },
              content: { message: 'hello from Bilibili' },
              like: 4,
              action: 1,
              ctime: 1700000000,
              rcount: 0
            }
          ]
        }
      })
    )
  const client = {
    fetch: request,
    csrf: async () => '',
    signal: new AbortController().signal
  }
  const data = await comments('BI', 'new.video.123', 1, signal(), client)
  expect(data.threads?.[0]).toMatchObject({
    author: 'Bili listener',
    text: 'hello from Bilibili',
    likes: 4,
    likedByMe: true,
    timestamp: 1700000000000
  })
  expect(request).toHaveBeenCalledTimes(2)
  expect(new URL(request.mock.calls[1][0]).pathname).toBe('/x/v2/reply/wbi/main')
  for (const [, init] of request.mock.calls)
    expect(new Headers(init.headers).get('Referer')).toBe('https://www.bilibili.com/')
})
it.each([
  ['4909', 'R_MV_5_4909'],
  ['clip_abcdef12', 'R_VI_62_abcdef12'],
  ['mlog_123abc', 'R_VI_62_FEDCBA98']
])('distinguishes MV, short video and Mlog threads for %s', async (id, threadId) => {
  const request = vi.fn()
  if (id.startsWith('mlog_')) request.mockResolvedValueOnce(Response.json({ code: 200, data: 'FEDCBA98' }))
  request.mockResolvedValueOnce(Response.json({ code: 200, data: { comments: [], totalCount: 0 } }))
  vi.stubGlobal('fetch', request)
  await comments('NC', 'new.video.' + id, 1, signal())
  if (id.startsWith('mlog_'))
    expect(request.mock.calls[0][0]).toBe('https://music.163.com/weapi/mlog/video/convert/id')
  expect(commentPayload(request.mock.calls.at(-1)!)).toMatchObject({
    threadId,
    sortType: 3,
    pageNo: 1,
    cursor: '0'
  })
})
it('uses signed Kugou routes, preserves the hash and reads collection hot rows separately', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ list: [{ content: 'song', like: { likenum: 9 } }], count: 1 }))
    .mockResolvedValueOnce(Response.json({ status: 1, data: { specialid: 211 } }))
    .mockResolvedValueOnce(Response.json({ status: 1, list: [{ content: 'new' }], weightList: [{ content: 'hot' }] }))
  vi.stubGlobal('fetch', request)
  const hash = '0123456789abcdef'.repeat(2)
  const song = await comments('KG', 'new.song.9~' + hash, 1, signal())
  const list = await comments('KG', 'hot.playlist.211', 1, signal())
  const [url, init] = request.mock.calls[0]
  expect(new URL(url).pathname).toBe('/r/v1/rank/newest')
  expect(Object.fromEntries(new URL(url).searchParams)).toMatchObject({
    mixsongid: '9',
    extdata: hash,
    signature: expect.stringMatching(/^[a-f0-9]{32}$/)
  })
  expect(init).toMatchObject({ credentials: 'omit', redirect: 'manual' })
  expect(song.threads?.[0].likes).toBe(9)
  expect(request.mock.calls[2][1].method).toBe('POST')
  expect(new URL(request.mock.calls[2][0]).searchParams.get('childrenid')).toBe('211')
  expect(list.threads?.map((t) => t.text)).toEqual(['hot'])
})
it('reads Kugou hot-word and classification metadata for album and playlist comments', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        status: 1,
        list: [{ content: 'album comment', user_name: '甲' }],
        count: 1,
        hot_word_list: [{ content: '专辑热词' }],
        classify_list: [{ label: '专辑分类' }]
      })
    )
    .mockResolvedValueOnce(Response.json({ status: 1, data: { specialid: 8 } }))
    .mockResolvedValueOnce(
      Response.json({
        status: 1,
        list: [{ content: 'playlist comment', user_name: '乙' }],
        count: 1,
        hot_word_list: [{ word: '歌单热词' }],
        classify_list: [{ name: '歌单分类' }]
      })
    )
  vi.stubGlobal('fetch', request)
  const album = await comments('KG', 'new.album.7', 1, signal())
  const playlist = await comments('KG', 'new.playlist.8', 1, signal())
  expect(album).toMatchObject({ topics: ['专辑热词'], classifications: ['专辑分类'] })
  expect(playlist).toMatchObject({ topics: ['歌单热词'], classifications: ['歌单分类'] })
  expect(new URL(request.mock.calls[0][0]).searchParams.get('childrenid')).toBe('7')
  expect(new URL(request.mock.calls[2][0]).searchParams.get('childrenid')).toBe('8')
})
it('keeps 5sing image-only comments, strips playlist owner ID and respects MV author and page size', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        data: {
          comments: [{ user: { nickname: '甲' }, content: '<img src="/images/face/24.gif">' }],
          page: { totalCount: 1 }
        }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        data: { comments: [{ userId: 'wrong', user: { ID: '17', NN: '乙' }, content: 'mv' }], count: 11 }
      })
    )
  vi.stubGlobal('fetch', request)
  const list = await comments('FS', 'new.playlist.7009_b123', 1, signal())
  const url = new URL(request.mock.calls[0][0])
  expect(url.pathname).toBe('/dynamicSongList/comments/list1')
  expect(url.searchParams.get('rootId')).toBe('b123')
  expect(list.threads?.[0]).toMatchObject({ author: '甲', text: '[表情24]' })
  const mv = await comments('FS', 'new.video.19', 1, signal())
  expect(mv.more).toBe(true)
  expect(mv.threads?.[0]).toMatchObject({ author: '乙', userId: '17' })
})
it('converts QQ album mids before hot requests and keeps latest MV paging and deleted replies', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { album_id: 123 } }))
    .mockResolvedValueOnce(
      Response.json({ comment: { commentlist: [{ rootcommentcontent: '' }], commenttotal: 1 } })
    )
    .mockResolvedValueOnce(Response.json({ comment: { commentlist: [], commenttotal: 25 } }))
  vi.stubGlobal('fetch', request)
  const album = await comments('QQ', 'hot.album.abc', 1, signal())
  expect(album.threads?.[0].text).toBe('该评论已被删除')
  expect(Object.fromEntries(new URL(request.mock.calls[1][0]).searchParams)).toMatchObject({
    topid: '123',
    biztype: '2',
    pagesize: '30',
    cmd: '9'
  })
  await comments('QQ', 'new.video.vid', 2, signal())
  expect(Object.fromEntries(new URL(request.mock.calls[2][0]).searchParams)).toMatchObject({
    topid: 'vid',
    biztype: '5',
    pagesize: '25',
    cmd: '8',
    pagenum: '1'
  })
})
it('advances Migu by exact comment ID and stops on repeated cursors', async () => {
  const request = vi.fn()
  const commentId = '90071992547409935'
  for (let i = 0; i < 2; i++)
    request.mockResolvedValueOnce(Response.json({ resource: [{ songId: 7 }] })).mockResolvedValueOnce(
      Response.json({
        data: {
          commentNums: 100,
          comments: [
            {
              commentId,
              commentInfo: 'text',
              opNumItem: { thumbNum: 12 },
              commentTime: 1700000000,
              user: { nickName: '甲' }
            }
          ]
        }
      })
    )
  vi.stubGlobal('fetch', request)
  const first = await comments('MG', 'new.song.333', 1, signal())
  expect(first.cursor).toBe(commentId)
  expect(first.threads?.[0]).toMatchObject({
    id: commentId,
    author: '甲',
    timestamp: 1700000000000,
    likes: 12
  })
  const second = await comments('MG', 'new.song.333.' + first.cursor, 2, signal())
  expect(new URL(request.mock.calls[3][0]).searchParams.get('commentId')).toBe(commentId)
  expect(second.more).toBe(false)
})
it('preserves public forum quotes while skipping the original post', async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(`<ul id="postlist"><li class="post"><div class="message" isfirst="1">original</div></li>
   <li class="post"><span class="username"><a href="user-88.htm">乙</a></span>
   <div class="message"><blockquote><a href="user-22.htm">甲</a>引用</blockquote>回复</div></li></ul>`)
  )
  const thread = await comments('GG', 'new.song.123', 1, signal())
  expect(thread.threads).toHaveLength(1)
  expect(thread.threads?.[0]).toMatchObject({
    author: '乙',
    userId: '88',
    text: '回复',
    replies: [{ text: '引用', userId: '22', author: '甲' }]
  })
})
it('uses a HiFiTi embedded resource with the requested sort and cursor, ignoring arbitrary links', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        '<a href="https://example.org">other</a><div class="abc-splayer-player" data-type="netease" data-href="456"></div>'
      )
    )
    .mockResolvedValueOnce(
      Response.json({
        code: 200,
        data: {
          comments: [{ commentId: 91, content: 'reply', showFloorComment: { replyCount: 2 } }],
          totalCount: 45
        }
      })
    )
  vi.stubGlobal('fetch', request)
  const data = await comments('HF', 'new.song.93.1670023456789', 2, signal())
  expect(data.commentSource).toBe('NC')
  expect(data.threads?.[0].floor).toEqual({ term: 'new.song.456.floor.91', count: 2 })
  expect(commentPayload(request.mock.calls[1])).toMatchObject({
    threadId: 'R_SO_4_456',
    cursor: '1670023456789'
  })
})
it('reads the Douban game rating, votes and imprecise time without inventing a timestamp', async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(`<div class="comment-item"><div class="user-info"><a href="/people/202/">甲</a><span></span><span></span><span class="allstar40"></span></div>
    <span class="pubtime">今天下午</span><div class="digg"><span>4</span></div><p class="short">game</p></div>`)
  )
  const data = await comments('DB', 'new.radio.game_17', 1, signal())
  expect(data.threads?.[0]).toMatchObject({
    userId: '202',
    author: '甲',
    score: 8,
    likes: 4,
    timeLabel: '今天下午',
    timestamp: undefined
  })
})
it('requests the legacy live video page before the LZ comment form', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('<div class="comments tabbar" data-post_id="99"></div>'))
    .mockResolvedValueOnce(
      new Response(
        '<ul id="comments-list"><li><span class="comment-title">作者</span><div class="comment-text"><p>live</p></div></li></ul>'
      )
    )
  vi.stubGlobal('fetch', request)
  const data = await comments('LZ', 'new.video.test-slug', 2, signal())
  expect(request.mock.calls[0][0]).toBe('https://www.lizhinb.com/live/test-slug/')
  expect(Object.fromEntries(request.mock.calls[1][1].body)).toMatchObject({
    post_id: '99',
    page: '2',
    action: 'zaxu_ajax_comment_rc'
  })
  expect(data.threads?.[0]).toMatchObject({ author: '作者', text: 'live' })
})
it('keeps a confirmed zero distinct from absent or malformed Kuwo comment counts', async () => {
  for (const [response, count] of [
    [{ total: '0' }, 0],
    [{ data: [] }, undefined],
    [{ rows: [], total: null }, undefined],
    [{ rows: [], total: [999] }, undefined],
    [{ rows: [], total: '1000' }, 1000]
  ] as const) {
    vi.stubGlobal('fetch', async () => Response.json(response))
    expect((await comments('KW', 'new.song.53', 1, signal())).total).toBe(count)
  }
})
it('maps legacy Kuwo avatars to the public HTTPS image host and rejects unrelated ports', async () => {
  const rows = [
    'http://img1.kwcdn.kuwo.cn:81/star/photo.jpg',
    'https://img1.kuwo.cn:81/old.jpg',
    'https://wx.qlogo.cn.evil.test/1'
  ].map((u_pic) => ({ u_pic, msg: 'hello' }))
  vi.stubGlobal('fetch', async () => Response.json({ rows, total: rows.length }))
  const data = await comments('KW', 'hot.rank.16', 1, signal())
  expect(data.threads?.map((row) => row.avatar)).toEqual([
    'https://img1.kuwo.cn/star/photo.jpg',
    undefined,
    undefined
  ])
})
it('rejects cursor injection, cross-source cursors and hot cursors before requests', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const [source, term] of [
    ['NC', 'new.song.53.4&x=1'],
    ['NC', 'hot.song.53.5'],
    ['KW', 'new.song.53.555']
  ])
    await expect(comments(source, term, 2, signal())).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})
it('never retries a restricted v2 request with v1', async () => {
  const fetch = vi.fn(async () => Response.json({ code: 403 }))
  vi.stubGlobal('fetch', fetch)
  await expect(comments('NC', 'new.song.7', 1, signal())).rejects.toThrow('restricted')
  expect(fetch).toHaveBeenCalledOnce()
})
