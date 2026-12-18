import { afterEach, expect, it, vi } from 'vitest'
import { hints } from '../../src/services/sources/qs/hints'
import manifest from '../../src/services/sources/qs/manifest'

afterEach(() => vi.unstubAllGlobals())

it('uses only the ranked Qishui hot words and preserves provider order', async () => {
  expect(manifest.browse).toContain('trends')
  const signal = new AbortController().signal
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe('https://api.qishui.com/luna/search-block')
    expect(init).toMatchObject({ signal, method: 'POST', body: '{}' })
    expect(new Headers(init.headers).get('content-type')).toBe('application/json')
    return Response.json({
      status_info: { status_code: 0 },
      suggest_words: [{ keyword: 'suggestion' }],
      search_chart_block: {
        charts: [
          { title: '其他榜', content: [{ keyword: 'other' }] },
          {
            title: '热搜榜',
            content: ['  <b>音乐</b>', null, {}, 'A &amp; B', '音乐'].map((keyword) => ({ keyword }))
          }
        ]
      }
    })
  })
  vi.stubGlobal('fetch', fetch)
  expect(await hints('trends', '', signal)).toEqual(['音乐', 'A & B'])
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('keeps missing charts empty, rejects upstream errors and propagates cancellation', async () => {
  const controller = new AbortController()
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ suggest_words: [{ keyword: 'suggestion' }] }))
      .mockResolvedValueOnce(Response.json({ status_info: { status_code: 1 } }))
      .mockImplementationOnce((_url, init) => init.signal.throwIfAborted())
  )
  expect(await hints('trends', '', controller.signal)).toEqual([])
  await expect(hints('trends', '', controller.signal)).rejects.toThrow('汽水')
  controller.abort()
  await expect(hints('trends', '', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
})

it('keeps typed Qishui suggestions separate from trends', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    expect(url).toBe('https://api.qishui.com/luna/pc/sug?q=A%26B')
    return Response.json({ sugs: [{ suggestion: 'typed' }] })
  })
  expect(await hints('suggest', 'A&B', new AbortController().signal)).toEqual(['typed'])
})
