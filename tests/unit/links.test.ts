import { it, expect, vi, afterEach } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { canComment, commentTerm } from '../../src/shared/comments'
import { relatedTerm } from '../../src/shared/related'
import { remoteTrack } from '../../src/services/media/remote'
const signal = () => AbortSignal.timeout(5000)
afterEach(() => vi.unstubAllGlobals())
it('keeps source and resource kind when a video shares the ID of a track', async () => {
  const t = { ...remoteTrack('NC', '123', 'test', 'artist', '', 1, true)[0], resourceId: '123' }
  expect(canComment(t)).toBe(true)
  expect(commentTerm(t, false)).toBe('new.video.123')
  expect(relatedTerm(t)).toBe('video.123')
  const fn = vi.fn(async (_url: string) =>
    Response.json({
      code: 200,
      more: true,
      comments: [
        {
          user: { nickname: 'user' },
          content: 'hi',
          beReplied: [{ user: { nickname: 'other' }, content: 'reply' }]
        }
      ]
    })
  )
  vi.stubGlobal('fetch', fn)
  const data = await discover('comments', commentTerm(t, false), 2, signal(), t.source)
  expect(fn.mock.calls[0][0]).toContain('R_MV_5_123?limit=30&offset=30')
  expect(data.notes).toEqual(['user · hi\n↳ other · reply'])
  expect(data.more).toBe(true)
})
it('maps QQ song MID and respects zero-based pages and latest comment limits', async () => {
  const fn = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code: 0, req: { code: 0, data: { track_info: { id: 88 } } } }))
    .mockResolvedValueOnce(
      Response.json({
        comment: { commentlist: [{ nick: 'reader', rootcommentcontent: 'test' }], commenttotal: 26 }
      })
    )
  vi.stubGlobal('fetch', fn)
  const data = await discover('comments', 'new.song.AA1', 2, signal(), 'QQ')
  expect(fn.mock.calls[1][0]).toContain('topid=88&loginUin=0&cmd=8&pagenum=1&pagesize=25')
  expect(data.notes).toEqual(['reader · test'])
  expect(data.more).toBe(false)
})
it.each(['KW', 'ME', 'HK', 'BI', 'MG', 'QQ', 'NC', 'DB', 'FS', 'KG', 'XM', 'QS', 'GG', 'HF'])(
  'rejects invalid comment targets without accessing %s',
  async (source) => {
    const fn = vi.fn()
    vi.stubGlobal('fetch', fn)
    await expect(discover('comments', 'new.song.1?other=2', 1, signal(), source)).rejects.toThrow()
    expect(fn).not.toHaveBeenCalled()
  }
)
it('keeps artist recommendations separate from music and video', async () => {
  const fn = vi.fn(async () => Response.json({ singers: { items: [{ mid: 'a', name: 'singer' }] } }))
  vi.stubGlobal('fetch', fn)
  const data = await discover('related', 'artist.A', 1, signal(), 'QQ')
  expect(data.items[0]).toMatchObject({ source: 'QQ', id: 'a', kind: 'artist' })
  await expect(discover('related', 'song.A', 1, signal(), 'QQ')).rejects.toThrow()
  expect(fn).toHaveBeenCalledTimes(1)
})
it('requires a terminal QQ singer group before showing an empty recommendation list', async () => {
  const read = () => discover('related', 'artist.A', 1, signal(), 'QQ')
  const singers = { items: null, hasmore: 0 }
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ singers }))
  vi.stubGlobal('fetch', fetch)
  await expect(read()).resolves.toMatchObject({ items: [], songs: [] })
  for (const invalid of [
    { singers: { hasmore: 0 } },
    { singers: { items: null } },
    { singers: { items: null, hasmore: 1 } },
    { singers: { items: {}, hasmore: 0 } },
    { code: 403, singers }
  ]) {
    fetch.mockResolvedValueOnce(Response.json(invalid))
    await expect(read()).rejects.toThrow('schema')
  }
})
it('uses the Java web recommendation routes and reports a login requirement without retrying', async () => {
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.method).toBe('POST')
    expect(init?.body).toBeInstanceOf(URLSearchParams)
    expect(url).toBe('https://music.163.com/weapi/discovery/simiArtist')
    return Response.json({ code: 301 })
  })
  vi.stubGlobal('fetch', f)
  await expect(discover('related', 'artist.32', 1, signal(), 'NC')).rejects.toThrow('restricted')
  expect(f).toHaveBeenCalledTimes(1)
})
it('preserves playlist recommendations if the separate song lookup fails', async () => {
  vi.stubGlobal('fetch', async (url: string) =>
    url.includes('simiSong')
      ? new Response(null, { status: 503 })
      : Response.json({ code: 200, playlists: [{ id: 101, name: 'new' }] })
  )
  const data = await discover('related', 'song.55', 1, signal(), 'NC')
  expect(data.items[0]).toMatchObject({ source: 'NC', id: '101', kind: 'playlist' })
  expect(data.songs).toEqual([])
})
it('returns related ME shows and tracks together', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ info: { dramas: [{ id: 1, name: 'show' }], sounds: [{ id: 2, soundstr: 'episode' }] } })
  )
  const data = await discover('related', 'song.22', 1, signal(), 'ME')
  expect(data.items[0]).toMatchObject({ source: 'ME', kind: 'radio' })
  expect(data.songs[0]).toMatchObject({ source: 'ME', title: 'episode' })
})
it('handles Kuwo ranking comments and cleans markup without interpreting it', async () => {
  const fn = vi.fn(async (_url: string) =>
    Response.json({ rows: [{ u_name: 'user', msg: '<strong>hi</strong>', like_num: 1 }] })
  )
  vi.stubGlobal('fetch', fn)
  const data = await discover('comments', 'hot.rank.123', 1, signal(), 'KW')
  expect(fn.mock.calls[0][0]).toContain('digest=2&sid=123&type=get_rec_comment')
  expect(data.notes).toEqual(['user · hi  ♡ 1'])
})
