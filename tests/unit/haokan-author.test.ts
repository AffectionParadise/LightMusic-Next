import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { userInfo } from '../../src/services/catalogue/userInfo'

const signal = () => new AbortController().signal
const videos = (id: string, page = 1, request = signal()) => discover('userId', id, page, request, 'HK')
const poster = 'https://f7.baidu.com/it/u=123,456&fm=222&app=106&f=JPEG'
const content = {
  vid: '18446744073709551613',
  title: '作品',
  poster: poster + '@s_0,w_660,h_370,q_80,f_auto',
  duration: '04:13',
  playcnt: '1555'
}

function profile(id: string, video: unknown, name = '作者') {
  const data = JSON.stringify({ author_info: { id, name, fansCnt: 71, extra: { vip: false } }, video })
  return new Response(
    '<script>window.unrelated={"author_info":{"id":"000","name":"其他"}}</script>' +
      '<script id="_page_data"> window.__PRELOADED_STATE__ = ' +
      data +
      '; document.querySelector("body");</script>'
  )
}

function deferred() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('临时故障使用同一作者的主页首屏，续页沿用其完整游标和署名', async () => {
  const id = '1607486455288241'
  const cursor = '179738734803545512'
  const read = vi.fn(async (raw: string) => {
    const url = new URL(raw)
    if (url.pathname === '/author/' + id)
      return profile(id, { results: [{ content }], ctime: cursor, has_more: 1 })
    expect(url.pathname).toBe('/web/author/listall')
    expect(url.searchParams.get('app_id')).toBe(id)
    if (!url.searchParams.get('ctime')) return Response.json({ errno: 101007 })
    expect(url.searchParams.get('ctime')).toBe(cursor)
    return Response.json({ errno: 0, data: { results: [{ ...content, vid: 22 }], ctime: cursor } })
  })
  vi.stubGlobal('fetch', read)
  const [summary, first] = await Promise.all([userInfo('HK', id, signal()), videos(id)])
  expect(summary.item).toMatchObject({ id, name: '作者', userStats: { fans: 71 } })
  expect(first).toMatchObject({
    more: true,
    songs: [
      {
        artist: '作者',
        duration: 253,
        remote: { id: content.vid, albumThumbUrl: poster, playCount: 1555, credits: [{ id, name: '作者' }] }
      }
    ]
  })
  expect(await videos(id, 2)).toMatchObject({
    more: false,
    songs: [{ artist: '作者', remote: { id: '22' } }]
  })
  expect(read).toHaveBeenCalledTimes(3)
})

it('按编号先取作品时，紧随其后的资料卡复用同一次主页，手动刷新仍重新获取', async () => {
  const id = 'author-123'
  const read = vi.fn(async (url: string) =>
    url.includes('listall') ? Response.json({ errno: 101007 }) : profile(id, { results: [content], anti: '0' })
  )
  vi.stubGlobal('fetch', read)
  expect((await videos(id)).songs).toHaveLength(1)
  expect((await userInfo('HK', id, signal())).item.name).toBe('作者')
  expect(read).toHaveBeenCalledTimes(2)
  await userInfo('HK', id, signal())
  expect(read).toHaveBeenCalledTimes(3)
})

it('主目录优先，补查署名不替换作品，忽略异主、重复行及未获许可的封面', async () => {
  const id = '545'
  const rows = [
    { ...content, third_id: 'other' },
    { ...content, vid: 2, poster: content.poster + '?token=bad', is_preview: 1 },
    { ...content, vid: 2 },
    { ...content, vid: 3, poster: content.poster.replace('f7.', 'other.') },
    { ...content, vid: 4, poster: '', cover_src_pc: content.poster, canDownload: 0 }
  ]
  const read = vi.fn(async (raw: string) =>
    raw.endsWith('/author/' + id)
      ? profile(id, { results: [{ content }] })
      : Response.json({ errno: 0, data: { results: rows, ctime: 12, has_more: '0' } })
  )
  vi.stubGlobal('fetch', read)
  const page = await videos(id)
  expect(page.more).toBe(false)
  expect(page.songs.map((song) => song.remote?.id)).toEqual(['2', '3', '4'])
  expect(page.songs.map((song) => song.remote?.albumThumbUrl)).toEqual([undefined, undefined, poster])
  expect(page.songs[0]).toMatchObject({ restricted: true, noDownload: true, artist: '作者' })
  expect(page.songs[2].noDownload).toBe(true)
  expect(read).toHaveBeenCalledTimes(2)
})

