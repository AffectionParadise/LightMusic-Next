import { expect, it, vi } from 'vitest'
import { account } from '../../src/services/sources/xm/account'
import { accountTargets } from '../../src/main/integrations/accountTargets'
import type { AccountClient } from '../../src/services/integrations/sourceAccount'

const user = { id: '123', name: 'Example' }
function fixture(...data: unknown[]) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json(data.shift()))
  const client: AccountClient = { signal: new AbortController().signal, fetch, csrf: async () => '' }
  return { client, fetch }
}

it('accepts only the issued QR, waits for confirmation and binds the verified owner', async () => {
  const qrId = '1234567890abcdef1234567890abcdef'
  const challenge = { ret: 0, qrId, img: 'iVBORw0KGgoAAA==' }
  const { client, fetch } = fixture(
    { ...challenge, qrId: '../untrusted' },
    challenge,
    { ret: 32000 },
    { ret: 32001 },
    challenge,
    { ret: 0, uid: 123 },
    { ret: 200, data: { uid: 456, nickname: 'Different' } }
  )
  await expect(account.challenge!(client)).rejects.toThrow('qrFailed')
  const first = await account.challenge!(client)
  expect(first.image).toBe('data:image/png;base64,' + challenge.img)
  expect(await first.check()).toBe('pending')
  expect(fetch.mock.calls[2][0]).toContain('https://passport.ximalaya.com/web/qrCode/check/' + qrId + '/')
  expect(await first.check()).toBe('expired')
  expect(await (await account.challenge!(client)).check()).toBe('confirmed')
  await expect(account.self(client)).rejects.toThrow('expired')
})

it('uses only a verified current user and never projects private fields', async () => {
  const { client, fetch } = fixture(
    { ret: 401, isNeedLogin: true },
    { ret: 200, data: { nickname: 'guest' } },
    { ret: 200, data: { uid: 123, nickname: 'Example', isLoginBan: true } },
    {
      ret: 200,
      data: { uid: 123, nickname: 'Example', mobile: 'private', logoPic: 'https://invalid.example/a' }
    }
  )
  await expect(account.self(client)).rejects.toThrow('expired')
  await expect(account.self(client)).rejects.toThrow('invalid')
  await expect(account.self(client)).rejects.toThrow('expired')
  await expect(account.self(client)).resolves.toEqual(user)
  expect(fetch.mock.calls[0][0]).toBe('https://www.ximalaya.com/revision/main/getCurrentUser')
})

it('opens subscriptions and recommendations as radio details, not music releases', async () => {
  const row = { id: 35, title: 'Talk', trackCount: 12, anchor: { anchorNickName: 'Host' } }
  const { client, fetch } = fixture(
    {
      ret: 200,
      data: { albumsInfo: [row, row, { id: 'fm_5', title: 'Live' }], pageNum: 1, totalCount: 35 }
    },
    { ret: 200, data: { albumsInfo: [row] } },
    { ret: 200, data: { albumList: [{ albumId: 8, albumTitle: 'Book' }], totalCount: 1 } }
  )
  const page = await account.feed(client, user, 'radios', 1)
  expect(page).toMatchObject({
    missing: 2,
    more: true,
    items: [{ title: 'Talk', trackCount: 12, subtitle: 'Host' }]
  })
  expect(accountTargets('XM', page.items[0]).entity).toEqual({ kind: 'radioId', term: '35', name: 'Talk' })
  expect(accountTargets('XM', { title: 'Fake', entity: { kind: 'albumId', id: '35' } })).toEqual({})
  expect((await account.feed(client, user, 'suggestedRadios', 1)).items).toEqual(page.items)
  expect((await account.feed(client, user, 'suggestedRadios', 2)).items).toEqual([])
  expect(await account.feed(client, user, 'purchasedAlbums', 1)).toMatchObject({
    items: [{ title: 'Book', entity: { kind: 'radioId', id: '8' } }],
    more: false
  })
  expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    '/revision/my/getSubscriptionBySubAt',
    '/revision/my/getRecommendAlbum',
    '/revision/my/getHasBroughtAlbums'
  ])
})

it('distinguishes empty pages, access changes, bad data and cancellation', async () => {
  const { client, fetch } = fixture(
    { ret: 200, data: { albumsInfo: [] } },
    { ret: 200, data: { uid: 234, albumsInfo: [] } },
    { ret: 200, data: { albumsInfo: [], pageNum: 1 } },
    { ret: 200, data: { riskLevel: 1 } },
    { ret: 200, data: {} }
  )
  expect(await account.feed(client, user, 'radios', 1)).toEqual({ items: [], more: false, missing: 0 })
  await expect(account.feed(client, user, 'radios', 1)).rejects.toThrow('changed')
  await expect(account.feed(client, user, 'radios', 2)).rejects.toThrow('invalid')
  await expect(account.feed(client, user, 'radios', 1)).rejects.toThrow('unavailable')
  await expect(account.feed(client, user, 'radios', 1)).rejects.toThrow('invalid')
  await expect(account.feed(client, user, 'likes', 1)).rejects.toThrow('unsupported')
  await expect(account.self({ ...client, signal: AbortSignal.abort() })).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(fetch).toHaveBeenCalledTimes(5)
})
