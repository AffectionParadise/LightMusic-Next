import { describe, expect, it, vi, afterEach } from 'vitest'
import { accountSchema } from '../../src/main/integrations/sourceAccounts'
import { account as kg } from '../../src/services/sources/kg/account'
import { account as qs } from '../../src/services/sources/qs/account'
import { bindKugou, kugouSession } from '../../src/services/integrations/kgSession'
import { comments } from '../../src/services/catalogue/comments'
import { kgTracker } from '../../src/services/media/mediaRequests'
import { publishListener } from '../../src/services/integrations/sourceAccount'
import { kgCommentTarget } from '../../src/shared/comments'

const user = { id: '7', name: 'me' }
const ok = (data: object) => ({ status: 1, error_code: 0, data })
const hash = 'a'.repeat(32)
const fixture = (...replies: unknown[]) => {
  const controller = new AbortController()
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    if (!replies.length) throw Error('unexpected call')
    return Response.json(replies.shift())
  })
  const client = { signal: controller.signal, csrf: async () => '', fetch }
  bindKugou(client, { userid: '7', name: 'me', mid: 'device', token: 'fixture' })
  return { client, controller }
}
const heart = { listid: 23, is_def: 2, type: 0, is_del: 0, is_mine: 0, list_create_userid: 7, count: 1 }
const all = ok({ userid: 7, info: [{ ...heart, is_def: 1, listid: 1 }, heart] })
const member = ok({ userid: 7, listid: 23, info: [{ fileid: 109, mixsongid: 13 }] })
afterEach(() => vi.unstubAllGlobals())
describe('Kugou account', () => {
  it('sends the cloud list request with a full-length session, never leaking it into the URL', async () => {
    const { client } = fixture()
    const session = kugouSession(client)
    session.userid = '1234567890'
    session.token = 'x'.repeat(64)
    await expect(kg.feed(client, { ...user, id: session.userid }, 'cloud', 1)).rejects.toThrow(
      'unexpected call'
    )
    expect(client.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = client.fetch.mock.calls[0]
    expect(new URL(url).pathname).toBe('/v1/get_list')
    expect(url).not.toContain(session.token)
    expect(options.method).toBe('POST')
    session.token = 'x'.repeat(512)
    await expect(kg.feed(client, { ...user, id: session.userid }, 'cloud', 1)).rejects.toThrow(
      'unavailable'
    )
    expect(client.fetch).toHaveBeenCalledTimes(1)
  })
  it('requires an explicit registration option and rejects an unverified device', async () => {
    const login = { op: 'login', revision: 0, registerDevice: true }
    expect(accountSchema.safeParse({ ...login, source: 'KG' }).success).toBe(true)
    expect(accountSchema.safeParse({ ...login, source: 'QS' }).success).toBe(false)
    const { client } = fixture({ status: 0 })
    await expect(kg.challenge!(client, true)).rejects.toThrow()
    expect(client.fetch).toHaveBeenCalledTimes(1)
    expect(client.fetch.mock.calls[0][0]).toMatch(
      /^https:\/\/userservice\.kugou\.com\/risk\/v3\/r_register_dev/
    )
  })
  it('selects only the owner heart list and deletes by cloud file ID', async () => {
    const { client } = fixture(all, member, ok({}))
    await kg.like!(client, '13', false, user)
    const [url, init] = client.fetch.mock.calls[2]
    expect(new URL(url).pathname).toBe('/v4/delete_songs')
    expect(JSON.parse(String(init.body))).toMatchObject({ listid: 23, data: [{ fileid: 109 }] })
  })
  it('does not interpret a denied or partial inventory as an empty heart list', async () => {
    for (const r of [
      { status: 0, error_code: 20028 },
      ok({ info: [] }),
      ok({ userid: 8, info: [{ mixsongid: 13 }] }),
      ok({ listid: 9, info: [{ mixsongid: 13 }] }),
      ok({ info: [{ mixsongid: 13, fileid: 0 }] })
    ]) {
      const { client } = fixture(all, r)
      await expect(kg.like!(client, '13', false, user)).rejects.toThrow()
      expect(client.fetch).toHaveBeenCalledTimes(2)
    }
    for (const info of [
      [heart, heart],
      [{ ...heart, list_create_userid: 8 }],
      [{ ...heart, is_def: 1, name: '我喜欢' }]
    ]) {
      const { client } = fixture(ok({ userid: 7, info }))
      await expect(kg.likes!(client, user)).rejects.toThrow('changed')
      expect(client.fetch).toHaveBeenCalledTimes(1)
    }
    const { client } = fixture(
      ok({ userid: 7, info: [{ ...heart, count: 2 }] }),
      ok({ info: [{ mixsongid: 1 }, { mixsongid: 1 }] })
    )
    await expect(kg.likes!(client, user)).rejects.toThrow('changed')
  })
  it('loads historical recommendation details and keeps durations in seconds', async () => {
    const song = { mixsongid: 75, songname: 'song', singername: 'artist', hash, time_length: 197 }
    const { client } = fixture(
      ok({
        lists: [{ date: '2026-12-20', history_name: 'weekly', song_list: [] }, { date: '2026-12-19' }]
      }),
      ok({ lists: [{ song_list: [song] }] })
    )
    const data = await kg.feed(client, user, 'dailyHistory', 1)
    expect(data).toMatchObject({ items: [{ song: { title: 'song', duration: 197 } }], more: true })
    expect(new URL(client.fetch.mock.calls[1][0]).searchParams.get('mode')).toBe('song')
  })
  it('does not confuse successful revalidation with a new token or allow another account', async () => {
    for (const [reply, error] of [
      [{ userid: 9, token: 'new' }, 'expired'],
      [{ userid: 7, token: 'fixture' }, 'renewUnchanged'],
      [{}, 'renewDenied']
    ] as const) {
      const { client } = fixture(ok(reply))
      await expect(kg.renew!(client)).rejects.toThrow(error)
      expect(kugouSession(client).token).toBe('fixture')
    }
    const { client, controller } = fixture(ok({ userid: 7, token: 'new' }))
    await kg.renew!(client)
    expect(kugouSession(client).token).toBe('new')
    expect(client.fetch.mock.calls[0][0]).toMatch(/^https:\/\/gateway\.kugou\.com\/v5\/login_by_token/)
    controller.abort()
    expect(() => kugouSession(client)).toThrow('expired')
  })
  it('scopes playback and download requests to the active client and correct purpose', async () => {
    const { client, controller } = fixture({ status: 1 }, { status: 1 })
    publishListener('KG', { client, user })
    try {
      for (const purpose of ['play', 'download'] as const)
        await kgTracker(hash, 128000, client.signal, undefined, purpose)
      expect(
        client.fetch.mock.calls.map(([url]) => {
          const u = new URL(url)
          expect(u.origin).toBe('https://gateway.kugou.com')
          expect(u.searchParams.get('token')).toBe('fixture')
          return u.searchParams.get('behavior')
        })
      ).toEqual(['play', 'download'])
    } finally {
      controller.abort()
    }
  })
  it('requires a viewed, rechecked comment and its original owner for deletion', async () => {
    const row = {
      id: 22,
      user_name: 'author',
      user_id: 7,
      content: 'hello',
      special_child_id: '10',
      like: { haslike: true, likenum: 3 },
      code: 'fc4be23b4e972707f36b8a828a93ba8a'
    }
    const page = { status: 1, count: 1, childrenid: '10', list: [row] }
    const { client } = fixture(page, { ...page, list: [{ ...row, user_id: 8 }] }, page, { status: 1 })
    const term = 'new.song.13~' + hash
    expect(kgCommentTarget(term)).toEqual({ kind: 'song', id: '13' })
    expect(kgCommentTarget('hot.song.13~' + hash)).toBeUndefined()
    const q = {
      op: 'comment',
      source: 'KG',
      revision: 1,
      kind: 'song',
      song: '13',
      action: 'delete',
      comment: '22'
    } as const
    expect(accountSchema.safeParse({ ...q, action: 'like' }).success).toBe(false)
    await expect(kg.comment!(client, user, q)).rejects.toThrow('changed')
    const view = await comments('KG', term, 1, client.signal, client)
    expect(view.threads?.[0]).toMatchObject({ mine: true, likedByMe: true })
    await expect(kg.comment!(client, user, q)).rejects.toThrow('unsupported')
    expect(client.fetch).toHaveBeenCalledTimes(2)
    await kg.comment!(client, user, q)
    const p = new URL(client.fetch.mock.calls[3][0]).searchParams
    expect(p.get('childrenid')).toBe('10')
    expect(p.get('r')).toBe('commentsv2/delcomment')
  })
  it('binds posts and top-level replies to the provider pool, never lifting the comment ID into the resource ID', async () => {
    const page = {
      status: 1,
      count: 1,
      childrenid: '18',
      list: [
        {
          id: 22,
          user_id: 9,
          user_name: 'Reader',
          content: 'Test',
          special_child_id: '18',
          code: 'fc4be23b4e972707f36b8a828a93ba8a'
        }
      ]
    }
    const { client } = fixture(page, { status: 1 }, page, { status: 1 })
    const q = {
      op: 'comment',
      source: 'KG',
      revision: 1,
      kind: 'song',
      song: '13',
      content: 'fixture'
    } as const
    await kg.comment!(client, user, { ...q, action: 'post' })
    await kg.comment!(client, user, { ...q, action: 'reply', comment: '22' })
    const [url, init] = client.fetch.mock.calls[1]
    expect(new URL(url).searchParams.get('childrenid')).toBe('18')
    expect(JSON.parse(String(init.body))).toMatchObject({
      data: { album_audio_id: '13', content: 'fixture' }
    })
    const reply = new URL(client.fetch.mock.calls[3][0]).searchParams
    expect(reply.get('tid')).toBe('22')
    expect(reply.get('childrenid')).toBe('18')
    expect(reply.get('r')).toBe('commentsv2/reply')
    await expect(
      kg.comment!(client, user, { ...q, song: '42', action: 'reply', comment: '22' })
    ).rejects.toThrow('changed')
  })
  it('preserves the authenticated FM song and handles zero-length social responses', async () => {
    const { client } = fixture(
      ok({ song_list: [{ songname: 'song', singername: 'artist', mixsongid: 7, hash, time_length: 88 }] }),
      ok({ total: 0, lists: {} }),
      ok({ total: 0, lists: null }),
      ok({ goods: [], total: 0 })
    )
    expect((await kg.feed(client, user, 'fm', 1)).items[0]).toMatchObject({
      song: { remote: { id: '7' }, duration: 88 }
    })
    for (const feed of ['following', 'followers', 'purchasedAlbums'] as const)
      expect(await kg.feed(client, user, feed, 1)).toMatchObject({ items: [], more: false })
  })
  it('accepts a zero-count liked video response with no list, never a missing positive list', async () => {
    const { client } = fixture(ok({ count: 0 }), ok({ count: 2 }))
    expect(await kg.feed(client, user, 'likedVideos', 1)).toMatchObject({ items: [], more: false })
    await expect(kg.feed(client, user, 'likedVideos', 1)).rejects.toThrow()
  })
  it('distinguishes a scanned but unconfirmed login from an expired QR', async () => {
    const { client } = fixture(
      { data: { qrcode: 'iVBORw0KGgoAAA=', token: 'challenge' } },
      { data: { status: 'scanned' } },
      { data: { error_code: 7 } }
    )
    const qr = await qs.challenge!(client)
    expect(await qr.check()).toBe('scanned')
    await expect(qr.check()).rejects.toThrow('qrUnconfirmed')
  })
  it('distinguishes the Soda QR service error from expiration', async () => {
    const { client } = fixture(
      { data: { qrcode: 'iVBORw0KGgoAAA=', token: 'challenge' } },
      { data: { error_code: 2156 } }
    )
    const qr = await qs.challenge!(client)
    await expect(qr.check()).rejects.toThrow('qrRejected')
    expect(new URL(client.fetch.mock.calls[0][0]).searchParams.has('passport_jssdk_version')).toBe(true)
  })
})
