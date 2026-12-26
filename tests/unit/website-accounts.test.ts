import { expect, it, vi, afterEach } from 'vitest'
import type { AccountClient } from '../../src/services/integrations/sourceAccount'
import { accountTargets } from '../../src/main/integrations/accountTargets'
import { account as me } from '../../src/services/sources/me/account'
import { account as fs } from '../../src/services/sources/fs/account'
import { account as lz } from '../../src/services/sources/lz/account'
import { account as db } from '../../src/services/sources/db/account'
import { account as dt } from '../../src/services/sources/dt/account'
import { account as qi } from '../../src/services/sources/qi/account'

const user = { id: '7', name: 'Fixture' }
const dbNav =
  '<div id="db-global-nav"><div class="top-nav-info"><a class="bn-more"><span>Fixture的账号</span></a><a href="https://www.douban.com/people/fixture-id/">My Douban</a></div></div>'
const reply = (info: unknown) => ({ success: true, info })
function fixture(...responses: unknown[]) {
  const abort = new AbortController()
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    const value = responses.shift()
    if (value === undefined) throw Error('unexpected request')
    return typeof value === 'string' ? new Response(value) : Response.json(value)
  })
  const client: AccountClient = { fetch, signal: abort.signal, csrf: async () => '' }
  return { client, fetch, abort }
}
afterEach(() => vi.unstubAllGlobals())

it('requires an official current account for each adapter and drops unrelated profile data', async () => {
  for (const [adapter, guest, ok] of [
    [me, { code: 100010006 }, reply({ ...user, username: user.name, email: 'hidden' })],
    [fs, { isLogin: false }, { isLogin: true, id: 7, nickname: user.name }],
    [lz, { user: null }, { user: { ...user, email: 'hidden' } }],
    [qi, { errno: 23001 }, { state: true, errno: 22000, data: { uid: 7, nickname: user.name } }],
    [
      dt,
      '<script>var USER = {};USER.ID = 0;</script>',
      '<script>var USER = {};USER.ID = 7;USER.username = "Fixture";</script>'
    ],
    [
      db,
      '<div id="db-global-nav"><div class="top-nav-info"><a href="/passport/login"></a></div></div>',
      dbNav
    ]
  ] as const) {
    const { client, abort, fetch } = fixture(guest, ok, {})
    await expect(adapter.self(client)).rejects.toThrow('expired')
    expect(await adapter.self(client)).toEqual(adapter === db ? { ...user, id: 'DB:fixture-id' } : user)
    await expect(adapter.self(client)).rejects.toThrow()
    abort.abort()
    await expect(adapter.self(client)).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(3)
  }
})

it('accepts the observed Maoer empty first page without accepting a stale or nonempty page zero', async () => {
  const pagination = { p: 0, count: 0, maxpage: 0, pagesize: 30 }
  const empty = reply({ Datas: [], pagination })
  const { client, fetch } = fixture(empty, empty, empty, reply({ Datas: [{ id: 10 }], pagination }))
  for (const feed of ['likes', 'collection'] as const) {
    expect(await me.feed(client, user, feed, 1)).toEqual({ items: [], more: false, missing: 0 })
  }
  expect(fetch.mock.calls[0][0]).toContain('/person/getuserlike?')
  expect(fetch.mock.calls[1][0]).toContain('/person/getuseralbum?type=1')
  await expect(me.feed(client, user, 'likes', 2)).rejects.toThrow('invalid')
  await expect(me.feed(client, user, 'collection', 1)).rejects.toThrow('invalid')
})

it('keeps Maoer recommendations tied to the current persona and separates dramas from lists', async () => {
  const groups = reply([
    { type: 1, elements: [{ id: 11, title: 'List', music_count: 4 }] },
    { type: 2, elements: [{ id: 12, name: 'Drama' }] }
  ])
  const { client, fetch } = fixture(
    reply(3),
    reply({ data: [{ id: 14, soundstr: 'Voice', duration: 5300 }] }),
    reply(3),
    groups,
    reply(3),
    groups,
    reply({ album: { id: 12 }, sounds: [] }),
    reply('../bad')
  )
  expect(await me.feed(client, user, 'fm', 1)).toMatchObject({
    items: [{ song: { remote: { id: '14' } } }]
  })
  expect(await me.feed(client, user, 'recommended', 1)).toMatchObject({
    items: [{ playlist: '11', trackCount: 4 }]
  })
  const page = await me.feed(client, user, 'suggestedRadios', 1)
  expect(accountTargets('ME', page.items[0]).entity).toEqual({ kind: 'radioId', name: 'Drama', term: '12' })
  expect(fetch.mock.calls[1][0]).toContain('persona_id=3')
  await expect(me.feed(client, user, 'playlist', 1, '11')).rejects.toThrow('changed')
  await expect(me.feed(client, user, 'fm', 1)).rejects.toThrow('invalid')
})

