import { expect, it, vi } from 'vitest'
import { account } from '../../src/services/sources/bi/account'
import { accountTargets } from '../../src/main/integrations/accountTargets'

const owner = { id: '71', name: 'Tester' }
function mock(...responses: unknown[]) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    if (!responses.length) throw Error('unexpected')
    return Response.json({ code: 0, data: responses.shift() })
  })
  return { fetch, csrf: async () => '', signal: new AbortController().signal }
}
const key = 'abcdefgh12345678'
const scan =
  'https://account.bilibili.com/h5/account-h5/auth/scan-web?navhide=1&callback=login&from=&qrcode_key=' +
  key

it('renders the current Bilibili QR, maps all poll states and verifies the logged-in user independently', async () => {
  const client = mock(
    { url: scan, qrcode_key: key },
    { code: 86101 },
    { code: 86090 },
    { code: 0, url: 'https://invalid.example/' },
    { mid: 71, uname: 'Tester', isLogin: true }
  )
  const challenge = await account.challenge!(client)
  expect(challenge.image).toMatch(/^data:image\/svg\+xml;base64,/)
  expect(await challenge.check()).toBe('pending')
  expect(await challenge.check()).toBe('scanned')
  expect(await challenge.check()).toBe('confirmed')
  expect(await account.self(client)).toEqual(owner)
  expect(client.fetch.mock.calls.every(([url]) => new URL(url).hostname.endsWith('.bilibili.com'))).toBe(
    true
  )
  const old = await account.challenge!(
    mock(
      {
        url: 'https://passport.bilibili.com/h5-app/passport/login/scan?qrcode_key=' + key,
        qrcode_key: key
      },
      { code: 86038 }
    )
  )
  expect(await old.check()).toBe('expired')
})
it.each([
  scan + '1',
  scan + '&qrcode_key=' + key,
  scan.replace('account.', 'invalid.'),
  scan.replace('login', 'https://invalid.example/'),
  scan.replace('https:', 'http:')
])('rejects unrelated or malformed sign-in links', async (url) => {
  await expect(account.challenge!(mock({ url, qrcode_key: key }))).rejects.toThrow('qrFailed')
})
it('refuses guest profiles and malformed IDs', async () => {
  await expect(account.self(mock({ isLogin: false }))).rejects.toThrow('expired')
  await expect(account.self(mock({ isLogin: true, mid: [71], uname: 'Tester' }))).rejects.toThrow('invalid')
})
it('checks folder ownership, drops removed items and keeps media restrictions', async () => {
  const info = { id: 48, upper: { mid: 71 } }
  const item = { bvid: 'BV1234567', title: 'Sample', type: 2, rights: { pay: 1, download: 0 } }
  const client = mock(
    { list: [{ id: 48, title: 'List', mid: 71, media_count: 4 }] },
    {
      info,
      medias: [item, { ...item, attr: 1 }, { ...item, type: 24 }, { id: 31, type: 12, title: 'Audio' }]
    },
    { info: { ...info, upper: { mid: 9 } }, medias: [] },
    { info, medias: [] },
    { list: [{ mid: 22 }] }
  )
  expect(await account.feed(client, owner, 'playlists', 1)).toMatchObject({ items: [{ playlist: '48' }] })
  expect(await account.feed(client, owner, 'playlist', 1, '48')).toMatchObject({
    missing: 2,
    items: [{ song: { video: true, restricted: true, noDownload: true } }, { song: { title: 'Audio' } }]
  })
  await expect(account.feed(client, owner, 'playlist', 1, '48')).rejects.toThrow('changed')
  await expect(account.feed(client, owner, 'playlist', 1, '49')).rejects.toThrow('changed')
  await expect(account.feed(client, owner, 'playlists', 1)).rejects.toThrow('changed')
})
it('counts absent Bilibili slots separately from invalid items and keeps the next page reachable', async () => {
  const info = { id: 48, upper: { mid: 71 }, media_count: 24 }
  const medias = Array.from({ length: 19 }, (_, i) => ({ id: i + 1, type: 12, title: 'Audio' }))
  const client = mock(
    { info, medias: [...medias.slice(0, 18), { ...medias[18], attr: 1 }], has_more: true },
    { info, medias: medias.slice(0, 4), has_more: false },
    { info, medias: [], has_more: true },
    { info, medias, has_more: false }
  )
  const read = (page: number) => account.feed(client, owner, 'playlist', page, '48')
  expect(await read(1)).toMatchObject({ more: true, missing: 2 })
  expect(await read(2)).toMatchObject({ more: false, missing: 0 })
  expect(await read(1)).toMatchObject({ more: true, missing: 20, items: [] })
  expect(await read(1)).toMatchObject({ more: false, missing: 0 })
})
it('opens the profile of a followed creator by validated mid', async () => {
  const client = mock({
    list: [
      { mid: 45, uname: 'Creator' },
      { mid: ['71'], uname: 'Invalid' }
    ],
    total: 2
  })
  const result = await account.feed(client, owner, 'following', 1)
  expect(result.missing).toBe(1)
  expect(accountTargets('BI', result.items[0]).entity).toEqual({
    kind: 'userId',
    term: '45',
    name: 'Creator'
  })
})
it('uses the history cursor only for the next page of the same account and stops on a repeat', async () => {
  const cursor = { max: 82, business: 'archive', view_at: 1700000000 }
  const page = {
    cursor,
    list: [{ history: { ...cursor, bvid: 'BV123' }, view_at: cursor.view_at, title: 'Clip' }]
  }
  const client = mock(
    page,
    page,
    { count: 0, list: null },
    { wbi_img: { img_url: 'https://i0.hdslb.com/bfs/wbi/0123456789abcdef0123456789abcdef.png', sub_url: 'https://i0.hdslb.com/bfs/wbi/fedcba9876543210fedcba9876543210.png' } },
    { item: [{ goto: 'ad', title: 'Ad' }] }
  )
  const read = (n: number, id = owner.id) => account.feed(client, { ...owner, id }, 'recentVideos', n)
  await expect(read(2)).rejects.toThrow('changed')
  expect(await read(1)).toMatchObject({ more: true, items: [{ playedAt: 1700000000000 }] })
  await expect(read(2, '42')).rejects.toThrow('changed')
  expect(await read(2)).toMatchObject({ more: false })
  expect(client.fetch.mock.calls[1][0]).toContain('max=82&view_at=1700000000')
  expect((await account.feed(client, owner, 'watchLater', 1)).items).toEqual([])
  expect(await account.feed(client, owner, 'suggestedVideos', 1)).toMatchObject({ missing: 1, items: [] })
})