it('作者身份不符、作品结构缺失与作者真实空目录分开处理', async () => {
  const read = vi.fn(async (raw: string) => {
    if (raw.includes('/web/')) return Response.json({ errno: 101007 })
    if (raw.endsWith('/wrong')) return profile('other', { results: [{ content }] })
    if (raw.endsWith('/bad')) return profile('bad', { recommend: [{ content }] })
    if (raw.endsWith('/restricted')) return profile('restricted', { anti: true, results: [] })
    if (raw.endsWith('/missing')) return Response.json({ video: [], author_info: [] })
    return profile('empty', { results: [], has_more: 0 })
  })
  vi.stubGlobal('fetch', read)
  await expect(videos('wrong')).rejects.toThrow('schema id')
  await expect(videos('bad')).rejects.toThrow('schema')
  await expect(videos('restricted')).rejects.toThrow('restricted')
  await expect(videos('missing')).rejects.toThrow('catalogue missing')
  expect(await videos('empty')).toMatchObject({ more: false, songs: [] })
})

it('主目录受限、限流、无此作者或协议异常时不改查主页', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ errno: 101007, data: { anti: true } }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ errno: 101001 }))
    .mockResolvedValueOnce(
      Response.json({ errno: 0, data: { results: [{ vid: 'bad', title: '未验证', author: '甲' }] } })
    )
  vi.stubGlobal('fetch', read)
  for (const error of ['restricted', 'HTTP 429', 'catalogue missing', 'schema'])
    await expect(videos('notFound')).rejects.toThrow(error)
  expect(read).toHaveBeenCalledTimes(4)
})

it('续页只补查一次原游标，失败仍允许用户重试，不得退回首屏', async () => {
  const page = (vid: number) =>
    Response.json({
      errno: 0,
      data: { results: [{ vid, title: '作品', author: '甲' }], ctime: 29 }
    })
  const read = vi
    .fn()
    .mockResolvedValueOnce(page(1))
    .mockResolvedValueOnce(Response.json({ errno: 101007 }))
    .mockResolvedValueOnce(Response.json({ errno: 101007 }))
    .mockResolvedValueOnce(page(2))
  vi.stubGlobal('fetch', read)
  await videos('retry')
  await expect(videos('retry', 2)).rejects.toThrow('network')
  expect(read).toHaveBeenCalledTimes(3)
  expect((await videos('retry', 2)).songs[0].remote?.id).toBe('2')
  const keys = read.mock.calls.map(([raw]) => new URL(raw).searchParams.get('ctime'))
  expect(keys).toEqual(['', '29', '29', '29'])
})

it('取消一个摘要不影响另一读者，全部取消后旧结果不得覆盖新主页', async () => {
  const first = deferred()
  const second = deferred()
  const read = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockResolvedValueOnce(profile('shared', { results: [{ content }] }, '新作者'))
    .mockResolvedValueOnce(Response.json({ errno: 101007 }))
  vi.stubGlobal('fetch', read)
  const control = new AbortController()
  const copy = userInfo('HK', 'shared', control.signal)
  const shared = userInfo('HK', 'shared', signal())
  control.abort()
  await expect(copy).rejects.toMatchObject({ name: 'AbortError' })
  expect(read.mock.calls[0][1].signal.aborted).toBe(false)
  first.resolve(profile('shared', { results: [] }))
  expect((await shared).item.name).toBe('作者')
  const canceled = new AbortController()
  const stale = userInfo('HK', 'shared', canceled.signal)
  canceled.abort()
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
  expect(read.mock.calls[1][1].signal.aborted).toBe(true)
  expect((await userInfo('HK', 'shared', signal())).item.name).toBe('新作者')
  second.resolve(profile('shared', { results: [] }, '旧作者'))
  expect((await videos('shared')).songs[0].artist).toBe('新作者')
  expect(read).toHaveBeenCalledTimes(4)
})