it('opens Maoer saved audio lists and paginated profiles by verified ID', async () => {
  const { client } = fixture(
    reply({ Datas: [{ id: 12, title: 'Set', is_private: 1, music_count: 1 }] }),
    reply({ album: { id: 12 }, sounds: [{ id: 19, soundstr: 'Voice' }] }),
    reply({ Datas: [{ id: 22, username: 'Friend' }], pagination: { p: 1, hasMore: true } }),
    reply({ Datas: [{ id: 28, name: 'Drama' }] })
  )
  expect(await me.feed(client, user, 'collection', 1)).toMatchObject({
    items: [{ playlist: '12', directory: { private: true } }]
  })
  expect(await me.feed(client, user, 'playlist', 1, '12')).toMatchObject({
    items: [{ song: { title: 'Voice' } }]
  })
  const page = await me.feed(client, user, 'following', 1)
  expect(page.more).toBe(true)
  expect(accountTargets('ME', page.items[0]).entity?.term).toBe('22')
  expect(await me.feed(client, user, 'radios', 1)).toMatchObject({
    items: [{ entity: { kind: 'radioId', id: '28' } }]
  })
})

it('distinguishes 5sing song kinds and checks the resolved music box owner', async () => {
  const owner = '<script>var OwnerUserID = 7;</script>'
  const links = ['yc', 'fc', 'bz']
    .map((key) => '<strong class="list_name"><a href="/' + key + '/85.html">Title</a></strong>')
    .join('')
  const pages = [
    owner + links + '<strong class="list_name"><a href="https://other.invalid/yc/4.html">bad</a></strong>',
    owner + '<a href="/8/dj/xy12.html">Playlist</a>',
    '<script>var OwnerUserID = 8;</script>'
  ]
  vi.stubGlobal('fetch', async () => new Response(pages.shift()))
  const { client } = fixture()
  expect(await fs.feed(client, user, 'likes', 1)).toMatchObject({
    items: ['yc', 'fc', 'bz'].map((key) => ({ song: { remote: { id: key + '_85' } } }))
  })
  expect(await fs.feed(client, user, 'collection', 1)).toMatchObject({ items: [{ playlist: '8_xy12' }] })
  await expect(fs.feed(client, user, 'likes', 1)).rejects.toThrow('invalid')
})

it('paginates aboutBB favorites and validates private playlist IDs', async () => {
  const tracks = Array.from({ length: 31 }, (_, i) => ({ id: i + 1, title: 'Song ' + i, seconds: 44 }))
  const { client } = fixture(
    { tracks },
    { tracks },
    { lists: [{ id: 5, name: 'Test' }] },
    { list: { id: 5 }, tracks: tracks.slice(0, 1) },
    { list: { id: 9 }, tracks: [] }
  )
  expect((await lz.feed(client, user, 'likes', 1)).items).toHaveLength(30)
  expect(await lz.feed(client, user, 'likes', 2)).toMatchObject({
    more: false,
    items: [{ song: { remote: { id: '31' } } }]
  })
  expect(await lz.feed(client, user, 'playlists', 1)).toMatchObject({
    items: [{ playlist: '5', directory: { private: true, owner: '7' } }]
  })
  expect((await lz.feed(client, user, 'playlist', 1, '5')).items).toHaveLength(1)
  await expect(lz.feed(client, user, 'playlist', 1, '5')).rejects.toThrow('changed')
  await expect(lz.feed(client, user, 'playlist', 1, '../')).rejects.toThrow('changed')
})