it('maps Bilibili recommendations and followed activity into playable and profile rows', async () => {
  const client = mock(
    { wbi_img: { img_url: 'https://i0.hdslb.com/bfs/wbi/0123456789abcdef0123456789abcdef.png', sub_url: 'https://i0.hdslb.com/bfs/wbi/fedcba9876543210fedcba9876543210.png' } },
    { item: [{ bvid: 'BV1abc', title: '推荐视频', owner: { mid: 45, name: 'Creator' }, duration: '1:02', pic: 'https://i0.hdslb.com/a.jpg' }] },
    {
      items: [
        {
          modules: {
            module_author: { mid: 45, name: 'Creator', pub_ts: 1700000000 },
            module_dynamic: {
              major: {
                archive: {
                  bvid: 'BV2abc',
                  title: '关注视频',
                  author: 'Creator',
                  duration: '2:03',
                  cover: 'https://i0.hdslb.com/following.jpg'
                }
              }
            }
          }
        }
      ],
      offset: 'next',
      has_more: true
    },
    { up_list: [{ mid: 45, uname: 'Creator', face: 'https://i0.hdslb.com/avatar.jpg' }] },
    { items: [{ mid: 46, uname: 'Live creator' }] }
  )
  const recommendation = await account.feed(client, owner, 'suggestedVideos', 1)
  expect(recommendation.items[0]).toMatchObject({ song: { video: true, title: '推荐视频' } })
  expect(accountTargets('BI', recommendation.items[0]).entity).toEqual({
    kind: 'userId',
    term: '45',
    name: 'Creator'
  })
  const dynamics = await account.feed(client, owner, 'followingDynamic', 1)
  expect(dynamics).toMatchObject({
    more: true,
    items: [
      {
        song: {
          video: true,
          title: '关注视频',
          remote: { albumThumbUrl: 'https://i0.hdslb.com/following.jpg' }
        }
      }
    ]
  })
  expect(await account.feed(client, owner, 'recentFollowing', 1)).toMatchObject({
    items: [{ title: 'Creator', profile: '45' }]
  })
  expect(await account.feed(client, owner, 'liveFollowing', 1)).toMatchObject({
    items: [{ title: 'Live creator', profile: '46' }]
  })
})

