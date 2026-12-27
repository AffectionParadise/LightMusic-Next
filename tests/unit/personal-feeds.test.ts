import { expect, it, vi } from 'vitest'
import { accountTargets } from '../../src/main/integrations/accountTargets'
import { AccountCheckDenied } from '../../src/services/integrations/sourceAccount'
import { account as mg } from '../../src/services/sources/mg/account'
import { account as nc } from '../../src/services/sources/nc/account'
import { account as qq } from '../../src/services/sources/qq/account'
import { feed as kg } from '../../src/services/sources/kg/feeds'
import { bindKugou } from '../../src/services/integrations/kgSession'
import * as records from '../../src/services/sources/kg/records'

const user = { id: '42', name: 'Example' }
const mock = (...replies: unknown[]) => ({
  signal: new AbortController().signal,
  csrf: async () => '',
  fetch: vi.fn(async (_url: string, _options: RequestInit) => {
    if (!replies.length) throw Error('Unexpected call')
    return Response.json(replies.shift())
  })
})

const success = (data: object) => ({ code: '000000', data })
const song = { copyrightId: '600012345', songName: 'Single', singer: 'Example' }

it('accepts only authenticated Migu profiles and never exposes private contact fields', async () => {
  const client = mock(
    { code: '290001' },
    success({ nickName: 'Example', userId: [42] }),
    success({ nickName: 'Example', userId: 42, msisdn: 'not for display' }),
    success({ recommendData: { data: [song, {}] } }),
    { code: '200205', data: { recommendData: { data: [] } } }
  )
  const refusal = mg.self(client)
  await expect(refusal).rejects.toThrow('expired')
  await expect(refusal).rejects.toBeInstanceOf(AccountCheckDenied)
  await expect(mg.self(client)).rejects.toThrow('invalid')
  expect(await mg.self(client)).toEqual(user)
  expect(await mg.feed(client, user, 'daily', 1)).toMatchObject({
    items: [{ song: { source: 'MG', title: 'Single' } }],
    missing: 1
  })
  await expect(mg.feed(client, user, 'daily', 1)).rejects.toThrow('unavailable')
})

it('offers Migu album and single-artist navigation only for valid catalogue IDs', async () => {
  const row = { ...song, album: 'Album', albumId: '79', singerId: '55' }
  const client = mock(
    success({ recommendData: { data: [row, { ...row, albumId: 'bad', singerId: '-1' }] } })
  )
  const { items } = await mg.feed(client, user, 'daily', 1)
  expect(accountTargets('MG', items[0])).toMatchObject({
    album: { kind: 'albumId', term: '79' },
    artist: { kind: 'artistId', term: '55' }
  })
  expect(accountTargets('MG', items[1])).toEqual({})
})

it('distinguishes zero Migu likes from missing links, and uses only the matching list ID', async () => {
  const heart = { title: '喜欢的音乐', subTitle: '0首', actionUrl: '' }
  const client = mock(
    success({ userPrivateItems: [heart] }),
    success({ userPrivateItems: [{ ...heart, subTitle: '3首' }] }),
    success({
      userPrivateItems: [
        { title: 'Other', actionUrl: '?playlistId=123' },
        { ...heart, subTitle: '1首', actionUrl: 'https://invalid.example/?musicListId=321' }
      ]
    }),
    success({ musicListId: '321', songList: [song], totalCount: 1 }),
    success({ musicListId: '23', songList: [] })
  )
  expect(await mg.feed(client, user, 'likes', 1)).toEqual({ items: [], more: false, missing: 0 })
  await expect(mg.feed(client, user, 'likes', 1)).rejects.toThrow('unavailable')
  expect((await mg.feed(client, user, 'likes', 1)).items).toHaveLength(1)
  const url = new URL(client.fetch.mock.calls[3][0])
  expect(url.origin).toBe('https://app.c.nf.migu.cn')
  expect(url.searchParams.get('playlistId')).toBe('321')
  await expect(mg.feed(client, user, 'playlist', 1, '321')).rejects.toThrow('changed')
})

it('separates created and collected Migu playlists and refuses another owner', async () => {
  const data = {
    myCreatedMusicLists: { createdMusicLists: [{ musicListId: 34, title: 'Mine', musicNum: 7 }] },
    myCollectedMusicLists: { collectMusicLists: [{ id: 89, name: 'Saved' }] }
  }
  const client = mock(success(data), success(data), success({ ...data, userId: '41' }))
  expect((await mg.feed(client, user, 'playlists', 1)).items).toMatchObject([
    { playlist: '34', trackCount: 7 }
  ])
  expect((await mg.feed(client, user, 'collection', 1)).items).toMatchObject([{ playlist: '89' }])
  await expect(mg.feed(client, user, 'playlists', 1)).rejects.toThrow('changed')
})

