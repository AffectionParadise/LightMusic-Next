import { afterEach, expect, it, vi } from 'vitest'
import { browse } from '../../src/services/sources/nc/browse'
import { ncFeed } from '../../src/services/sources/nc/feeds'
import { account } from '../../src/services/sources/nc/account'
import { recommendedRadios } from '../../src/services/catalogue/neteaseCounts'
import { clearFeedRows } from '../../src/services/catalogue/tagResults'
import { publishListener } from '../../src/services/integrations/sourceAccount'

const sessions: AbortController[] = []
afterEach(() => {
  sessions.splice(0).forEach((controller) => controller.abort())
  clearFeedRows()
  vi.unstubAllGlobals()
})

it('fills only unknown station plays by ID across both personalized views, without reordering or leaking the selection', async () => {
  const session = new AbortController()
  sessions.push(session)
  const data = [
    { id: 19, name: 'A', playCount: 0, programCount: 83 },
    { id: 27, name: 'B', playCount: 0, totalPlayCount: '1.2万' },
    { id: 53, name: 'C', playCount: 0, subCount: 582, programCount: 52 },
    { id: 29, name: 'D', playCount: 300 }
  ]
  const fetch = vi.fn(async () => Response.json({ code: 200, data }))
  const publicRead = vi.fn(async (_url: string) => Response.json({
    code: 200, djRadios: [
      { id: 91, name: 'C', playCount: 250 },
      { id: 27, playCount: 900 },
      { id: '19', playCount: '10,030' },
      { id: 29, playCount: 22 }
    ]
  }))
  vi.stubGlobal('fetch', publicRead)
  const client = { signal: session.signal, fetch, csrf: async () => '' }
  const user = { id: '7', name: 'Account' }
  publishListener('NC', { client, user })
  const page = await account.feed(client, user, 'suggestedRadios', 1)
  expect(page.items.map(row => 'song' in row ? 'unexpected song' : row.plays)).toEqual([10030, 12000, undefined, 300])
  const result = await ncFeed('ncRadio', 1, session.signal)
  expect(result.items.map(row => row.id)).toEqual(['19', '27', '53', '29'])
  expect(result.items.map(row => row.plays)).toEqual([10030, 12000, undefined, 300])
  expect(publicRead).toHaveBeenCalledTimes(1)
  expect(String(publicRead.mock.calls[0][0])).toContain('djradio/hot/v1?offset=0&limit=100')
})

it('keeps usable radio rows on a failed public lookup and honors cancellation', async () => {
  const fetch = vi.fn(async () => Response.json({ code: 500 }))
  vi.stubGlobal('fetch', fetch)
  const session = new AbortController()
  const ready = [{ id: 50, playCount: 8 }, { id: 'invalid', playCount: 0 }]
  expect(await recommendedRadios(ready, session.signal)).toEqual(ready)
  expect(fetch).not.toHaveBeenCalled()
  const rows = [{ id: 50, playCount: 0 }]
  expect(await recommendedRadios(rows, session.signal)).toEqual(rows)
  expect(fetch).toHaveBeenCalledTimes(1)
  session.abort()
  await expect(recommendedRadios(rows, session.signal)).rejects.toMatchObject({ name: 'AbortError' })
})

it('uses the active NetEase account client for recommendation playlists', async () => {
  const session = new AbortController()
  sessions.push(session)
  const fetch = vi.fn(async () =>
    new Response(
      JSON.stringify({
        code: 200,
        recommend: [
          {
            id: 42,
            name: 'For you',
            creator: { userId: 7, nickname: 'Account' },
            trackCount: 12,
            picUrl: 'https://p1.music.126.net/example.jpg'
          }
        ]
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  )
  publishListener('NC', {
    client: { signal: session.signal, fetch, csrf: async () => 'csrf' },
    user: { id: '7', name: 'Account' }
  })

  const result = await browse({
    kind: 'recommended',
    source: 'NC',
    term: '__personalized__',
    page: 1,
    signal: new AbortController().signal,
    aggregate: false
  })

  expect(fetch).toHaveBeenCalledTimes(1)
  const calls = fetch.mock.calls as unknown as [string, RequestInit][]
  expect(calls[0][0]).toContain('/weapi/v1/discovery/recommend/resource')
  expect(result.items).toMatchObject([{ id: '42', kind: 'playlist', name: 'For you', source: 'NC' }])
})

it('routes the existing personalized catalogue feeds through the account client', async () => {
  const session = new AbortController()
  sessions.push(session)
  const fetch = vi.fn(async (url: string) => {
    const payload = url.includes('djradio')
      ? { code: 200, data: [] }
      : { code: 200, data: { dailySongs: [] }, result: [] }
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  })
  publishListener('NC', {
    client: { signal: session.signal, fetch, csrf: async () => '' },
    user: { id: '7', name: 'Account' }
  })
  const signal = new AbortController().signal
  await ncFeed('ncSongs', 1, signal)
  await ncFeed('ncPrograms', 1, signal)
  await ncFeed('ncMv', 1, signal)
  await ncFeed('ncRadio', 1, signal)

  const urls = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([url]) => url)
  expect(urls.map((url) => new URL(url).pathname)).toEqual([
    '/weapi/v3/discovery/recommend/songs',
    '/weapi/personalized/djprogram',
    '/weapi/personalized/mv',
    '/weapi/djradio/personalize/rcmd'
  ])
})