it('accepts an empty first page numbered zero for Bilibili audio collections', async () => {
  const empty = { curPage: 0, totalSize: 0, data: [] }
  const client = mock(empty, empty, empty)
  expect(await account.feed(client, owner, 'audioCollections', 1)).toEqual({ items: [], missing: 0, more: false })
  expect(await account.likes!(client, owner)).toEqual([])
  await expect(account.like!(client, '13598', true, owner)).rejects.toThrow('unavailable')
  expect(client.fetch).toHaveBeenCalledTimes(3)
})

it.each([
  { page: 2, result: { curPage: 0, totalSize: 0, data: [] } },
  { page: 1, result: { curPage: 0, totalSize: 1, data: [] } },
  { page: 1, result: { curPage: 0, totalSize: 0, data: [{ id: 159, title: '默认收藏' }] } },
  { page: 1, result: { curPage: 0, data: [] } },
  { page: 1, result: { curPage: 2, totalSize: 0, data: [] } }
])('rejects mismatched Bilibili audio collection pages %#', async ({ page, result }) => {
  await expect(account.feed(mock(result), owner, 'audioCollections', page)).rejects.toThrow('changed')
})

it('reads Bilibili audio collections and resolves them for cloud sync', async () => {
  const collections = {
    curPage: 1,
    totalSize: 1,
    data: [{ id: 159, title: '默认收藏', type: 1, song: 2, sids: [13598, 15664] }]
  }
  const client = mock(
    collections,
    collections,
    { id: 13598, title: 'Audio A', author: 'Artist A', duration: 12, cover: 'https://i0.hdslb.com/a.jpg' },
    { id: 15664, title: 'Audio B', author: 'Artist B', duration: 13, cover: 'https://i0.hdslb.com/b.jpg' },
    true,
    collections,
    {}
  )
  expect(await account.feed(client, owner, 'audioCollections', 1)).toMatchObject({
    items: [{ playlist: '159', trackCount: 2 }],
    more: false
  })
  expect(await account.likes!(client, owner)).toEqual(['13598', '15664'])
  expect(await account.resolve!(client, ['13598', '15664'])).toMatchObject([
    { title: 'Audio A', source: 'BI' },
    { title: 'Audio B', source: 'BI' }
  ])
  expect(await account.liked!(client, owner, '13598')).toBe(true)
  await account.like!(client, '13598', false, owner)
  const [, init] = client.fetch.mock.calls.at(-1)!
  const form = new URLSearchParams(String(init?.body))
  expect(form.get('rid')).toBe('13598')
  expect(form.get('type')).toBe('12')
  expect(form.get('del_media_ids')).toBe('159')
})

it('uses the authenticated Bilibili comment action contract for BV targets', async () => {
  const client = mock({ aid: 123 }, {})
  client.csrf = async () => 'csrf'
  await account.comment!(client, owner, {
    source: 'BI',
    revision: 1,
    op: 'comment',
    kind: 'video',
    action: 'like',
    song: 'BV1test',
    comment: '456'
  })
  const [, init] = client.fetch.mock.calls.at(-1)!
  const form = new URLSearchParams(String(init?.body))
  expect(form.get('type')).toBe('1')
  expect(form.get('oid')).toBe('123')
  expect(form.get('rpid')).toBe('456')
  expect(form.get('action')).toBe('1')
})

