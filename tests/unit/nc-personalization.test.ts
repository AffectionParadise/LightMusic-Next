import { afterEach, expect, it, vi } from 'vitest'
import { browse } from '../../src/services/sources/nc/browse'
import { ncFeed } from '../../src/services/sources/nc/feeds'
import { publishListener } from '../../src/services/integrations/sourceAccount'

const sessions: AbortController[] = []
afterEach(() => sessions.splice(0).forEach((controller) => controller.abort()))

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
