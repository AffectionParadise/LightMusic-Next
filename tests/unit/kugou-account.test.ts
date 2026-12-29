import { describe, expect, it, vi, afterEach } from 'vitest'
import * as records from '../../src/services/sources/kg/records'
import { remoteTrack } from '../../src/services/media/remote'
import { SourceAccounts, accountSchema } from '../../src/main/integrations/sourceAccounts'
import { AccountCheckDenied } from '../../src/services/integrations/sourceAccount'
import { account as kg } from '../../src/services/sources/kg/account'
import { members } from '../../src/services/sources/kg/likes'
import { account as qs } from '../../src/services/sources/qs/account'
import { bindKugou, kugouSession } from '../../src/services/integrations/kgSession'
import { comments } from '../../src/services/catalogue/comments'
import { accountComments } from '../../src/main/integrations/accountComments'
import { kgTracker } from '../../src/services/media/mediaRequests'
import { publishListener } from '../../src/services/integrations/sourceAccount'
import { kgCommentTarget } from '../../src/shared/comments'
import { artworkCandidates } from '../../src/shared/picture'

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
function numericPlaylist(reply: unknown) {
  const owner = fixture(ok({ specialid: 46 }), reply)
  vi.stubGlobal('fetch', owner.client.fetch)
  return owner
}
afterEach(() => vi.unstubAllGlobals())
describe('Kugou account', () => {
  it.each([20018, '20018'])('distinguishes an identity refusal (%s) from transport and catalogue errors', async (code) => {
    const refused = { status: 0, error_code: code }
    const { client } = fixture(refused, { status: 0, error_code: 500 }, refused)
    await expect(kg.self(client)).rejects.toBeInstanceOf(AccountCheckDenied)
    await expect(kg.self(client)).rejects.not.toBeInstanceOf(AccountCheckDenied)
    await expect(kg.feed(client, user, 'playlists', 1)).rejects.not.toBeInstanceOf(AccountCheckDenied)
  })

  it.each(['videos', 'likedVideos'] as const)('normalizes saved MV covers in %s before registering artwork', async (feed) => {
    const filename = '20240201092907715068.jpg'
    const cdn = 'https://imge.kugou.com/mvhdpic/'
    const path = '20240201/' + filename
    const { client } = fixture(ok({ info: [
      { mvhash: hash, videoname: 'A', pic: filename },
      { video_info: { base: { mv_hash: hash, video_name: 'B', hdpic: path } } },
      { mvhash: hash, videoname: 'C', img: cdn + '%7Bsize%7D/' + path },
      { mvhash: hash, videoname: 'D', cover: { url: 'http://imge.kugou.com/mvhdpic/{size}/' + path } },
      { video_name: 'Read only', pic: filename },
      { mvhash: hash, videoname: 'Unsafe', cover: 'https://example.org/' + filename, pic: '../' + filename }
    ] }))
    const { items } = await kg.feed(client, user, feed, 1)
    expect(items.map((item) => 'song' in item ? item.song.remote?.albumThumbUrl : item.image)).toEqual([
      cdn + '400/' + filename, cdn + '400/' + path, cdn + '400/' + path, cdn + '400/' + path,
      cdn + '400/' + filename, undefined
    ])
    expect(items[4]).not.toHaveProperty('song')
    expect(artworkCandidates(cdn + '400/' + path, 'tile')).toEqual([cdn + '720/' + path, cdn + '400/' + path])
    expect(client.fetch).toHaveBeenCalledTimes(1)
  })
  it('repairs missing covers in one anonymous lookup, matching the video and recording independently', async () => {
    const cover = 'https://imge.kugou.com/mvhdpic/400/20240201092907715068.jpg'
    const { client } = fixture(ok({ info: [1, 2, 3, 4, 5].map(videoid => ({
      videoid, videoname: 'Video ' + videoid, mvhash: videoid === 5 ? '' : hash
    })) }))
    const details = vi.fn(async (_url: string, _init: RequestInit) => Response.json(ok({
      list: [4, 3, 2, 1].map(video_id => ({
        video_id, hdpic: cover, is_publish: video_id === 3 ? 0 : 1, deleted: video_id === 4 ? 1 : 0,
        mkv_sd_hash: video_id === 2 ? 'b'.repeat(32) : hash.toUpperCase()
      }))
    })))
    vi.stubGlobal('fetch', details)
    const { items } = await kg.feed(client, user, 'videos', 1)
    expect(details).toHaveBeenCalledTimes(1)
    const [, request] = details.mock.calls[0]
    expect(request.credentials).toBe('omit')
    expect(JSON.parse(String(request.body))).toMatchObject({
      token: '', data: ['1', '2', '3', '4'].map((video_id) => ({ video_id }))
    })
    expect(items.map(item => 'song' in item && item.song.remote?.albumThumbUrl)).toEqual([
      cover, undefined, undefined, undefined, false
    ])
  })
  it('keeps the video on a failed cover lookup but propagates cancellation', async () => {
    const rows = ok({ info: [{ videoid: 1, videoname: 'Release', mvhash: hash }] })
    const { client, controller } = fixture(rows, rows)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(Error('offline')).mockImplementationOnce(() => {
      controller.abort()
      return Promise.reject(Error('cancelled'))
    }))
    expect((await kg.feed(client, user, 'videos', 1)).items).toMatchObject([{ song: { title: 'Release' } }])
    await expect(kg.feed(client, user, 'videos', 1)).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('only opens saved videos with a valid MV hash', async () => {
    const { client } = fixture(
      ok({ info: [{ mvhash: hash, videoname: 'Release', duration: 123000, play_count: 789 }, { video_name: 'Unavailable' }] })
    )
    expect((await kg.feed(client, user, 'videos', 1)).items).toMatchObject([
      { song: { title: 'Release', video: true, duration: 123, remote: { hash, playCount: 789 } } },
      { title: 'Unavailable' }
    ])
  })
  it('reads Kugou friends from the relation service, rejecting changed owners', async () => {
    const { client } = fixture(
      ok({ userid: 7, friends: [{ nickname: 'F' }] }),
      ok({ userid: 9, friends: [] })
    )
    expect((await kg.feed(client, user, 'friends', 1)).items).toMatchObject([{ title: 'F' }])
    const [url, options] = client.fetch.mock.calls[0]
    expect(new URL(url).pathname).toBe('/v1/friends_list')
    expect(url).not.toContain('fixture')
    expect(options.method).toBe('POST')
    await expect(kg.feed(client, user, 'friends', 1)).rejects.toThrow('changed')
  })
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
  it('reads authenticated album and playlist comments with their upstream metadata', async () => {
    const albumCode = '94f1792ced1df89aa68a7939eaf2efca'
    const playlistCode = 'ca53b96fe5a1d9c22d71c8f522ef7c4f'
    const page = (code: string, id: string, text: string) => ({
      status: 1,
      count: 1,
      childrenid: id,
      list: [{ id: 31, user_id: 9, user_name: 'Reader', content: text, special_child_id: id, code }],
      hot_word_list: [{ content: text + '热词' }],
      classify_list: [{ label: text + '分类' }]
    })
    const { client } = fixture(page(albumCode, '45', 'album'), ok({ specialid: 46 }), page(playlistCode, '46', 'playlist'))
    vi.stubGlobal('fetch', client.fetch)
    const album = await comments('KG', 'new.album.45', 1, client.signal, client)
    const playlist = await comments('KG', 'new.playlist.46', 1, client.signal, client)
    expect(album).toMatchObject({ topics: ['album热词'], classifications: ['album分类'] })
    expect(playlist).toMatchObject({ topics: ['playlist热词'], classifications: ['playlist分类'] })
    expect(client.fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/m.comment.service/v1/cmtlist',
      '/api/v3/special/info',
      '/m.comment.service/v1/cmtlist',
    ])
    expect(new URL(client.fetch.mock.calls[0][0]).searchParams.get('childrenid')).toBe('45')
    expect(new URL(client.fetch.mock.calls[2][0]).searchParams.get('childrenid')).toBe('46')
  })
  it.each([0, '0'])('accepts an explicit empty playlist count %j without a list', async count => {
    const { client } = numericPlaylist({ status: 1, count, childrenid: '46' })
    const page = await comments('KG', 'new.playlist.46', 1, client.signal, client)
    expect(page).toMatchObject({ total: 0, threads: [], more: false })
  })
  it.each([
    { status: 1 }, { status: 1, count: null }, { status: 1, count: 1 },
    { status: 1, count: 0, list: {} }, { status: 0, count: 0 },
    { status: 1, count: 0, errcode: 20028 }, { status: 1, count: 0, childrenid: '47' }
  ])('does not treat an invalid playlist response as zero comments %j', async reply => {
    const { client } = numericPlaylist(reply)
    await expect(comments('KG', 'new.playlist.46', 1, client.signal, client)).rejects.toThrow()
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

describe('Kugou catalogue and member access', () => {
  const empty = ok({
    userid: 7,
    info: [
      { ...heart, listid: 1, is_def: 1, count: 0, name: 'first' },
      { ...heart, count: '0', name: 'heart' }
    ]
  })
  const denied = { status: 0, error_code: 20028 }
  it('keeps the account active and returns only the verified member code and deadline to the UI', async () => {
    const { client, controller } = fixture(all, { ...denied, message: 'untrusted' })
    const service = new SourceAccounts({
      installed: s => s === 'KG',
      provider: () => ({ ...kg, challenge: undefined, self: async () => user }),
      open: () => ({ client, finish: () => {}, dispose: () => controller.abort() }),
      local: () => [],
      accept: async () => {}
    })
    try {
      await service.handle({ source: 'KG', revision: 0, op: 'login' })
      await service.handle({ source: 'KG', revision: 1, op: 'check' })
      const res = await service.handle({ source: 'KG', revision: 2, op: 'preview' })
      expect(res.error).toBe('listRestricted')
      expect(res.memberRestriction).toEqual({ code: 20028, retryAt: expect.any(Number) })
      expect(res.accounts.find(a => a.source === 'KG')?.phase).toBe('active')
      expect(res.preview).toBeUndefined()
      expect(JSON.stringify(res)).not.toContain('untrusted')
    } finally {
      service.dispose()
    }
  })
  it('keeps personal playlist comments available during a member challenge and coalesces parallel reads', async () => {
    const id = 'collection_3_777_2_0'
    const header = { global_collection_id: id, listid: 23, status: 1, is_publish: 1, is_pri: 0, is_drop: 0 }
    const replies = [
      { status: 1, count: 0, childrenid: id },
      { status: 1, count: 1, childrenid: id, list: [{
        code: 'ca53b96fe5a1d9c22d71c8f522ef7c4f', special_child_id: id, content: 'Text', id: 9
      }] }
    ]
    const { client } = fixture(denied, ok([header]), replies[0], ok([header]), replies[1])
    vi.stubGlobal('fetch', client.fetch)
    await expect(members(client, user, '23', 1)).rejects.toThrow('listRestricted')
    const open = () => accountComments('KG', 'new.playlist.' + id, 1, client, false)
    expect((await Promise.all([open(), open(), open()])).map(p => p.total)).toEqual([0, 0, 0])
    expect((await open()).total).toBe(1)
    await expect(members(client, user, '23', 1)).rejects.toThrow('listRestricted')
    const urls = client.fetch.mock.calls.map(([url]) => new URL(url))
    expect(urls.map(url => url.pathname.split('/').pop())).toEqual([
      'get_list_all_file_v3', 'get_list_info', 'cmtlist', 'get_list_info', 'cmtlist'
    ])
    for (const index of [2, 4]) expect(urls[index].searchParams.get('childrenid')).toBe(id)
  })
  it('shares an unmapped playlist read only within one login and honors refresh and expiry', async () => {
    const id = 'collection_3_27'
    const header = { global_collection_id: id, status: 1, is_publish: 1, is_pri: 0, is_drop: 0 }
    const fetch = vi.fn(async (input: string | URL) => {
      const path = new URL(input).pathname
      if (path.endsWith('/get_list_info')) return Response.json(ok([header]))
      if (path.endsWith('/info_v2')) return Response.json({ status: 0, errcode: 1001 })
      throw Error('unexpected request')
    })
    vi.stubGlobal('fetch', fetch)
    const clock = vi.spyOn(Date, 'now').mockReturnValue(100000)
    try {
      const first = fixture(), second = fixture()
      first.client.fetch.mockImplementation(fetch)
      second.client.fetch.mockImplementation(fetch)
      const open = (retry = false, owner = first) =>
        accountComments('KG', 'new.playlist.' + id, 1, owner.client, retry)
      const results = await Promise.all([open(), open(), open()])
      for (const page of results) {
        expect(page.commentUnavailable).toBe('missingPlaylistId')
        expect(page.total).toBeUndefined()
      }
      await open()
      expect(fetch).toHaveBeenCalledTimes(2)
      await open(false, second)
      await open(true)
      expect(fetch).toHaveBeenCalledTimes(6)
      clock.mockReturnValue(131000)
      await open()
      expect(fetch).toHaveBeenCalledTimes(8)
      first.controller.abort()
      await expect(open()).rejects.toMatchObject({ name: 'AbortError' })
    } finally {
      clock.mockRestore()
    }
  })
  it('keeps real zeroes fresh and never caches a verification failure as a missing ID', async () => {
    const id = 'collection_3_28'
    const header = { global_collection_id: id, status: 1, is_publish: 1, is_pri: 0, is_drop: 0 }
    let lookups = 0
    const fetch = vi.fn(async (input: string | URL) => {
      const path = new URL(input).pathname
      if (path.endsWith('/get_list_info')) return Response.json(ok([header]))
      if (path.endsWith('/info_v2')) return Response.json(++lookups === 1
        ? { status: 0, errcode: 0, error_code: 20028 }
        : ok({ global_specialid: id, specialid: 46 }))
      if (path.endsWith('/special/info')) return Response.json(ok({ global_specialid: id, specialid: 46 }))
      if (path.endsWith('/cmtlist')) return Response.json({ status: 1, count: lookups - 2, list: [] })
      throw Error('unexpected request')
    })
    vi.stubGlobal('fetch', fetch)
    const { client } = fixture()
    client.fetch.mockImplementation(fetch)
    const open = () => accountComments('KG', 'new.playlist.' + id, 1, client, false)
    await expect(open()).rejects.toThrow('schema')
    expect((await open()).total).toBe(0)
    expect((await open()).total).toBe(1)
  })
  it('stops parallel member reads on the first security challenge without mixing lists', async () => {
    const { client } = fixture(denied, member, member)
    const reads = [23, 23, 24].map(list => members(client, user, String(list), 1))
    const finished = await Promise.allSettled(reads)
    expect(client.fetch).toHaveBeenCalledOnce()
    for (const result of finished)
      expect(result).toMatchObject({ status: 'rejected', reason: { message: 'listRestricted' } })
  })
  it('shares one in-flight member page, never a completed snapshot or a different page', async () => {
    const { client } = fixture(member, ok({ listid: 23, info: [] }), member)
    const rows = await Promise.all([1, 1, 2].map(page => members(client, user, '23', page)))
    expect(rows.map(r => r.ids)).toEqual([['13'], ['13'], []])
    expect(client.fetch).toHaveBeenCalledTimes(2)
    expect((await members(client, user, '23', 1)).ids).toEqual(['13'])
    expect(client.fetch).toHaveBeenCalledTimes(3)
  })
  it('always rechecks before a write, and never shares a cancelled directory read', async () => {
    const { client } = fixture(member, ok({ listid: 23, info: [] }), member)
    const first = members(client, user, '23', 1)
    const next = members(client, user, '23', 1, true)
    expect((await first).ids).toEqual(['13'])
    expect((await next).ids).toEqual([])
    const cancelled = { ...client, fetch: async () => { throw new DOMException('cancelled', 'AbortError') } }
    const rejected = members(cancelled, user, '23', 1)
    const independent = members(client, user, '23', 1)
    await expect(rejected).rejects.toMatchObject({ name: 'AbortError' })
    expect((await independent).ids).toEqual(['13'])
  })
  it('does not show zero when a second error field carries a challenge', async () => {
    const { client } = numericPlaylist({ status: 1, count: 0, err_code: 0, error_code: 20028 })
    await expect(comments('KG', 'new.playlist.46', 1, client.signal, client)).rejects.toThrow('unavailable')
  })
  it('rechecks both owner lists and the heart snapshot without requesting nonexistent members', async () => {
    const { client } = fixture(empty, empty, empty, empty, empty)
    const lists = await kg.feed(client, user, 'playlists', 1)
    expect(lists.items).toHaveLength(2)
    for (const item of lists.items) {
      if (!('playlist' in item)) throw Error('no key')
      expect(await kg.feed(client, user, 'playlist', 1, item.playlist)).toMatchObject({
        items: [],
        more: false,
        missing: 0
      })
    }
    expect(await kg.feed(client, user, 'likes', 1)).toMatchObject({ items: [], more: false })
    expect(await kg.likes!(client, user)).toEqual([])
    expect(client.fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(
      Array(5).fill('/v7/get_all_list')
    )
  })
  it('does not reuse a zero if the cloud changes, trust an invalid count, or skip pre-write verification', async () => {
    const { client } = fixture(empty, all, denied)
    await kg.feed(client, user, 'playlists', 1)
    await expect(kg.feed(client, user, 'playlist', 1, '23')).rejects.toThrow('listRestricted')
    const writer = fixture(empty, denied).client
    await expect(kg.like!(writer, '13', false, user)).rejects.toThrow('listRestricted')
    expect(writer.fetch).toHaveBeenCalledTimes(2)
    for (const count of [false, undefined, null, '', '  ', '00', {}, [], -1, 0.5]) {
      const { client } = fixture(ok({ userid: 7, info: [{ ...heart, count }] }))
      await expect(kg.likes!(client, user)).rejects.toThrow('changed')
    }
  })
  it('consolidates security responses, isolates sessions and resumes only after a cooldown', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(100000)
    try {
      for (const denial of [denied, { status: 0, errcode: 20028 }, { status: 0, err_code: 34139 }]) {
        const { client } = fixture(all, denial, all, all, member)
        await expect(kg.likes!(client, user)).rejects.toThrow('listRestricted')
        await expect(kg.likes!(client, user)).rejects.toThrow('listRestricted')
        expect(client.fetch).toHaveBeenCalledTimes(3)
        expect(await kg.likes!(fixture(all, member).client, user)).toEqual(['13'])
        time.mockReturnValue(Date.now() + 60001)
        expect(await kg.likes!(client, user)).toEqual(['13'])
      }
    } finally {
      time.mockRestore()
    }
  })
  it.each([20028, 34139] as const)('reports the original %i deadline on later reads without extending it', async code => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(100000)
    try {
      const { client } = fixture({ status: 0, error_code: 0, errcode: String(code) }, member)
      const read = () => members(client, user, '23', 1)
      const error = { message: 'listRestricted', restriction: { code, retryAt: 160000 } }
      await expect(read()).rejects.toMatchObject(error)
      time.mockReturnValue(159999)
      await expect(read()).rejects.toMatchObject(error)
      expect(client.fetch).toHaveBeenCalledOnce()
      time.mockReturnValue(160000)
      expect((await read()).ids).toEqual(['13'])
      expect(client.fetch).toHaveBeenCalledTimes(2)
    } finally {
      time.mockRestore()
    }
  })
  it('reads the next catalogue page and walks each member page once before offering a preview', async () => {
    const first = ok({
      userid: 7,
      info: Array.from({ length: 30 }, (_, i) => ({ ...heart, listid: i + 100, is_def: 0 })),
      total: 31
    })
    const second = ok({ userid: 7, info: [{ ...heart, count: 201 }], total: 31 })
    const files = Array.from({ length: 201 }, (_, i) => ({ mixsongid: i + 1, fileid: i + 301 }))
    const batch = (i: number) => ok({ userid: 7, listid: 23, total: 201, info: files.slice(i, i + 100) })
    const { client } = fixture(first, second, batch(0), batch(100), batch(200))
    expect(await kg.likes!(client, user)).toEqual(files.map((x) => String(x.mixsongid)))
    expect(client.fetch.mock.calls.map(([, init]) => JSON.parse(String(init.body)).page)).toEqual([
      1, 2, 1, 2, 3
    ])
    const duplicate = fixture(second, batch(0), batch(0)).client
    await expect(kg.likes!(duplicate, user)).rejects.toThrow('changed')
    const partial = fixture(second, batch(0), denied).client
    await expect(kg.likes!(partial, user)).rejects.toThrow('listRestricted')
  })
})

it('walks 101 tracks, imports the preview batch, verifies a push and rejects a reused sync key', async () => {
  const inventory = Array.from({ length: 101 }, (_, i) => ({ mixsongid: i + 1, fileid: i + 501 }))
  const { client, controller } = fixture()
  let writes = 0
  client.fetch.mockImplementation(async (url, init) => {
    const path = new URL(url).pathname
    const body = JSON.parse(String(init.body))
    if (path === '/v7/get_all_list')
      return Response.json(ok({ userid: 7, info: [{ ...heart, name: 'heart', count: inventory.length }] }))
    if (path === '/v4/get_list_all_file_v3') {
      const start = (body.page - 1) * body.pagesize
      return Response.json(
        ok({
          userid: 7,
          listid: 23,
          count: inventory.length,
          info: inventory.slice(start, start + body.pagesize)
        })
      )
    }
    if (path === '/cloudlist.service/v6/add_song') {
      expect(body.listid).toBe(23)
      expect(body.data[0].mixsongid).toBe(103)
      inventory.push({ mixsongid: 103, fileid: 888 })
      writes++
      return Response.json(ok({}))
    }
    throw Error('unexpected path')
  })
  const audio = vi.spyOn(records, 'audioDetails').mockImplementation(async (ids) =>
    ids.map((id) => ({
      base: { album_audio_id: id, audio_name: 'Track ' + id, author_name: 'Example', album_id: 45 },
      audio_info: { hash }
    }))
  )
  const local = remoteTrack('KG', '103', 'Track 103', 'Example')
  const service = new SourceAccounts({
    installed: (s) => s === 'KG',
    provider: () => ({ ...kg, challenge: undefined, self: async () => user }),
    open: () => ({ client, finish: () => {}, dispose: () => controller.abort() }),
    local: () => local,
    accept: async (songs) => {
      local.push(...songs)
    }
  })
  const act = (op: string, fields: Record<string, unknown> = {}) =>
    service.handle({ source: 'KG', revision: 2, op, ...fields })
  try {
    await act('login', { revision: 0 })
    await act('check', { revision: 1 })
    const parent = (await act('feed', { feed: 'playlists', page: 1 })).page!.items[0]
    const one = await act('feed', { feed: 'playlist', list: parent.key, page: 1 })
    expect(one.page?.items).toHaveLength(100)
    expect(one.page?.more).toBe(true)
    const two = await act('feed', { feed: 'playlist', list: parent.key, page: 2 })
    expect(two.page).toMatchObject({ more: false, items: [{ title: 'Track 101' }] })
    expect((await act('feed', { feed: 'likes', page: 2 })).page?.items).toHaveLength(1)
    const first = (await act('preview')).preview!
    expect(first).toMatchObject({ pull: 30, push: 1, remainingPull: 71 })
    expect(await act('sync', { direction: 'pull', preview: first.key })).toMatchObject({ completed: 30 })
    expect((await act('sync', { direction: 'push', preview: first.key })).error).toBe('changed')
    expect(writes).toBe(0)
    const next = (await act('preview')).preview!
    expect(next).toMatchObject({ matched: 30, remainingPull: 41 })
    expect(await act('sync', { direction: 'push', preview: next.key })).toMatchObject({ completed: 1 })
    expect(writes).toBe(1)
    expect((await act('preview')).preview).toMatchObject({ matched: 31, push: 0 })
  } finally {
    audio.mockRestore()
    service.dispose()
  }
})
