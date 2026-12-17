import { afterEach, expect, it, vi } from 'vitest'
import { commentAuthor, commentKinds, type CommentEntry } from '../../src/shared/comments'
import { userInput, userLink, validUserId } from '../../src/shared/user'
import { avatarCandidates, avatarHeaders, avatarPicture, picture } from '../../src/shared/picture'
import { comments } from '../../src/services/catalogue/comments'
import { discover } from '../../src/services/catalogue/discover'

const entry: CommentEntry = { author: '小林', userId: '123', text: '好听', likes: 2, replies: [] }
const signal = () => AbortSignal.timeout(3000)
afterEach(() => vi.unstubAllGlobals())

it.each(Object.keys(commentKinds))('routes %s only with an identified commenter', (source) => {
  const userId =
    source === 'QQ' ? 'aB_3-F**' : source === 'HK' ? 'my-A1_b' : source === 'MG' ? 'user-123' : '123'
  const result = commentAuthor(source, { ...entry, userId })
  if (source === 'LZ') expect(result).toBeUndefined()
  else {
    expect(result).toMatchObject({ source, id: userId, name: entry.author })
    if (['KG', 'KW', 'MG', 'QS'].includes(source)) {
      expect(result?.local).toMatchObject({ text: entry.text, likes: 2 })
      expect(userLink(source, userId)).toBeUndefined()
    } else {
      expect(result?.local).toBeUndefined()
      expect(userInput(userLink(source, userId)!, 'NC')).toEqual({ source, id: userId })
    }
  }
  for (const invalid of [undefined, '', '0', '-1', 'null', 'undefined', '../x', 'abc?u=1', '**'])
    expect(commentAuthor(source, { ...entry, userId: invalid })).toBeUndefined()
  expect(commentAuthor(source, { ...entry, author: '' })).toBeUndefined()
})
it('accepts only trailing QQ padding, including the two playlist requests', async () => {
  const id = 'ab_1-cd**'
  for (const invalid of ['*', 'a*b', 'a***', '0**', '123&x=1'])
    expect(validUserId('QQ', invalid)).toBe(false)
  expect(validUserId('HK', id)).toBe(false)
  const get = vi.fn(async (raw: string) => {
    const u = new URL(raw)
    expect(u.searchParams.get('hostuin') || u.searchParams.get('userid')).toBe(id)
    return Response.json({ code: 0, data: { disslist: [], cdlist: [] } })
  })
  vi.stubGlobal('fetch', get)
  await discover('userId', id, 1, signal(), 'QQ')
  expect(get).toHaveBeenCalledTimes(2)
})
it('loads an alphanumeric Haokan author without loosening Bilibili validation', async () => {
  const id = 'A-3_t45'
  const get = vi.fn(async (raw: string) => {
    expect(new URL(raw).searchParams.get('app_id')).toBe(id)
    return Response.json({ errno: 0, data: { results: [] } })
  })
  vi.stubGlobal('fetch', get)
  const p = await discover('userId', id, 1, signal(), 'HK')
  expect(p.songs).toEqual([])
  await expect(discover('userId', id, 1, signal(), 'BI')).rejects.toThrow()
  expect(get).toHaveBeenCalledTimes(1)
})
it('prefers a large portrait and keeps the per-reply author', async () => {
  const thumb = 'https://p3.douyinpic.com/small.jpg'
  const original = 'https://p3.douyinpic.com/large.jpg'
  vi.stubGlobal('fetch', async () =>
    Response.json({
      comments: [
        {
          content: '甲',
          user: {
            nickname: '甲',
            id: '457',
            large_avatar_url: { urls: ['https://invalid.example/a', original] },
            thumb_avatar_url: { urls: [thumb] }
          }
        }
      ]
    })
  )
  expect((await comments('QS', 'new.song.1', 1, signal())).threads?.[0]).toMatchObject({
    userId: '457',
    avatar: thumb,
    avatarOriginal: original
  })
  expect(avatarCandidates(thumb, original)).toEqual([original, thumb])
  expect(avatarCandidates(thumb, original, false)).toEqual([thumb, original])
  vi.stubGlobal('fetch', async () =>
    Response.json({
      rows: [{ u_id: 123, u_name: '甲', msg: '好听', reply: { u_id: 234, u_name: '乙', msg: '赞同' } }]
    })
  )
  expect((await comments('KW', 'new.song.1', 1, signal())).threads?.[0]).toMatchObject({
    userId: '123',
    replies: [{ userId: '234', author: '乙' }]
  })
})
it.each([
  ['pic6.y.qq.com/qqmusic/avatar/abc/140', 'pic6.y.qq.com/qqmusic/avatar/abc/640'],
  ['thirdqq.qlogo.cn/g?b=qq&k=a%2Bb&s=100', 'thirdqq.qlogo.cn/g?b=qq&k=a%2Bb&s=640'],
  ['thirdwx.qlogo.cn/mmopen/abc/132', 'thirdwx.qlogo.cn/mmopen/abc/0'],
  ['imge.kugou.com/kugouicon/165/user.jpg', 'imge.kugou.com/kugouicon/0/user.jpg'],
  ['wsingbssdl.kugou.com/photo.jpg_48x48.jpg', 'wsingbssdl.kugou.com/photo.jpg'],
  ['imagev2.xmcdn.com/abc.jpg!op_type=5&name=small', 'imagev2.xmcdn.com/abc.jpg'],
  ['i2.hdslb.com/bfs/face/abc.jpg@48w_48h.webp', 'i2.hdslb.com/bfs/face/abc.jpg'],
  ['img9.doubanio.com/icon/u123.jpg', 'img9.doubanio.com/icon/up123.jpg']
])('prefers a larger portrait for %s and retains the exact fallback', (small, large) => {
  const src = 'https://' + small
  expect(avatarCandidates(src)).toEqual(['https://' + large, src])
})
it('keeps the portrait allowlist separate from ordinary covers', () => {
  const forum = 'https://www.gggmusic.com/upload/avatar/000/1.png'
  expect(picture(forum)).toBeUndefined()
  expect(avatarPicture(forum)).toBe(forum)
  expect(avatarPicture('https://www.gggmusic.com/other/path')).toBeUndefined()
  expect(avatarHeaders(forum)).toEqual({ Referer: 'https://www.gggmusic.com/' })
  expect(avatarHeaders('https://img9.doubanio.com/icon/up1.jpg')).toEqual({
    Referer: 'https://music.douban.com/'
  })
  expect(avatarHeaders('https://img9.doubanio.com.evil.test/icon/up1.jpg')).toBeUndefined()
})
