import { afterEach, expect, it, vi } from 'vitest'
import { comments } from '../src/services/comments'
import { canComment, commentTerm, commentTimeFormatter } from '../src/shared/comments'
import { discover } from '../src/services/discover'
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
  expect(Object.fromEntries(new URL(request.mock.calls[2][0]).searchParams)).toMatchObject({
    threadId: 'A_DJ_1_81',
    pageNo: '2',
    cursor: '1700000000123',
    sortType: '3'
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
  expect(Object.fromEntries(new URL(request.mock.calls[0][0]).searchParams)).toMatchObject({
    threadId: 'A_DR_14_987',
    sortType: '2',
    cursor: 'normalHot#30'
  })
  expect(data.threads?.[0].replies[5].replies[0].text).toBe('nested')
  expect(data.more).toBe(false)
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