it('uses only matching Douban music links and verifies the account header on every page', async () => {
  const html =
    dbNav +
    '<div class="grid-view">' +
    ['music', 'movie']
      .map(
        (type) =>
          '<div class="item"><div class="title"><a href="https://' +
          type +
          '.douban.com/subject/13/">Record</a></div></div>'
      )
      .join('') +
    '</div><div class="paginator"><span class="next"><a href="?start=15">Next</a></span></div>'
  const { client, fetch } = fixture(html, html, html, html.replace('fixture-id', 'unexpected'))
  const who = { ...user, id: 'DB:fixture-id' }
  for (const feed of ['albums', 'wishAlbums', 'listeningAlbums'] as const)
    expect(await db.feed(client, who, feed, 1)).toMatchObject({
      items: [{ title: 'Record' }],
      missing: 1,
      more: true
    })
  expect(fetch.mock.calls.map(([url]) => new URL(url).pathname.split('/').pop())).toEqual([
    'collect',
    'wish',
    'do'
  ])
  await expect(db.feed(client, who, 'albums', 1)).rejects.toThrow('changed')
})

it('maps Duitang recommended creators once and never treats a post as an album', async () => {
  const entry = { resource_type: 'atlas', atlas: { id: 99, sender: { id: 31, username: 'Creator' } } }
  const { client } = fixture({ status: 1, data: { feeds: [entry, entry, { resource_type: 'ad' }] } })
  const results = await dt.feed(client, user, 'suggestedCreators', 1)
  expect(results.items).toHaveLength(1)
  expect(accountTargets('DT', results.items[0]).entity).toMatchObject({ term: '31', kind: 'userId' })
  expect(accountTargets('DT', { title: 'Album', entity: { kind: 'albumId', id: '9' } }).entity?.term).toBe(
    '9'
  )
})

it('keeps short Duitang page cursors in the current session and uses its authenticated account client', async () => {
  const batch = (id: number, next: number) => ({
    status: 1,
    data: {
      object_list: [{ id, username: 'Profile' }],
      next_start: next,
      more: 1
    }
  })
  const a = fixture(batch(10, 18), batch(11, 22))
  const b = fixture(batch(15, 26), batch(16, 30))
  for (const entry of [a, b]) await dt.feed(entry.client, user, 'following', 1)
  for (const entry of [a, b]) await dt.feed(entry.client, user, 'following', 2)
  expect(a.fetch.mock.calls[1][0]).toContain('start=18')
  expect(b.fetch.mock.calls[1][0]).toContain('start=26')
})

it('uses the Qianqian video filter and keeps purchase listings separate from playback rights', async () => {
  const page = (result: object[]) => ({ errno: 22000, state: true, data: { result, totalNumber: 51 } })
  const { client, fetch } = fixture(
    page([
      { assetCode: 'V74', title: 'Video' },
      { assetId: 'T2', title: 'Audio' }
    ]),
    page([{ assetId: 'T2', title: 'Audio', canDownload: false }]),
    page([{ albumAssetCode: 'P11', title: 'Record' }])
  )
  expect(await qi.feed(client, user, 'videos', 1)).toMatchObject({
    items: [{ song: { video: true, remote: { id: 'V74' } } }],
    missing: 1,
    more: true
  })
  expect(fetch.mock.calls[0][0]).toContain('restype=video')
  expect(await qi.feed(client, user, 'purchases', 1)).toMatchObject({
    items: [{ song: { noDownload: true } }]
  })
  expect(await qi.feed(client, user, 'purchasedAlbums', 1)).toMatchObject({
    items: [{ entity: { kind: 'albumId', id: 'P11' } }]
  })
})

it('validates Qianqian favorites, flags and album/artist identity before navigation', async () => {
  const page = (row: object) => ({
    errno: 22000,
    state: true,
    data: { result: [row], pageNo: 1, total: 1 }
  })
  const { client } = fixture(
    page({ assetId: 'T93', title: 'Recording', canDownload: false }),
    page({ albumAssetCode: 'P57', title: 'Album' }),
    page({ artistCode: 'A12', name: 'Artist' }),
    page({ id: 21, title: 'List' }),
    page({ id: 22, title: 'List' }),
    page({ id: 25 })
  )
  expect(await qi.feed(client, user, 'likes', 1)).toMatchObject({ items: [{ song: { noDownload: true } }] })
  expect(accountTargets('QI', (await qi.feed(client, user, 'albums', 1)).items[0]).entity?.term).toBe('P57')
  expect(accountTargets('QI', (await qi.feed(client, user, 'artists', 1)).items[0]).entity?.term).toBe(
    'A12'
  )
  expect((await qi.feed(client, user, 'collection', 1)).items).toMatchObject([{ playlist: '21' }])
  expect((await qi.feed(client, user, 'playlists', 1)).items).toMatchObject([{ playlist: '22' }])
  await expect(qi.feed(client, user, 'playlists', 2)).rejects.toThrow('invalid')
})
