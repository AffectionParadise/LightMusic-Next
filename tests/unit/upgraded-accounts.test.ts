import { expect, it, vi } from 'vitest'
import type { AccountClient } from '../../src/services/integrations/sourceAccount'
import { account as kw } from '../../src/services/sources/kw/account'
import { account as hk } from '../../src/services/sources/hk/account'
import { account as gg } from '../../src/services/sources/gg/account'
import { accountTargets } from '../../src/main/integrations/accountTargets'
import { collectionPage } from '../../src/services/sources/kw/collections'

vi.mock('../../src/services/sources/kw/collections', () => ({
  collectionPage: vi.fn(async () => ({ songs: [], more: false }))
}))
const user = { id: '7', name: 'Tester' }
function fixture(...responses: unknown[]) {
  const abort = new AbortController()
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    const data = responses.shift()
    if (data === undefined) throw Error('unexpected request')
    return typeof data === 'string' ? new Response(data) : Response.json(data)
  })
  const client: AccountClient = {
    fetch,
    signal: abort.signal,
    csrf: async () => '',
    kuwoUserId: async () => user.id
  }
  return { client, fetch, abort }
}

const gui = (data: unknown) => ({ meta: { code: 200 }, data })
const list = { id: 3, uid: 7, ispub: true, hidden: 0, musicnum: 5, type: 'GENERAL', title: 'Test' }
const playlists = (...plist: unknown[]) => ({ result: 'ok', total: plist.length, plist })

it('requires the same Kuwo user in the login partition and server profile, even on success', async () => {
  const { client, fetch } = fixture(
    gui(null),
    gui({ UID: 8, NAME: user.name }),
    gui({ UID: 7, NICKNAME: user.name, NAME: 'private' })
  )
  await expect(kw.self({ ...client, kuwoUserId: undefined })).rejects.toThrow('expired')
  expect(fetch).not.toHaveBeenCalled()
  await expect(kw.self(client)).rejects.toThrow('expired')
  await expect(kw.self(client)).rejects.toThrow('expired')
  expect(await kw.self(client)).toEqual(user)
  expect(fetch.mock.calls[0][0]).toBe('https://vip1.kuwo.cn/vip/v2/sysinfo?op=gui&uid=7')
})
it('pages a complete Kuwo reply once per session and hides inaccessible playlists', async () => {
  const { client, fetch } = fixture(
    playlists(
      { ...list, uid: 0, type: 'MYFAVORITE', musicnum: 0 },
      { ...list, hidden: 1 },
      { ...list, ispub: false },
      ...Array.from({ length: 54 }, (_, i) => ({ ...list, id: 100 + i }))
    )
  )
  const first = await kw.feed(client, user, 'playlists', 1)
  expect(first).toMatchObject({ more: true, missing: 2 })
  expect(first.items).toHaveLength(50)
  const second = await kw.feed(client, user, 'playlists', 2)
  expect(second.items).toHaveLength(4)
  expect(second.items[0]).toMatchObject({ playlist: '150', trackCount: 5 })
  await kw.feed(client, user, 'playlist', 1, '150')
  expect(collectionPage).toHaveBeenCalledWith('150', false, 1, client.signal)
  expect(fetch).toHaveBeenCalledTimes(1)
  await expect(kw.feed(client, user, 'playlist', 1, '3')).rejects.toThrow('changed')
  const other = fixture(playlists()).client
  expect((await kw.feed(other, user, 'playlists', 2)).items).toHaveLength(0)
})
it('does not present a Kugou verification prompt for unavailable Kuwo favorites', async () => {
  const { client } = fixture(playlists({ ...list, type: 'MYFAVORITE', hidden: 1 }))
  await expect(kw.feed(client, user, 'likes', 1)).rejects.toThrow('privateListUnavailable')
})
it('uses only the favorite type, not the title, and rejects incorrect owners and partial data', async () => {
  const { client } = fixture(
    playlists({ ...list, title: '我喜欢' }, { ...list, id: 4, type: 'MYFAVORITE' }),
    playlists({ ...list, uid: 8 }),
    playlists({ ...list, uid: 0 }),
    { ...playlists(), total: 9 },
    playlists()
  )
  await kw.feed(client, user, 'likes', 1)
  expect(collectionPage).toHaveBeenCalledWith('4', false, 1, client.signal)
  await expect(kw.feed(client, user, 'likes', 1)).rejects.toThrow('changed')
  await expect(kw.feed(client, user, 'likes', 1)).rejects.toThrow('changed')
  await expect(kw.feed(client, user, 'likes', 1)).rejects.toThrow('invalid')
  expect(await kw.feed(client, user, 'likes', 1)).toEqual({ items: [], more: false })
})

