import { afterEach, expect, it, vi } from 'vitest'
import { hints } from '../../src/services/sources/kg/hints'
import { kgCatalogue } from '../../src/services/catalogue/kgCatalogue'

afterEach(() => vi.unstubAllGlobals())

it('requests the anonymous Android KG hot chart in provider order without promoted words', async () => {
  const signal = new AbortController().signal
  const fetch = vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input)
    expect(url.origin + url.pathname).toBe('https://gateway.kugou.com/api/v3/search/hot_tab')
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', signal })
    expect(new Headers(init.headers).get('x-router')).toBe('msearch.kugou.com')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      navid: '1',
      plat: '2',
      clientver: '20489',
      signature: expect.stringMatching(/^[a-f0-9]{32}$/)
    })
    expect(url.searchParams.has('userid')).toBe(false)
    expect(url.searchParams.has('apiver')).toBe(false)
    return Response.json({
      status: 1,
      data: {
        list: [
          { name: '飙升榜', keywords: [{ keyword: 'unrelated' }] },
          {
            name: '热搜榜',
            keywords: ['  <b>新歌</b>', undefined, {}, '新歌', 'A &amp; B'].map((keyword) => ({ keyword }))
          }
        ]
      }
    })
  })
  vi.stubGlobal('fetch', fetch)
  expect(await hints('trends', '', signal)).toEqual(['新歌', 'A & B'])
  expect(fetch).toHaveBeenCalledTimes(1)
})

it.each(['empty', 'error'])('falls back to legacy KG trends on %s', async (variant) => {
  const fetch = vi.fn(async (input: string) => {
    if (new URL(input).pathname.endsWith('/hot_tab')) {
      if (variant === 'error') throw new Error('offline')
      return Response.json({ status: 1, data: { list: {} } })
    }
    expect(new URL(input).hostname).toBe('mobiles.kugou.com')
    return Response.json({ status: 1, data: { info: [{ keyword_name: '旧榜' }] } })
  })
  vi.stubGlobal('fetch', fetch)
  expect(await hints('trends', '', new AbortController().signal)).toEqual(['旧榜'])
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('does not send a second request after the user changes source', async () => {
  const request = new AbortController()
  const fetch = vi.fn(async () => {
    request.abort()
    throw request.signal.reason
  })
  vi.stubGlobal('fetch', fetch)
  await expect(hints('trends', '', request.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('keeps the existing client parameters for other KG catalogue requests', async () => {
  vi.stubGlobal('fetch', async (input: string) => {
    expect(Object.fromEntries(new URL(input).searchParams)).toMatchObject({
      apiver: '20',
      userid: '0',
      clientver: '12569'
    })
    return Response.json({ status: 1, data: { list: [] } })
  })
  await kgCatalogue('/v2/getSearchTip', new AbortController().signal)
})