it('maps account statistics and covers post, reply, unlike and delete comment actions', async () => {
  const client = mock(
    { following: 12, follower: 34, dynamic_count: 56 },
    { vip_status: 1 },
    {},
    {},
    {},
    {}
  )
  client.csrf = async () => 'csrf'
  expect(await account.feed(client, owner, 'accountStats', 1)).toMatchObject({
    items: [{ title: '账号统计', subtitle: '关注 12 · 粉丝 34 · 动态 56 · 大会员' }],
    more: false
  })
  const actions = [
    { action: 'post' as const, content: 'hello' },
    { action: 'reply' as const, comment: '456', content: 'reply' },
    { action: 'unlike' as const, comment: '456' },
    { action: 'delete' as const, comment: '456' }
  ]
  for (const action of actions) {
    await account.comment!(client, owner, {
      source: 'BI',
      revision: 1,
      op: 'comment',
      kind: 'video',
      song: '123',
      ...action
    })
  }
  const forms = client.fetch.mock.calls.slice(-4).map(([, init]) => new URLSearchParams(String(init?.body)))
  expect(forms[0].get('message')).toBe('hello')
  expect(forms[1].get('root')).toBe('456')
  expect(forms[2].get('action')).toBe('0')
  expect(forms[3].get('rpid')).toBe('456')
})

it('renews Bilibili web cookies with the old refresh token and persists the replacement', async () => {
  const calls: { url: string; init?: RequestInit }[] = []
  const setRefreshToken = vi.fn()
  const client = {
    fetch: vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      if (url.includes('/cookie/info'))
        return Response.json({ code: 0, data: { refresh: true, timestamp: Date.now() } })
      if (url.includes('/correspond/1/')) return new Response('<div id="1-name">refresh-csrf-token-123456</div>')
      if (url.endsWith('/cookie/refresh'))
        return Response.json({ code: 0, data: { refresh_token: 'replacement-token' } })
      if (url.endsWith('/confirm/refresh')) return Response.json({ code: 0, data: {} })
      throw Error('unexpected ' + url)
    }),
    csrf: vi.fn().mockResolvedValueOnce('old-csrf').mockResolvedValueOnce('new-csrf'),
    getRefreshToken: vi.fn().mockResolvedValue('old-token'),
    setRefreshToken,
    signal: new AbortController().signal
  }
  await account.renew!(client)
  expect(setRefreshToken).toHaveBeenCalledWith('replacement-token')
  const refresh = calls.find((call) => call.url.endsWith('/cookie/refresh'))
  const confirm = calls.find((call) => call.url.endsWith('/confirm/refresh'))
  const refreshForm = new URLSearchParams(String(refresh?.init?.body))
  expect(Object.fromEntries(refreshForm)).toEqual({
    csrf: 'old-csrf',
    refresh_csrf: 'refresh-csrf-token-123456',
    refresh_token: 'old-token',
    source: 'main_web'
  })
  expect(Object.fromEntries(new URLSearchParams(String(confirm?.init?.body)))).toEqual({
    csrf: 'new-csrf',
    refresh_token: 'old-token'
  })
})

it('reports missing Bilibili refresh credentials separately from platform denial', async () => {
  const client = {
    fetch: vi.fn(),
    csrf: vi.fn(),
    getRefreshToken: vi.fn().mockResolvedValue(undefined),
    signal: new AbortController().signal
  }
  await expect(account.renew!(client)).rejects.toThrow('renewMissingToken')
})

it('keeps Bilibili renewal failures tied to the rejected platform phase', async () => {
  const infoRejected = {
    fetch: vi.fn().mockResolvedValue(Response.json({ code: -400, data: {} })),
    csrf: vi.fn().mockResolvedValue('csrf'),
    getRefreshToken: vi.fn().mockResolvedValue('old-token'),
    signal: new AbortController().signal
  }
  await expect(account.renew!(infoRejected)).rejects.toThrow('renewInfoRejected')

  const refreshRejected = {
    fetch: vi.fn(async (url: string) => {
      if (url.includes('/cookie/info'))
        return Response.json({ code: 0, data: { refresh: true, timestamp: Date.now() } })
      if (url.includes('/correspond/1/')) return new Response('<div id="1-name">refresh-csrf-token-123456</div>')
      return Response.json({ code: -400, data: {} })
    }),
    csrf: vi.fn().mockResolvedValue('csrf'),
    getRefreshToken: vi.fn().mockResolvedValue('old-token'),
    signal: new AbortController().signal
  }
  await expect(account.renew!(refreshRejected)).rejects.toThrow('renewRefreshRejected')
})
