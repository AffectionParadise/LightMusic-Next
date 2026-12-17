import { it, expect, vi, afterEach } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { publicInfo } from '../../src/main/library/library'

afterEach(() => vi.unstubAllGlobals())
const id = '12345678901234567890'
const query = () => discover('related', 'video.' + id, 1, AbortSignal.timeout(5000), 'HK')
const meta = (key: string) =>
  Response.json({ errno: 0, data: { apiData: { curVideoMeta: { id: key, title: '晴天 & 雨天' } } } })
it('passes the provider title and page for Haokan recommendations without confusing video and profile IDs', async () => {
  const fn = vi.fn(async (input: string, init: RequestInit) => {
    const u = new URL(input)
    if (u.pathname === '/v') return meta(id)
    expect(u.host).toBe('haokan.baidu.com')
    expect(u.pathname).toBe('/videoui/api/videorec')
    expect(init.redirect).toBe('error')
    expect(new Headers(init.headers).get('referer')).toBe('https://haokan.baidu.com/v?vid=' + id)
    expect(Object.fromEntries(u.searchParams)).toEqual({
      title: '晴天 & 雨天',
      vid: id,
      act: 'pcRec',
      pd: 'pc'
    })
    const video = {
      id: '12345678901234567891',
      title: '风声',
      source_name: '小云',
      mthid: '555',
      duration: 30
    }
    return Response.json({
      errno: 0,
      data: { response: { videos: [{ ...video, id }, video, video, { ...video, id: 'bad' }] } }
    })
  })
  vi.stubGlobal('fetch', fn)
  const result = await query()
  expect(fn).toHaveBeenCalledTimes(2)
  expect(result.songs).toHaveLength(1)
  expect(publicInfo(result.songs[0])).toMatchObject({
    video: true,
    resourceId: '12345678901234567891',
    credits: [{ id: '555', name: '小云' }]
  })
})
it('does not query with another title or treat an access page as a JSON list', async () => {
  const fn = vi
    .fn()
    .mockResolvedValueOnce(meta('3'))
    .mockResolvedValueOnce(meta(id))
    .mockResolvedValueOnce(new Response('<html></html>'))
  vi.stubGlobal('fetch', fn)
  await expect(query()).rejects.toThrow('schema id')
  expect(fn).toHaveBeenCalledTimes(1)
  await expect(query()).rejects.toThrow('restricted')
})