const video = {
  id: '18345678901234567892',
  title: 'Demo',
  duration: 35,
  source_name: 'Author',
  is_pay_column: 1,
  play_url: 'private'
}
const home = (uid: number, login_status = 1) =>
  '<script id="__NEXT_DATA__" type="application/json">' +
  JSON.stringify({
    props: {
      pageProps: {
        pageSSRData: { user_info: { uid, name: user.name }, login_status, top_video_list: [video, video] }
      }
    }
  }) +
  '</script>'
const followPage = (items: unknown[]) => ({
  data: {
    response: {
      user_info: { uid: 7 },
      login_status: 1,
      items_num: items.length,
      items,
      shuaxin_id: '1888888888888'
    }
  }
})
it('reads only the current Haokan user and projects video fields without embedded media URLs', async () => {
  const { client } = fixture(
    home(7, 0),
    home(7),
    home(8),
    home(7).replaceAll('"' + video.id + '"', video.id)
  )
  await expect(hk.self(client)).rejects.toThrow('expired')
  expect(await hk.self(client)).toEqual(user)
  await expect(hk.feed(client, user, 'suggestedVideos', 1)).rejects.toThrow('changed')
  const result = await hk.feed(client, user, 'suggestedVideos', 1)
  expect(result).toMatchObject({
    more: false,
    missing: 1,
    items: [
      { song: { source: 'HK', video: true, restricted: true, noDownload: true, remote: { id: video.id } } }
    ]
  })
  expect(JSON.stringify(result)).not.toContain('private')
})
it('does not mistake public feed results or guest suggestions for a followed creator', async () => {
  const data = {
    list: [
      { name: 'A', third_id: 'a-12' },
      { name: 'B', third_id: '../other' }
    ]
  }
  const { client } = fixture({ status: 0, login_status: -1, data }, { status: 0, login_status: 1, data })
  await expect(hk.feed(client, user, 'following', 1)).rejects.toThrow('expired')
  const result = await hk.feed(client, user, 'following', 1)
  expect(result.items).toHaveLength(1)
  expect(accountTargets('HK', result.items[0]).entity).toEqual({ kind: 'userId', term: 'a-12', name: 'A' })
})
it('scopes Haokan activity cursors to the signed-in client, account and next page', async () => {
  const { client, fetch } = fixture(
    followPage(Array.from({ length: 20 }, (_, i) => ({ ...video, id: i + 1 }))),
    followPage([])
  )
  expect((await hk.feed(client, user, 'newVideos', 1)).more).toBe(true)
  await expect(hk.feed({ ...client }, user, 'newVideos', 2)).rejects.toThrow('changed')
  await expect(hk.feed(client, { ...user, id: '8' }, 'newVideos', 2)).rejects.toThrow('changed')
  expect((await hk.feed(client, user, 'newVideos', 2)).more).toBe(false)
  expect(new URL(fetch.mock.calls[1][0]).searchParams.get('last_vid')).toBe('20')
  await expect(hk.feed(client, user, 'newVideos', 2)).rejects.toThrow('changed')
})
const nav = (uid: number) =>
  '<script>var forumarr={}; var uid=' + uid + ';var gid=1;</script><a href="my.htm">Tester</a>'
const thread = (forum: number, id: number) =>
  '<li class="thread"><div class="subject"><a href="thread-' +
  id +
  '.htm">A《B》</a></div><a href="forum-' +
  forum +
  '.htm">Group</a></li>'
it('binds GG to its own forum configuration and ignores public authors and non-music posts', async () => {
  const body =
    '<ul class="threadlist">' +
    thread(3, 6) +
    thread(12, 7) +
    '</ul><ul class="pagination"><a href="my-favorite-2.htm">2</a></ul>'
  const { client, fetch } = fixture(
    nav(0) + body,
    nav(7),
    nav(8) + body,
    nav(7) + body,
    nav(7) + '<ul class="threadlist"></ul>',
    nav(7)
  )
  await expect(gg.self(client)).rejects.toThrow('expired')
  expect(await gg.self(client)).toEqual(user)
  await expect(gg.feed(client, user, 'collection', 1)).rejects.toThrow('changed')
  expect(await gg.feed(client, user, 'collection', 1)).toMatchObject({
    more: true,
    missing: 1,
    items: [{ song: { source: 'GG', remote: { id: '6' } } }]
  })
  expect((await gg.feed(client, user, 'collection', 2)).items).toHaveLength(0)
  expect(fetch.mock.calls[4][0]).toBe('https://www.gggmusic.com/my-favorite-2.htm')
  await expect(gg.feed(client, user, 'topics', 1)).rejects.toThrow('unavailable')
  expect(fetch.mock.calls[5][0]).toBe('https://www.gggmusic.com/my-thread.htm')
})
it('cancels before dispatch and advertises no write operations', async () => {
  for (const api of [kw, hk, gg]) {
    const { client, fetch, abort } = fixture()
    abort.abort()
    await expect(api.self(client)).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
    expect(api.like || api.member || api.subscribe).toBeUndefined()
  }
})
