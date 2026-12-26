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
  const client = mock(page, page, { count: 0, list: null }, { item: [{ goto: 'ad', title: 'Ad' }] })
  const read = (n: number, id = owner.id) => account.feed(client, { ...owner, id }, 'recentVideos', n)
  await expect(read(2)).rejects.toThrow('changed')
  expect(await read(1)).toMatchObject({ more: true, items: [{ playedAt: 1700000000000 }] })
  await expect(read(2, '42')).rejects.toThrow('changed')
  expect(await read(2)).toMatchObject({ more: false })
  expect(client.fetch.mock.calls[1][0]).toContain('max=82&view_at=1700000000')
  expect((await account.feed(client, owner, 'watchLater', 1)).items).toEqual([])
  expect(await account.feed(client, owner, 'suggestedVideos', 1)).toMatchObject({ missing: 1, items: [] })
})