it('reads NetEase episodes with paid flags, nested collections and paginated digital albums', async () => {
  const program = {
    id: 14,
    name: 'Talk',
    mainSong: { id: 51 },
    programFeeType: 1,
    radio: { id: 91, price: 5 }
  }
  const client = mock(
    { code: 200, result: [{ program }, {}] },
    { code: 200, data: { playlist: [{ id: 71, name: 'Saved' }], more: false } },
    { code: 200, total: 31, paidAlbums: [{ album: { id: 72, name: 'Release' } }] },
    { code: 200, paidAlbums: [], total: 0 },
    { code: 301 }
  )
  expect(await nc.feed(client, user, 'suggestedPrograms', 1)).toMatchObject({
    items: [{ song: { restricted: true, title: 'Talk' } }],
    missing: 1
  })
  expect((await nc.feed(client, user, 'collection', 1)).items).toMatchObject([{ playlist: '71' }])
  expect(await nc.feed(client, user, 'purchasedAlbums', 1)).toMatchObject({
    items: [{ title: 'Release', entity: { kind: 'albumId', id: '72' } }],
    more: true
  })
  expect((await nc.feed(client, user, 'purchasedAlbums', 2)).items).toEqual([])
  await expect(nc.feed(client, user, 'collection', 1)).rejects.toThrow('expired')
  expect(client.fetch.mock.calls.map(([url]) => new URL(url).pathname).slice(0, 3)).toEqual([
    '/weapi/personalized/djprogram',
    '/weapi/user/playlist/collect',
    '/weapi/digitalAlbum/purchased'
  ])
})

it('resolves Kugou chart rows in rank order, retaining counts and detecting cursor cycles', async () => {
  const ok = (data: object) => ({ status: 1, error_code: 0, data })
  const history = { songs: [{ mxid: 8 }], userid: 42, has_more: 1 }
  const client = mock(
    ok({
      lists: [
        { mixsongid: 9, play_count: 3 },
        { mixsongid: 8, play_count: 2 }
      ]
    }),
    ok({ lists: [] }),
    ok({ t_userid: 53, lists: [] }),
    ...['a', 'b', 'a'].map((bp) => ok({ ...history, bp }))
  )
  bindKugou(client, { userid: user.id, name: user.name, mid: 'device', token: 'fixture' })
  const audio = vi.spyOn(records, 'audioDetails').mockImplementation(async (ids) =>
    [...ids].reverse().map((id) => ({
      base: { album_audio_id: id, audio_name: 'Track ' + id, author_name: 'Example', album_id: 45 },
      audio_info: { hash: 'a'.repeat(32) }
    }))
  )
  try {
    const week = await kg(client, user, 'week', 1)
    expect(week.items).toMatchObject([{ song: { title: 'Track 9' } }, { song: { title: 'Track 8' } }])
    expect(week.plays?.get('9')).toBe(3)
    expect((await kg(client, user, 'allTime', 1)).items).toHaveLength(0)
    expect(client.fetch.mock.calls.map(([, opt]) => JSON.parse(String(opt.body)).list_type)).toEqual([0, 1])
    expect(new URL(client.fetch.mock.calls[0][0]).host).toBe('listenservice.kugou.com')
    await expect(kg(client, user, 'week', 1)).rejects.toThrow('changed')
    for (const page of [1, 2, 3]) expect((await kg(client, user, 'recent', page)).more).toBe(page !== 3)
  } finally {
    audio.mockRestore()
  }
})

const rpc = (data: object) => ({ code: 0, req: { code: 0, data } })
it('requires an explicit QQ membership flag and does not infer media rights', async () => {
  const client = mock(
    rpc({}),
    rpc({ identity: { vip: 0 } }),
    rpc({ svip: 1, identity: { vip: 1, level: 6 } })
  )
  await expect(qq.feed(client, user, 'membership', 1)).rejects.toThrow('invalid')
  expect((await qq.feed(client, user, 'membership', 1)).items).toMatchObject([{ title: '普通用户' }])
  expect((await qq.feed(client, user, 'membership', 1)).items).toEqual([
    { title: 'SVIP', subtitle: 'Lv.6' }
  ])
})

it('keeps QQ preference pages separate, preserving 64-bit cursor strings and rejecting business errors', async () => {
  const entry = { ID: '123456789123456789', Name: 'Sample' }
  const client = mock(
    rpc({ Retcode: 0, Songs: [entry] }),
    rpc({ Retcode: 0, Page: 0, Singers: [] }),
    rpc({ Retcode: 0, Songs: [entry] }),
    rpc({ Retcode: 1, Styles: [] })
  )
  expect(await qq.feed(client, user, 'dislikedSongs', 1)).toMatchObject({
    items: [{ title: 'Sample' }],
    more: true
  })
  await expect(qq.feed(client, user, 'dislikedArtists', 2)).rejects.toThrow('changed')
  expect((await qq.feed(client, user, 'dislikedArtists', 1)).more).toBe(false)
  expect((await qq.feed(client, user, 'dislikedSongs', 2)).more).toBe(false)
  expect(JSON.parse(String(client.fetch.mock.calls[2][1].body)).req.param.SongLastid).toBe(entry.ID)
  await expect(qq.feed(client, user, 'dislikedStyles', 1)).rejects.toThrow('unavailable')
})
