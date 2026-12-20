import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function programmeSites() {
  const calls: URL[] = []
  const qqQueries: unknown[] = []
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  const deadline = new AbortController()
  timeout.mockImplementation((ms) => (ms === 6000 ? deadline.signal : new AbortController().signal))
  vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
    const url = new URL(input)
    calls.push(url)
    if (url.hostname === 'u.y.qq.com' && url.pathname === '/cgi-bin/musics.fcg')
      qqQueries.push(JSON.parse(String(options.body)).req.param)
    if (url.pathname === '/sound/getcatalogleaves')
      return Response.json([{ son: { a: { catalog_name: '原创音乐', id: 91 } } }])
    if (url.pathname === '/sound/getsearch')
      return Response.json({
        info: { Datas: [{ id: 33, soundstr: '广播', username: '主播', duration: 54000 }] }
      })
    if (url.hostname === 'www.ximalaya.com')
      return new Promise((_, reject) => {
        const stop = () => reject(new DOMException('cancel', 'AbortError'))
        options.signal?.addEventListener('abort', stop, { once: true })
        if (options.signal?.aborted) stop()
      })
    return new Response(null, { status: 403 })
  })
  return { deadline, timeout, calls, qqQueries }
}
it('uses one six-second budget for all programme sources while retaining timely results and categories', async () => {
  const { deadline, timeout, qqQueries } = programmeSites()
  const job = discover('programSearch', '音乐', 1, new AbortController().signal, 'ALL')
  await new Promise<void>((resolve) => setImmediate(resolve))
  deadline.abort()
  const data = await job
  expect(timeout.mock.calls.filter(([n]) => n === 6000)).toHaveLength(1)
  expect(qqQueries).toEqual([expect.objectContaining({ search_type: 18, query: '音乐', page_num: 1 })])
  expect(data.failed?.sort()).toEqual(['NC', 'QQ', 'XM'])
  expect(data.categories).toEqual(['原创音乐'])
  expect(data.songs.map((t) => t.source)).toEqual(['ME'])
})
it('applies only recognised subcategories, carries their IDs to later pages, and does not query unrelated sites', async () => {
  const { calls } = programmeSites()
  const request = (tag: string) =>
    discover('programSearch', '音乐', 2, new AbortController().signal, 'ALL', false, tag)
  const data = await request('原创音乐')
  expect(data.songs).toHaveLength(1)
  expect(calls.every((url) => url.hostname === 'www.missevan.com')).toBe(true)
  const last = calls.at(-1)!
  expect(last.searchParams.get('cid')).toBe('91')
  expect(last.searchParams.get('p')).toBe('2')
  const before = calls.length
  await expect(request('不存在')).rejects.toThrow('schema category')
  expect(calls.length).toBe(before)
})
it('discards a superseded query instead of returning the old partial programme list', async () => {
  programmeSites()
  const controller = new AbortController()
  const job = discover('programSearch', '音乐', 1, controller.signal, 'ALL')
  await new Promise<void>((resolve) => setImmediate(resolve))
  controller.abort()
  await expect(job).rejects.toMatchObject({ name: 'AbortError' })
})
